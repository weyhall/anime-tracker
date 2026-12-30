import CryptoKit
import Foundation
import ImageIO
import SwiftUI
import UIKit

// MARK: - Thread-Safe LockedState

final class LockedState<Value>: @unchecked Sendable {
    private let lock = NSLock()
    private var storage: Value

    init(_ initial: Value) {
        self.storage = initial
    }

    var value: Value {
        get {
            lock.lock()
            defer { lock.unlock() }
            return storage
        }
        set {
            lock.lock()
            storage = newValue
            lock.unlock()
        }
    }

    func withValue<R>(_ body: (inout Value) throws -> R) rethrows -> R {
        lock.lock()
        defer { lock.unlock() }
        return try body(&storage)
    }
}

// MARK: - AsyncPermitGate (RAII Concurrency Semaphore)

actor AsyncPermitGate {
    final class Permit: @unchecked Sendable {
        private let gate: AsyncPermitGate
        private let released = LockedState(false)

        fileprivate init(gate: AsyncPermitGate) {
            self.gate = gate
        }

        private func takeForRelease() -> Bool {
            released.withValue { flag in
                guard !flag else { return false }
                flag = true
                return true
            }
        }

        func release() async {
            if takeForRelease() {
                await gate.release()
            }
        }

        deinit {
            if takeForRelease() {
                let g = gate
                Task { await g.release() }
            }
        }
    }

    private struct Waiter {
        let id: UUID
        let continuation: CheckedContinuation<Bool, Never>
    }

    private let maxConcurrent: Int
    private var activeCount: Int = 0
    private var waiters: [Waiter] = []

    init(maxConcurrent: Int) {
        self.maxConcurrent = max(1, maxConcurrent)
    }

    func acquire() async -> Permit? {
        if Task.isCancelled { return nil }
        if activeCount < maxConcurrent {
            activeCount += 1
            return Permit(gate: self)
        }
        let waiterId = UUID()
        let acquired = await withTaskCancellationHandler {
            await withCheckedContinuation { (cont: CheckedContinuation<Bool, Never>) in
                waiters.append(Waiter(id: waiterId, continuation: cont))
            }
        } onCancel: {
            Task { await self.cancelWaiter(id: waiterId) }
        }
        return acquired ? Permit(gate: self) : nil
    }

    private func cancelWaiter(id: UUID) {
        if let idx = waiters.firstIndex(where: { $0.id == id }) {
            let w = waiters.remove(at: idx)
            w.continuation.resume(returning: false)
        }
    }

    private func release() {
        if !waiters.isEmpty {
            let next = waiters.removeFirst()
            next.continuation.resume(returning: true)
        } else {
            activeCount = max(0, activeCount - 1)
        }
    }
}

// MARK: - MainActorCoalescer (Single-Slot UI Flush Throttle)

final class MainActorCoalescer<Payload>: @unchecked Sendable {
    private struct State {
        var generation: UInt64 = 0
        var pending: Payload? = nil
        var scheduled: Bool = false
        var waitTask: Task<Void, Never>? = nil
        var lastApplyNs: UInt64 = 0
    }

    private let minIntervalNs: UInt64
    private let merge: (Payload, Payload) -> Payload
    private let apply: @MainActor (Payload) -> Void
    private let state = LockedState(State())

    init(
        minIntervalMs: UInt64 = 120,
        merge: @escaping (Payload, Payload) -> Payload = { _, latest in latest },
        apply: @escaping @MainActor (Payload) -> Void
    ) {
        self.minIntervalNs = minIntervalMs * 1_000_000
        self.merge = merge
        self.apply = apply
    }

    deinit {
        let t = state.withValue { s -> Task<Void, Never>? in
            s.generation &+= 1
            s.pending = nil
            s.scheduled = false
            let task = s.waitTask
            s.waitTask = nil
            return task
        }
        t?.cancel()
    }

    func reset() {
        let t = state.withValue { s -> Task<Void, Never>? in
            s.generation &+= 1
            s.pending = nil
            s.scheduled = false
            let task = s.waitTask
            s.waitTask = nil
            return task
        }
        t?.cancel()
    }

    func submit(_ payload: Payload, immediate: Bool = false) {
        let nowNs = DispatchTime.now().uptimeNanoseconds
        let (shouldStart, delayNs, gen) = state.withValue { s -> (Bool, UInt64, UInt64) in
            if let existing = s.pending {
                s.pending = merge(existing, payload)
            } else {
                s.pending = payload
            }
            if immediate {
                s.waitTask?.cancel()
                s.waitTask = nil
                s.scheduled = true
                s.generation &+= 1
                return (true, 0, s.generation)
            }
            if s.scheduled {
                return (false, 0, s.generation)
            }
            let elapsed = nowNs >= s.lastApplyNs ? (nowNs - s.lastApplyNs) : minIntervalNs
            let wait = elapsed >= minIntervalNs ? 0 : (minIntervalNs - elapsed)
            s.scheduled = true
            return (true, wait, s.generation)
        }

        guard shouldStart else { return }
        let task = Task { [weak self] in
            if delayNs > 0 {
                try? await Task.sleep(nanoseconds: delayNs)
            }
            guard let self = self, !Task.isCancelled else { return }
            let toApply = self.state.withValue { s -> Payload? in
                guard s.generation == gen else { return nil }
                let item = s.pending
                s.pending = nil
                s.scheduled = false
                s.waitTask = nil
                s.lastApplyNs = DispatchTime.now().uptimeNanoseconds
                return item
            }
            if let item = toApply {
                await MainActor.run {
                    self.apply(item)
                }
            }
        }
        state.withValue { s in
            if s.generation == gen && s.scheduled {
                s.waitTask = task
            }
        }
    }
}

// MARK: - BackgroundTaskLease (RAII Safe Background Sync Window)

final class BackgroundTaskLease: @unchecked Sendable {
    private let lock = NSLock()
    private var taskId: UIBackgroundTaskIdentifier = .invalid
    private var ended = false

    init(name: String) {
        let beginBlock = {
            var newId: UIBackgroundTaskIdentifier = .invalid
            newId = UIApplication.shared.beginBackgroundTask(withName: name) { [weak self] in
                self?.end()
            }
            self.lock.lock()
            if self.ended {
                self.lock.unlock()
                if newId != .invalid {
                    UIApplication.shared.endBackgroundTask(newId)
                }
            } else {
                self.taskId = newId
                self.lock.unlock()
            }
        }
        if Thread.isMainThread {
            beginBlock()
        } else {
            DispatchQueue.main.async(execute: beginBlock)
        }
    }

    func end() {
        lock.lock()
        guard !ended else {
            lock.unlock()
            return
        }
        ended = true
        let id = taskId
        taskId = .invalid
        lock.unlock()
        guard id != .invalid else { return }
        if Thread.isMainThread {
            UIApplication.shared.endBackgroundTask(id)
        } else {
            DispatchQueue.main.async {
                UIApplication.shared.endBackgroundTask(id)
            }
        }
    }

    deinit {
        end()
    }
}

// MARK: - ImageIO Downsampler & SHA-256 Disk LRU Cache

enum ImageIODownsampler {
    static func downsample(data: Data, maxPixelSize: CGFloat) -> UIImage? {
        guard !data.isEmpty else { return nil }
        let sourceOpts: [CFString: Any] = [kCGImageSourceShouldCache: false]
        guard let source = CGImageSourceCreateWithData(data as CFData, sourceOpts as CFDictionary) else {
            return UIImage(data: data)
        }
        let thumbOpts: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: max(64, maxPixelSize)
        ]
        if let cgImage = CGImageSourceCreateThumbnailAtIndex(source, 0, thumbOpts as CFDictionary) {
            return UIImage(cgImage: cgImage)
        }
        return UIImage(data: data)
    }
}

final class DiskImageLRUCache {
    static let shared = DiskImageLRUCache()
    private let fm = FileManager.default
    private let dirURL: URL
    private let maxBytes: Int64 = 120 * 1024 * 1024
    private let ioQueue = DispatchQueue(label: "com.weyhall.yunzhong.diskimagecache", qos: .utility)

    private init() {
        let caches = fm.urls(for: .cachesDirectory, in: .userDomainMask).first
            ?? URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true)
        self.dirURL = caches.appendingPathComponent("YunzhongPosterCache", isDirectory: true)
        try? fm.createDirectory(at: dirURL, withIntermediateDirectories: true)
    }

    private func fileURL(forKey key: String) -> URL {
        let digest = SHA256.hash(data: Data(key.utf8))
        let hex = digest.map { String(format: "%02x", $0) }.joined()
        return dirURL.appendingPathComponent(hex)
    }

    func getData(forKey key: String) -> Data? {
        let url = fileURL(forKey: key)
        guard let data = try? Data(contentsOf: url), !data.isEmpty else { return nil }
        ioQueue.async { [weak self] in
            guard self != nil else { return }
            try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: url.path)
        }
        return data
    }

    func setData(_ data: Data, forKey key: String) {
        guard !data.isEmpty, data.count <= 10 * 1024 * 1024 else { return }
        let url = fileURL(forKey: key)
        ioQueue.async { [weak self] in
            guard let self = self else { return }
            try? self.fm.createDirectory(at: self.dirURL, withIntermediateDirectories: true)
            try? data.write(to: url, options: .atomic)
            self.trimIfNeeded()
        }
    }

    func clear() {
        ioQueue.async { [weak self] in
            guard let self = self else { return }
            try? self.fm.removeItem(at: self.dirURL)
            try? self.fm.createDirectory(at: self.dirURL, withIntermediateDirectories: true)
        }
    }

    private func trimIfNeeded() {
        let keys: [URLResourceKey] = [.contentModificationDateKey, .fileSizeKey]
        guard let urls = try? fm.contentsOfDirectory(at: dirURL, includingPropertiesForKeys: keys, options: [.skipsHiddenFiles]) else {
            return
        }
        var entries: [(url: URL, date: Date, size: Int64)] = []
        var total: Int64 = 0
        for u in urls {
            guard let rv = try? u.resourceValues(forKeys: Set(keys)),
                  let sz = rv.fileSize else { continue }
            let size64 = Int64(sz)
            total += size64
            entries.append((u, rv.contentModificationDate ?? .distantPast, size64))
        }
        guard total > maxBytes else { return }
        entries.sort { $0.date < $1.date }
        let target = Int64(Double(maxBytes) * 0.78)
        for e in entries {
            if total <= target { break }
            try? fm.removeItem(at: e.url)
            total -= e.size
        }
    }
}

// MARK: - Unified App Toast Presenter

enum ToastLevel: Equatable {
    case success
    case info
    case warning
    case error

    var icon: String {
        switch self {
        case .success: return "checkmark.circle.fill"
        case .info: return "info.circle.fill"
        case .warning: return "exclamationmark.triangle.fill"
        case .error: return "xmark.circle.fill"
        }
    }

    var tint: Color {
        switch self {
        case .success: return AppTheme.accent
        case .info: return AppTheme.cyan
        case .warning: return AppTheme.gold
        case .error: return AppTheme.danger
        }
    }
}

struct ToastItem: Identifiable, Equatable {
    let id = UUID()
    let message: String
    let level: ToastLevel
    let duration: TimeInterval
}

@MainActor
final class AppToastPresenter: ObservableObject {
    static let shared = AppToastPresenter()
    @Published private(set) var current: ToastItem? = nil
    private var dismissTask: Task<Void, Never>? = nil

    private init() {}

    func show(_ message: String, level: ToastLevel = .info, duration: TimeInterval = 2.6) {
        let trimmed = message.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        dismissTask?.cancel()
        let item = ToastItem(message: trimmed, level: level, duration: duration)
        withAnimation(.easeInOut(duration: 0.2)) {
            current = item
        }
        let ns = UInt64(max(1.0, duration) * 1_000_000_000)
        dismissTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: ns)
            guard !Task.isCancelled else { return }
            if self?.current?.id == item.id {
                withAnimation(.easeInOut(duration: 0.22)) {
                    self?.current = nil
                }
            }
        }
    }

    func success(_ message: String) { show(message, level: .success) }
    func info(_ message: String) { show(message, level: .info) }
    func warning(_ message: String) { show(message, level: .warning, duration: 3.2) }
    func error(_ message: String) { show(message, level: .error, duration: 3.5) }
}

struct AppToastOverlay: View {
    @ObservedObject private var presenter = AppToastPresenter.shared

    var body: some View {
        VStack {
            if let item = presenter.current {
                HStack(spacing: 8) {
                    Image(systemName: item.level.icon)
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(item.level.tint)
                    Text(item.message)
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(.white)
                        .lineLimit(2)
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .background(
                    Capsule()
                        .fill(Color.black.opacity(0.86))
                )
                .overlay(
                    Capsule()
                        .stroke(item.level.tint.opacity(0.45), lineWidth: 1)
                )
                .shadow(color: .black.opacity(0.3), radius: 10, y: 4)
                .padding(.top, 10)
                .padding(.horizontal, 20)
                .transition(.move(edge: .top).combined(with: .opacity))
            }
            Spacer()
        }
        .allowsHitTesting(false)
    }
}

// MARK: - Diagnostic Log Ring Buffer (HulTV-inspired)

final class DiagnosticLogStore: @unchecked Sendable {
    static let shared = DiagnosticLogStore()
    private let lock = NSLock()
    private var entries: [String] = []
    private let maxEntries = 120

    private init() {}

    func log(_ category: String, _ message: String) {
        let df = DateFormatter()
        df.locale = Locale(identifier: "en_US_POSIX")
        df.dateFormat = "HH:mm:ss"
        let line = "[\(df.string(from: Date()))] [\(category)] \(message)"
        lock.lock()
        entries.append(line)
        if entries.count > maxEntries {
            entries.removeFirst(entries.count - maxEntries)
        }
        lock.unlock()
    }

    func buildReport(appName: String = "云中TV iOS") -> String {
        let ver = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "?"
        let build = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "?"
        let os = UIDevice.current.systemVersion
        let model = UIDevice.current.model
        let memMB = Double(ProcessInfo.processInfo.physicalMemory) / (1024.0 * 1024.0)
        lock.lock()
        let snapshot = entries
        lock.unlock()
        var lines = [
            "=== \(appName) 诊断日志 ===",
            "版本: \(ver) (\(build))",
            "设备: \(model) / iOS \(os)",
            "内存: \(Int(memMB)) MB",
            "导出时间: \(ISO8601DateFormatter().string(from: Date()))",
            "日志条数: \(snapshot.count)",
            "---"
        ]
        if snapshot.isEmpty {
            lines.append("暂无诊断记录。")
        } else {
            lines.append(contentsOf: snapshot.reversed())
        }
        return lines.joined(separator: "\n")
    }
}
