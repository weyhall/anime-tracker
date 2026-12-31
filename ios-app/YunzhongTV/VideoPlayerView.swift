import AVFoundation
import AVKit
import CoreMedia
import MediaPlayer
import SwiftUI
import UIKit

// MARK: - AVPlayerLayer + PiP Wrapper

final class PlayerContainerUIView: UIView {
    override static var layerClass: AnyClass { AVPlayerLayer.self }
    var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
}

final class PiPControllerHolder: ObservableObject {
    var pipController: AVPictureInPictureController?
    @Published var isSupported: Bool = AVPictureInPictureController.isPictureInPictureSupported()
    @Published var isActive: Bool = false

    func toggle() {
        guard let pip = pipController else { return }
        if pip.isPictureInPictureActive {
            pip.stopPictureInPicture()
        } else {
            pip.startPictureInPicture()
        }
    }
}

struct PlayerLayerView: UIViewRepresentable {
    let player: AVPlayer
    let videoGravity: AVLayerVideoGravity
    let pipHolder: PiPControllerHolder

    func makeCoordinator() -> Coordinator {
        Coordinator(pipHolder: pipHolder)
    }

    func makeUIView(context: Context) -> PlayerContainerUIView {
        let view = PlayerContainerUIView()
        view.backgroundColor = .black
        view.playerLayer.player = player
        view.playerLayer.videoGravity = videoGravity

        if AVPictureInPictureController.isPictureInPictureSupported(),
           let pip = AVPictureInPictureController(playerLayer: view.playerLayer) {
            pip.delegate = context.coordinator
            pip.canStartPictureInPictureAutomaticallyFromInline = true
            pipHolder.pipController = pip
            DispatchQueue.main.async {
                pipHolder.isSupported = true
            }
        }
        return view
    }

    func updateUIView(_ uiView: PlayerContainerUIView, context: Context) {
        if uiView.playerLayer.player !== player {
            uiView.playerLayer.player = player
        }
        if uiView.playerLayer.videoGravity != videoGravity {
            uiView.playerLayer.videoGravity = videoGravity
        }
    }

    final class Coordinator: NSObject, AVPictureInPictureControllerDelegate {
        let pipHolder: PiPControllerHolder
        init(pipHolder: PiPControllerHolder) {
            self.pipHolder = pipHolder
        }
        func pictureInPictureControllerDidStartPictureInPicture(_ pictureInPictureController: AVPictureInPictureController) {
            DispatchQueue.main.async { self.pipHolder.isActive = true }
        }
        func pictureInPictureControllerDidStopPictureInPicture(_ pictureInPictureController: AVPictureInPictureController) {
            DispatchQueue.main.async { self.pipHolder.isActive = false }
        }
    }
}

struct AirPlayButton: UIViewRepresentable {
    func makeUIView(context: Context) -> AVRoutePickerView {
        let picker = AVRoutePickerView()
        picker.tintColor = .white
        picker.activeTintColor = UIColor(AppTheme.accent)
        picker.prioritizesVideoDevices = true
        return picker
    }
    func updateUIView(_ uiView: AVRoutePickerView, context: Context) {}
}

// MARK: - On-Device M3U8 Resource Loader (Zero Worker Hop)

final class LocalM3u8ResourceLoader: NSObject, AVAssetResourceLoaderDelegate, ObservableObject {
    let queue = DispatchQueue(label: "com.weyhall.yunzhong.m3u8loader")
    private let session: URLSession
    private let lock = NSLock()
    private var inFlight: [ObjectIdentifier: URLSessionDataTask] = [:]

    private static let userAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1 YunzhongTV-iOS/3.0"

    override init() {
        let cfg = URLSessionConfiguration.default
        cfg.timeoutIntervalForRequest = 4.0
        cfg.timeoutIntervalForResource = 8.0
        cfg.requestCachePolicy = .returnCacheDataElseLoad
        self.session = URLSession(configuration: cfg)
        super.init()
    }

    func cancelAll() {
        lock.lock()
        let tasks = Array(inFlight.values)
        inFlight.removeAll()
        lock.unlock()
        for task in tasks { task.cancel() }
    }

    func resourceLoader(
        _ resourceLoader: AVAssetResourceLoader,
        shouldWaitForLoadingOfRequestedResource loadingRequest: AVAssetResourceLoadingRequest
    ) -> Bool {
        guard let reqUrl = loadingRequest.request.url,
              reqUrl.absoluteString.lowercased().hasPrefix(LocalM3u8Cleaner.defaultPrefix),
              let realUrl = LocalM3u8Cleaner.originalURL(for: reqUrl) else {
            return false
        }

        var req = URLRequest(url: realUrl)
        req.timeoutInterval = 4.0
        req.cachePolicy = .returnCacheDataElseLoad
        req.setValue(Self.userAgent, forHTTPHeaderField: "User-Agent")
        req.setValue("application/vnd.apple.mpegurl, audio/mpegurl, text/plain, */*", forHTTPHeaderField: "Accept")

        let key = ObjectIdentifier(loadingRequest)
        let task = session.dataTask(with: req) { [weak self] data, response, error in
            self?.lock.lock()
            self?.inFlight.removeValue(forKey: key)
            self?.lock.unlock()

            if let error = error {
                if (error as NSError).code != NSURLErrorCancelled {
                    loadingRequest.finishLoading(with: error)
                }
                return
            }

            guard let http = response as? HTTPURLResponse,
                  (200..<300).contains(http.statusCode),
                  let rawData = data else {
                let status = (response as? HTTPURLResponse)?.statusCode ?? 502
                loadingRequest.finishLoading(with: NSError(domain: "LocalM3u8ResourceLoader", code: status, userInfo: [NSLocalizedDescriptionKey: "上游播放列表异常 (\(status))"]))
                return
            }

            let baseUrl = http.url ?? realUrl
            let outData: Data
            if let text = String(data: rawData, encoding: .utf8),
               text.trimmingCharacters(in: .whitespacesAndNewlines).hasPrefix("#EXTM3U") {
                let cleaned = LocalM3u8Cleaner.clean(rawText: text, baseUrl: baseUrl)
                outData = cleaned.text.data(using: .utf8) ?? rawData
            } else {
                outData = rawData
            }

            if let contentInfo = loadingRequest.contentInformationRequest {
                contentInfo.contentType = "com.apple.mpegurl"
                contentInfo.isByteRangeAccessSupported = false
                contentInfo.contentLength = Int64(outData.count)
            }
            if let resp = HTTPURLResponse(
                url: reqUrl,
                statusCode: 200,
                httpVersion: "HTTP/1.1",
                headerFields: [
                    "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
                    "Content-Length": "\(outData.count)"
                ]
            ) {
                loadingRequest.response = resp
            }
            if let dataReq = loadingRequest.dataRequest {
                let start = max(0, Int(dataReq.requestedOffset))
                if start < outData.count {
                    let end = dataReq.requestsAllDataToEndOfResource
                        ? outData.count
                        : min(outData.count, start + max(0, dataReq.requestedLength))
                    dataReq.respond(with: outData.subdata(in: start..<end))
                }
            }
            loadingRequest.finishLoading()
        }

        lock.lock()
        inFlight[key] = task
        lock.unlock()
        task.resume()
        return true
    }

    func resourceLoader(
        _ resourceLoader: AVAssetResourceLoader,
        didCancel loadingRequest: AVAssetResourceLoadingRequest
    ) {
        let key = ObjectIdentifier(loadingRequest)
        lock.lock()
        let task = inFlight.removeValue(forKey: key)
        lock.unlock()
        task?.cancel()
    }
}

// MARK: - Helpers

private func makeStreamItem(
    urlString: String,
    customHeaders: [String: String] = [:],
    isLiveStream: Bool = false,
    m3u8Loader: LocalM3u8ResourceLoader? = nil,
    useLocalAdClean: Bool = false
) -> AVPlayerItem? {
    guard let rawUrl = URL(string: urlString.trimmingCharacters(in: .whitespacesAndNewlines)) else { return nil }
    var headers = customHeaders
    if !isLiveStream && headers["User-Agent"] == nil {
        headers["User-Agent"] = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
    }
    let assetOptions: [String: Any]? = headers.isEmpty ? nil : ["AVURLAssetHTTPHeaderFieldsKey": headers]
    let asset: AVURLAsset
    if useLocalAdClean, let loader = m3u8Loader, let customUrl = LocalM3u8Cleaner.customURL(for: rawUrl) {
        asset = AVURLAsset(url: customUrl, options: assetOptions)
        asset.resourceLoader.setDelegate(loader, queue: loader.queue)
    } else {
        asset = AVURLAsset(url: rawUrl, options: assetOptions)
    }
    let item = AVPlayerItem(asset: asset)
    item.preferredForwardBufferDuration = 2.0
    item.canUseNetworkResourcesForLiveStreamingWhilePaused = true
    return item
}

private func bufferedAheadSeconds(_ item: AVPlayerItem?) -> Double {
    guard let item = item else { return 0 }
    let now = item.currentTime().seconds
    guard now.isFinite else { return 0 }
    for value in item.loadedTimeRanges {
        let range = value.timeRangeValue
        let start = range.start.seconds
        let end = start + range.duration.seconds
        if start <= now + 0.5 && end >= now {
            return max(0, end - now)
        }
    }
    return 0
}

@ViewBuilder
private func streamDiagOverlayView(
    title: String,
    rows: [(String, String)],
    logs: [StreamDiagnosticEntry],
    onCopy: @escaping () -> Void,
    onClose: @escaping () -> Void
) -> some View {
    VStack(alignment: .leading, spacing: 6) {
        HStack(spacing: 8) {
            Text(title)
                .font(.system(size: 12, weight: .bold))
                .foregroundStyle(AppTheme.accent)
            Spacer()
            Button("复制") { onCopy() }
                .font(.system(size: 11, weight: .semibold))
                .foregroundStyle(.white)
            Button("关闭") { onClose() }
                .font(.system(size: 11, weight: .semibold))
                .foregroundStyle(.white.opacity(0.8))
        }
        ForEach(Array(rows.enumerated()), id: \.offset) { _, pair in
            HStack(alignment: .top, spacing: 6) {
                Text(pair.0)
                    .font(.system(size: 10, design: .monospaced))
                    .foregroundStyle(.white.opacity(0.6))
                    .frame(width: 48, alignment: .leading)
                Text(pair.1)
                    .font(.system(size: 10, design: .monospaced))
                    .foregroundStyle(.white)
                    .lineLimit(2)
            }
        }
        if !logs.isEmpty {
            Divider().background(Color.white.opacity(0.2))
            ForEach(logs.prefix(4)) { entry in
                Text("[\(entry.timestamp)] \(entry.message)")
                    .font(.system(size: 9.5, design: .monospaced))
                    .foregroundStyle(.white.opacity(0.8))
                    .lineLimit(1)
            }
        }
    }
    .padding(10)
    .frame(maxWidth: 320, alignment: .leading)
    .background(RoundedRectangle(cornerRadius: 10).fill(Color.black.opacity(0.84)))
    .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.white.opacity(0.2), lineWidth: 1))
}

private func formatClock(_ seconds: Double) -> String {
    guard seconds.isFinite && seconds >= 0 else { return "00:00" }
    let total = Int(seconds)
    let h = total / 3600
    let m = (total % 3600) / 60
    let s = total % 60
    if h > 0 { return String(format: "%d:%02d:%02d", h, m, s) }
    return String(format: "%02d:%02d", m, s)
}

private func formatResolution(_ size: CGSize) -> String {
    let h = Int(max(0, size.height))
    let w = Int(max(0, size.width))
    if h >= 2000 || w >= 3800 { return "4K" }
    if h >= 1400 || w >= 2500 { return "2K" }
    if h >= 1000 || w >= 1900 { return "1080P" }
    if h >= 700 || w >= 1200 { return "720P" }
    if h > 0 { return "\(h)P" }
    return ""
}

private func currentBrightness() -> CGFloat {
    if let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first {
        return scene.screen.brightness
    }
    return 0.5
}

private func setBrightness(_ val: CGFloat) {
    let clamped = max(0.05, min(1.0, val))
    if let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first {
        scene.screen.brightness = clamped
    }
}

final class SystemVolumeController: ObservableObject {
    weak var slider: UISlider?

    func setVolume(_ value: Float) {
        let clamped = max(0.0, min(1.0, value))
        DispatchQueue.main.async { [weak self] in
            if let active = self?.slider ?? MainRootContainerViewController.shared?.activeVolumeSlider {
                active.setValue(clamped, animated: false)
                active.sendActions(for: .valueChanged)
            }
        }
    }
}

@MainActor
final class VolumeButtonMonitor: ObservableObject {
    @Published var hudVolume: Float? = nil
    private var observation: NSKeyValueObservation? = nil
    private var dismissTask: Task<Void, Never>? = nil
    private var hasReceivedInitial: Bool = false
    private var suppressUntil: Date = .distantPast

    func start() {
        guard observation == nil else { return }
        hasReceivedInitial = false
        let session = AVAudioSession.sharedInstance()
        observation = session.observe(\.outputVolume, options: [.new]) { [weak self] s, _ in
            let vol = s.outputVolume
            DispatchQueue.main.async {
                guard let self = self else { return }
                if !self.hasReceivedInitial {
                    self.hasReceivedInitial = true
                    return
                }
                if Date() < self.suppressUntil {
                    return
                }
                self.show(volume: vol)
            }
        }
    }

    func stop() {
        observation?.invalidate()
        observation = nil
        dismissTask?.cancel()
        dismissTask = nil
        hudVolume = nil
    }

    func suppressNextChange() {
        suppressUntil = Date().addingTimeInterval(0.35)
    }

    private func show(volume: Float) {
        let clamped = max(0, min(1, volume))
        withAnimation(.easeOut(duration: 0.14)) {
            hudVolume = clamped
        }
        dismissTask?.cancel()
        dismissTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 1_100_000_000)
            guard !Task.isCancelled else { return }
            withAnimation(.easeInOut(duration: 0.2)) {
                self?.hudVolume = nil
            }
        }
    }
}

private struct LandscapeVolumeHudPill: View {
    let volume: Float

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: volume <= 0.01 ? "speaker.slash.fill" : (volume < 0.4 ? "speaker.wave.1.fill" : "speaker.wave.2.fill"))
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(.white)
            ZStack(alignment: .leading) {
                Capsule()
                    .fill(Color.white.opacity(0.24))
                    .frame(width: 112, height: 5)
                Capsule()
                    .fill(AppTheme.accent)
                    .frame(width: max(4, 112 * CGFloat(max(0, min(1, volume)))), height: 5)
            }
            Text("\(Int(round(volume * 100)))%")
                .font(.system(size: 11, weight: .bold, design: .monospaced))
                .foregroundStyle(.white)
                .frame(width: 34, alignment: .trailing)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .background(Capsule().fill(Color.black.opacity(0.8)))
        .overlay(Capsule().stroke(Color.white.opacity(0.18), lineWidth: 1))
        .allowsHitTesting(false)
    }
}

struct HiddenSystemVolumeView: UIViewRepresentable {
    let controller: SystemVolumeController

    func makeUIView(context: Context) -> MPVolumeView {
        let view = MPVolumeView(frame: CGRect(x: 0, y: 0, width: 1, height: 1))
        view.clipsToBounds = true
        view.showsRouteButton = false
        if let slider = view.subviews.first(where: { $0 is UISlider }) as? UISlider {
            controller.slider = slider
        }
        return view
    }

    func updateUIView(_ uiView: MPVolumeView, context: Context) {
        if controller.slider == nil,
           let slider = uiView.subviews.first(where: { $0 is UISlider }) as? UISlider {
            controller.slider = slider
        }
    }
}

// MARK: - VOD Gesture Player

struct VodPlayerView: View {
    let mediaItem: MediaItem
    let sources: [PlaySourceResult]
    let initialSourceIndex: Int
    let initialEpisodeIndex: Int
    let initialPosition: Double
    var onClose: (() -> Void)? = nil
    let onFinish: (Int, Int, Double, Double) -> Void

    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: AppStore

    @State private var player = AVPlayer()
    @StateObject private var pipHolder = PiPControllerHolder()
    @StateObject private var volumeController = SystemVolumeController()
    @StateObject private var volumeMonitor = VolumeButtonMonitor()
    @StateObject private var m3u8Loader = LocalM3u8ResourceLoader()
    @ObservedObject private var orientationState = OrientationState.shared
    @GestureState private var isHoldingFastForward: Bool = false

    @State private var sourceIdx: Int
    @State private var epIdx: Int
    @State private var isPlaying: Bool = true
    @State private var isBuffering: Bool = true
    @State private var currentPos: Double = 0
    @State private var currentDur: Double = 0
    @State private var sliderPos: Double = 0
    @State private var isDraggingSlider: Bool = false

    @State private var playbackRate: Float = 1.0
    @State private var isTempFastForward: Bool = false
    @State private var videoGravity: AVLayerVideoGravity = .resizeAspect
    @State private var resolutionText: String = ""
    @State private var isLocked: Bool = false
    @State private var isLandscape: Bool = UIDevice.current.userInterfaceIdiom == .phone ? true : false
    @State private var showControls: Bool = true
    @State private var hideControlsTask: Task<Void, Never>? = nil
    @State private var startupWatchdogTask: Task<Void, Never>? = nil
    @State private var seekHudTask: Task<Void, Never>? = nil
    @State private var lastSeekAt: Date = .distantPast

    @State private var showEpisodesSheet: Bool = false
    @State private var selectedSheetChunk: Int = 0
    @State private var reverseSheetEpisodes: Bool = false
    @State private var showSourcesSheet: Bool = false
    @State private var showSkipSheet: Bool = false
    @State private var statusBanner: String? = nil
    @State private var bannerTask: Task<Void, Never>? = nil
    @State private var gestureHudText: String? = nil
    @State private var gestureHudIcon: String = ""
    @State private var nextEpCountdown: Int? = nil

    @State private var danmakuComments: [DanmakuComment] = []
    @State private var skipSegments: [SkipSegment] = []
    @State private var skipSourceLabel: String = ""
    @State private var skipLoading: Bool = false
    @State private var introAutoSkippedEp: Int = -1
    @State private var showDiagPanel: Bool = false
    @State private var showTracksDrawer: Bool = false
    @State private var aiTranslateText: String = ""
    @State private var aiTranslateResult: String = ""
    @State private var aiTranslating: Bool = false
    @State private var diagLogs: [StreamDiagnosticEntry] = []
    @State private var bufferStallSince: Date? = nil
    @State private var softReloadedForStall: Bool = false
    @State private var timeObserver: Any? = nil
    @State private var endObserver: NSObjectProtocol? = nil
    @State private var interruptionObserver: NSObjectProtocol? = nil
    @State private var itemStatusObs: NSKeyValueObservation? = nil
    @State private var pendingSeekSec: Double = 0
    @State private var failedSourceKeys: Set<String> = []
    @State private var scrobbledEps: Set<Int> = []
    @State private var lastSavedAt: Date = .distantPast
    @State private var pendingWatchSec: Int = 0
    @State private var outroTriggeredForEp: Int = -1
    @State private var didFinalize: Bool = false

    @State private var dragStartPos: Double = 0
    @State private var dragStartBrightness: CGFloat = 0.5
    @State private var dragStartVolume: Float = 0.5
    @State private var dragMode: DragMode = .none

    private enum DragMode { case none, seek, brightness, volume, exitSwipe }
    private let speedOptions: [Float] = [0.75, 1.0, 1.25, 1.5, 2.0]

    init(
        mediaItem: MediaItem,
        sources: [PlaySourceResult],
        initialSourceIndex: Int,
        initialEpisodeIndex: Int,
        initialPosition: Double,
        onClose: (() -> Void)? = nil,
        onFinish: @escaping (Int, Int, Double, Double) -> Void
    ) {
        self.mediaItem = mediaItem
        self.sources = sources
        self.initialSourceIndex = initialSourceIndex
        self.initialEpisodeIndex = initialEpisodeIndex
        self.initialPosition = initialPosition
        self.onClose = onClose
        self.onFinish = onFinish
        let clampedSourceIdx = max(0, min(initialSourceIndex, max(0, sources.count - 1)))
        let maxEpIdx = sources.indices.contains(clampedSourceIdx) ? max(0, sources[clampedSourceIdx].episodes.count - 1) : 0
        _sourceIdx = State(initialValue: clampedSourceIdx)
        _epIdx = State(initialValue: max(0, min(initialEpisodeIndex, maxEpIdx)))
    }

    private var activeSource: PlaySourceResult? {
        guard sources.indices.contains(sourceIdx) else { return nil }
        return sources[sourceIdx]
    }

    private var activeEpisode: PlayEpisode? {
        guard let sr = activeSource, sr.episodes.indices.contains(epIdx) else { return nil }
        return sr.episodes[epIdx]
    }

    private var activeEpNumber: Int {
        if let label = activeEpisode?.label {
            let n = PlaySourceResult.extractEpisodeNumber(label)
            if n > 0 { return n }
        }
        return epIdx + 1
    }

    var body: some View {
        GeometryReader { geo in
            let isHardwareLandscape = geo.size.width > geo.size.height
            let useSoftLandscape = !isHardwareLandscape && orientationState.softLandscapeActive
            let effectiveLandscape = isHardwareLandscape || useSoftLandscape
            let canvasSize = useSoftLandscape ? CGSize(width: geo.size.height, height: geo.size.width) : geo.size
            let winInsets = OrientationManager.activeKeyWindow(in: OrientationManager.activeWindowScene())?.safeAreaInsets ?? .zero
            let leadingSafePad: CGFloat = useSoftLandscape ? max(20, winInsets.top) : max(16, winInsets.left)
            let trailingSafePad: CGFloat = useSoftLandscape ? max(20, winInsets.bottom) : max(16, winInsets.right)
            let topSafePad: CGFloat = useSoftLandscape ? 12 : max(12, winInsets.top)
            let bottomSafePad: CGFloat = useSoftLandscape ? 16 : max(16, winInsets.bottom)

            ZStack {
                Color.black

                ZStack {
                    Color.black

                    HiddenSystemVolumeView(controller: volumeController)
                        .frame(width: 1, height: 1)
                        .opacity(0.01)
                        .offset(x: -1000, y: -1000)
                        .allowsHitTesting(false)

                    PlayerLayerView(player: player, videoGravity: videoGravity, pipHolder: pipHolder)

                    DanmakuOverlayView(
                        player: player,
                        comments: danmakuComments,
                        enabled: store.danmakuEnabled,
                        opacity: store.danmakuOpacity,
                        isPlaying: isPlaying
                    )

                    // Gesture capture layer:
                    // - Single tap: toggle controls
                    // - Double tap: toggle play/pause (+ HUD feedback)
                    // - True long-press (>= 0.45s without moving): temporary 2.0x fast-forward until release
                    // - Left-edge swipe right: exit player
                    // - Horizontal drag: seek; Vertical drag (left): brightness; Vertical drag (right): volume
                    let longPressHold = LongPressGesture(minimumDuration: 0.45, maximumDistance: 15)
                        .sequenced(before: DragGesture(minimumDistance: 0))
                        .updating($isHoldingFastForward) { value, state, _ in
                            if case .second(true, _) = value {
                                state = true
                            }
                        }

                    Color.clear
                        .contentShape(Rectangle())
                        .onTapGesture(count: 2) {
                            guard !isLocked else { return }
                            togglePlayPause()
                            gestureHudIcon = isPlaying ? "play.fill" : "pause.fill"
                            gestureHudText = isPlaying ? "继续播放" : "已暂停"
                            Haptics.light()
                            seekHudTask?.cancel()
                            seekHudTask = Task {
                                try? await Task.sleep(nanoseconds: 650_000_000)
                                if !Task.isCancelled && dragMode == .none {
                                    gestureHudText = nil
                                }
                            }
                        }
                        .onTapGesture(count: 1) {
                            withAnimation(.easeInOut(duration: 0.2)) {
                                showControls.toggle()
                            }
                            if showControls { scheduleAutoHide() }
                        }
                        .simultaneousGesture(longPressHold)
                        .gesture(
                            DragGesture(minimumDistance: 14)
                                .onChanged { value in
                                    guard !isLocked && !isTempFastForward else { return }
                                    handleDragChanged(value: value, size: canvasSize)
                                }
                                .onEnded { value in
                                    guard !isLocked else { return }
                                    handleDragEnded(value: value, size: canvasSize)
                                }
                        )
                        .onChange(of: isHoldingFastForward) { holding in
                            if holding {
                                guard !isLocked && isPlaying && dragMode == .none else { return }
                                if !isTempFastForward {
                                    isTempFastForward = true
                                    player.rate = 2.0
                                    Haptics.light()
                                }
                            } else if isTempFastForward {
                                isTempFastForward = false
                                if isPlaying { player.rate = playbackRate }
                            }
                        }
                        .onChange(of: isHardwareLandscape) { hwLand in
                            isLandscape = hwLand
                            if hwLand && orientationState.softLandscapeActive {
                                orientationState.softLandscapeActive = false
                            }
                        }

                // Buffering spinner (hidden while unlocked controls overlay shows inline spinner on center play button)
                if isBuffering && (!showControls || isLocked) {
                    ProgressView()
                        .scaleEffect(1.3)
                        .tint(AppTheme.accent)
                        .allowsHitTesting(false)
                }

                // Temp 2x / Gesture / Status HUD
                VStack(spacing: 10) {
                    if isTempFastForward {
                        HStack(spacing: 6) {
                            Image(systemName: "forward.fill")
                            Text("2.0x 快进中")
                        }
                        .font(.system(size: 13, weight: .bold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 6)
                        .background(Capsule().fill(Color.black.opacity(0.76)))
                    }
                    if let hud = gestureHudText {
                        HStack(spacing: 8) {
                            if !gestureHudIcon.isEmpty {
                                Image(systemName: gestureHudIcon).foregroundStyle(AppTheme.accent)
                            }
                            Text(hud).font(.system(size: 15, weight: .bold)).foregroundStyle(.white)
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 10)
                        .background(RoundedRectangle(cornerRadius: 12).fill(Color.black.opacity(0.78)))
                    }
                    if let banner = statusBanner {
                        Text(banner)
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 6)
                            .background(Capsule().fill(Color.black.opacity(0.78)))
                    }
                    if let countdown = nextEpCountdown {
                        Text("即将播放下一集（\(countdown)s）")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(AppTheme.accent)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 6)
                            .background(Capsule().fill(Color.black.opacity(0.82)))
                    }
                    Spacer()
                }
                .padding(.top, 56)
                .allowsHitTesting(false)

                // Floating TheIntroDB skip button (above bottom controls)
                if let seg = activeSkipSegment, !isLocked {
                    VStack {
                        Spacer()
                        HStack {
                            Spacer()
                            Button {
                                performSkipSegment(seg)
                            } label: {
                                HStack(spacing: 6) {
                                    Text("跳过\(seg.label)")
                                    Image(systemName: "forward.fill")
                                }
                                .font(.system(size: 13, weight: .bold))
                                .foregroundStyle(.black)
                                .padding(.horizontal, 14)
                                .padding(.vertical, 8)
                                .background(Capsule().fill(AppTheme.accent))
                                .shadow(radius: 8)
                            }
                            .padding(.trailing, trailingSafePad)
                            .padding(.bottom, showControls ? bottomSafePad + 68 : bottomSafePad + 22)
                        }
                    }
                }

                // Stream diagnostics overlay
                if showDiagPanel && !isLocked {
                    VStack {
                        HStack {
                            streamDiagOverlayView(
                                title: "点播流诊断",
                                rows: vodDiagRows,
                                logs: diagLogs,
                                onCopy: {
                                    UIPasteboard.general.string = vodDiagRows.map { "\($0.0): \($0.1)" }.joined(separator: "\n") + (diagLogs.isEmpty ? "" : "\n---\n" + diagLogs.map { "[\($0.timestamp)] \($0.message)" }.joined(separator: "\n"))
                                    showBanner("已复制流诊断日志")
                                },
                                onClose: { showDiagPanel = false }
                            )
                            Spacer()
                        }
                        Spacer()
                    }
                    .padding(.leading, leadingSafePad)
                    .padding(.top, topSafePad + 48)
                }

                // Controls overlay
                if showControls {
                    if isLocked {
                        VStack {
                            Spacer()
                            HStack {
                                Button {
                                    isLocked = false
                                    Haptics.selection()
                                    scheduleAutoHide()
                                } label: {
                                    Image(systemName: "lock.fill")
                                        .font(.system(size: 18, weight: .bold))
                                        .foregroundStyle(.white)
                                        .padding(14)
                                        .background(Circle().fill(Color.black.opacity(0.68)))
                                }
                                .padding(.leading, 24)
                                Spacer()
                            }
                            Spacer()
                        }
                    } else {
                        controlsOverlay(
                            isCurrentlyLandscape: effectiveLandscape,
                            leadingPad: leadingSafePad,
                            trailingPad: trailingSafePad,
                            topPad: topSafePad,
                            bottomPad: bottomSafePad
                        )
                        .transition(.opacity)
                    }
                }

                // Landscape physical-button Volume HUD (rotates with player canvas)
                if let vol = volumeMonitor.hudVolume {
                    VStack {
                        LandscapeVolumeHudPill(volume: vol)
                            .padding(.top, topSafePad + 6)
                        Spacer()
                    }
                    .allowsHitTesting(false)
                    .transition(.opacity)
                }

                // In-canvas right-side landscape drawers (never portrait bottom sheets!)
                if showEpisodesSheet || showSourcesSheet || showSkipSheet || showTracksDrawer {
                    ZStack(alignment: .trailing) {
                        Color.black.opacity(0.45)
                            .contentShape(Rectangle())
                            .onTapGesture {
                                withAnimation(.easeInOut(duration: 0.2)) {
                                    showEpisodesSheet = false
                                    showSourcesSheet = false
                                    showSkipSheet = false
                                    showTracksDrawer = false
                                }
                                scheduleAutoHide()
                            }

                        let drawerWidth = min(380, max(270, canvasSize.width * 0.46))
                        Group {
                            if showEpisodesSheet {
                                episodesDrawerView(topPad: topSafePad, bottomPad: bottomSafePad, trailingPad: trailingSafePad)
                            } else if showSourcesSheet {
                                sourcesDrawerView(topPad: topSafePad, bottomPad: bottomSafePad, trailingPad: trailingSafePad)
                            } else if showTracksDrawer {
                                tracksDrawerView(topPad: topSafePad, bottomPad: bottomSafePad, trailingPad: trailingSafePad)
                            } else {
                                skipSettingsDrawerView(topPad: topSafePad, bottomPad: bottomSafePad, trailingPad: trailingSafePad)
                            }
                        }
                        .frame(width: drawerWidth, height: canvasSize.height)
                        .background(Color(red: 0.07, green: 0.09, blue: 0.13).opacity(0.95))
                        .overlay(alignment: .leading) {
                            Rectangle()
                                .fill(Color.white.opacity(0.14))
                                .frame(width: 1)
                        }
                        .transition(.move(edge: .trailing).combined(with: .opacity))
                    }
                    .frame(width: canvasSize.width, height: canvasSize.height)
                    .zIndex(50)
                }
                }
                .frame(width: canvasSize.width, height: canvasSize.height)
                .clipped()
                .rotationEffect(useSoftLandscape ? .degrees(90) : .zero)
                .position(x: geo.size.width / 2, y: geo.size.height / 2)
                .animation(.easeInOut(duration: 0.22), value: useSoftLandscape)
            }
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .ignoresSafeArea()
        .statusBarHidden(true)
        .persistentSystemOverlays(.hidden)
        .onAppear {
            didFinalize = false
            attachObservers()
            setupRemoteCommands()
            volumeMonitor.start()
            playCurrent(resumeSec: initialPosition)
            scheduleAutoHide()
        }
        .onDisappear {
            hideControlsTask?.cancel()
            bannerTask?.cancel()
            startupWatchdogTask?.cancel()
            seekHudTask?.cancel()
            m3u8Loader.cancelAll()
            volumeMonitor.stop()
            detachObservers()
            clearRemoteCommands()
            UIApplication.shared.isIdleTimerDisabled = false
            finalizePlaybackIfNeeded()
            setPlaybackAudioSession(active: false)
            if onClose == nil {
                OrientationManager.lockPortraitIfPhone()
            }
        }
    }

    // MARK: - Controls Overlay

    private func controlsOverlay(
        isCurrentlyLandscape: Bool,
        leadingPad: CGFloat = 16,
        trailingPad: CGFloat = 16,
        topPad: CGFloat = 12,
        bottomPad: CGFloat = 16
    ) -> some View {
        VStack(spacing: 0) {
            // Top bar
            HStack(spacing: 12) {
                Button {
                    closePlayer()
                } label: {
                    Image(systemName: "chevron.left")
                        .font(.system(size: 18, weight: .bold))
                        .foregroundStyle(.white)
                        .frame(width: 44, height: 44)
                        .background(Circle().fill(Color.white.opacity(0.16)))
                        .contentShape(Circle())
                }

                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) {
                        Text(mediaItem.title)
                            .font(.system(size: 15, weight: .bold))
                            .foregroundStyle(.white)
                            .lineLimit(1)
                        if !resolutionText.isEmpty {
                            Text(resolutionText)
                                .font(.system(size: 10, weight: .heavy))
                                .foregroundStyle(.black)
                                .padding(.horizontal, 6)
                                .padding(.vertical, 2)
                                .background(Capsule().fill(AppTheme.accent))
                        }
                    }
                    if let sr = activeSource, let ep = activeEpisode {
                        Text("\(sr.displayName) · \(ep.label)")
                            .font(.system(size: 12))
                            .foregroundStyle(.white.opacity(0.75))
                            .lineLimit(1)
                    }
                }

                Spacer()

                Button {
                    showDiagPanel.toggle()
                    Haptics.selection()
                    scheduleAutoHide()
                } label: {
                    Image(systemName: showDiagPanel ? "info.circle.fill" : "info.circle")
                        .font(.system(size: 16))
                        .foregroundStyle(showDiagPanel ? AppTheme.accent : .white)
                        .frame(width: 34, height: 34)
                }

                Button {
                    toggleDanmaku()
                } label: {
                    Image(systemName: store.danmakuEnabled ? "text.bubble.fill" : "text.bubble")
                        .font(.system(size: 16))
                        .foregroundStyle(store.danmakuEnabled ? AppTheme.accent : .white)
                        .frame(width: 34, height: 34)
                }

                if pipHolder.isSupported {
                    Button {
                        pipHolder.toggle()
                    } label: {
                        Image(systemName: "pip.enter")
                            .font(.system(size: 16))
                            .foregroundStyle(.white)
                            .frame(width: 34, height: 34)
                    }
                }

                AirPlayButton()
                    .frame(width: 34, height: 34)

                Button {
                    isLocked = true
                    Haptics.selection()
                } label: {
                    Image(systemName: "lock.open")
                        .font(.system(size: 16))
                        .foregroundStyle(.white)
                        .frame(width: 34, height: 34)
                }
            }
            .padding(.leading, leadingPad)
            .padding(.trailing, trailingPad)
            .padding(.top, topPad)
            .padding(.bottom, 18)
            .background(
                LinearGradient(colors: [.black.opacity(0.78), .clear], startPoint: .top, endPoint: .bottom)
            )

            Spacer()

            // Center transport controls: -10s / Play-Pause / +10s
            HStack(spacing: 42) {
                Button {
                    stepSeek(-10)
                } label: {
                    Image(systemName: "gobackward.10")
                        .font(.system(size: 23, weight: .semibold))
                        .foregroundStyle(.white)
                        .frame(width: 52, height: 52)
                        .background(Circle().fill(Color.black.opacity(0.46)))
                        .overlay(Circle().stroke(Color.white.opacity(0.18), lineWidth: 1))
                }

                Button {
                    togglePlayPause()
                    Haptics.light()
                    scheduleAutoHide()
                } label: {
                    ZStack {
                        Circle()
                            .fill(Color.black.opacity(0.54))
                            .frame(width: 64, height: 64)
                            .overlay(Circle().stroke(AppTheme.accent.opacity(0.72), lineWidth: 1.5))
                        if isBuffering {
                            ProgressView()
                                .tint(AppTheme.accent)
                                .scaleEffect(1.1)
                        } else {
                            Image(systemName: isPlaying ? "pause.fill" : "play.fill")
                                .font(.system(size: 26, weight: .bold))
                                .foregroundStyle(.white)
                                .offset(x: isPlaying ? 0 : 2)
                        }
                    }
                }

                Button {
                    stepSeek(10)
                } label: {
                    Image(systemName: "goforward.10")
                        .font(.system(size: 23, weight: .semibold))
                        .foregroundStyle(.white)
                        .frame(width: 52, height: 52)
                        .background(Circle().fill(Color.black.opacity(0.46)))
                        .overlay(Circle().stroke(Color.white.opacity(0.18), lineWidth: 1))
                }
            }

            Spacer()

            // Bottom bar
            VStack(spacing: 10) {
                // Timeline slider
                HStack(spacing: 10) {
                    Text(formatClock(isDraggingSlider ? sliderPos : currentPos))
                        .font(.system(size: 11, weight: .medium).monospacedDigit())
                        .foregroundStyle(.white)
                        .frame(minWidth: 42, alignment: .leading)

                    Slider(
                        value: Binding(
                            get: { isDraggingSlider ? sliderPos : currentPos },
                            set: { val in
                                isDraggingSlider = true
                                sliderPos = val
                            }
                        ),
                        in: 0...max(1, currentDur)
                    ) { editing in
                        if editing {
                            hideControlsTask?.cancel()
                        } else {
                            isDraggingSlider = false
                            let cm = CMTime(seconds: sliderPos, preferredTimescale: 600)
                            player.seek(to: cm, toleranceBefore: .zero, toleranceAfter: .zero)
                            currentPos = sliderPos
                            scheduleAutoHide()
                        }
                    }
                    .tint(AppTheme.accent)

                    Text(formatClock(currentDur))
                        .font(.system(size: 11, weight: .medium).monospacedDigit())
                        .foregroundStyle(.white.opacity(0.78))
                        .frame(minWidth: 42, alignment: .trailing)
                }

                // Controls row
                HStack(spacing: 14) {
                    Button {
                        togglePlayPause()
                        scheduleAutoHide()
                    } label: {
                        Image(systemName: isPlaying ? "pause.fill" : "play.fill")
                            .font(.system(size: 20, weight: .bold))
                            .foregroundStyle(.white)
                            .frame(width: 36, height: 36)
                    }

                    Button {
                        stepEpisode(1)
                        scheduleAutoHide()
                    } label: {
                        Image(systemName: "forward.end.fill")
                            .font(.system(size: 17))
                            .foregroundStyle((activeSource?.episodes.count ?? 0) > epIdx + 1 ? .white : .white.opacity(0.35))
                    }
                    .disabled((activeSource?.episodes.count ?? 0) <= epIdx + 1)

                    Spacer()

                    Button {
                        showSkipSheet = true
                    } label: {
                        Text("跳片头")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(store.hasSkipOverride(for: mediaItem.progressKey) ? AppTheme.accent : .white)
                    }

                    Menu {
                        ForEach(speedOptions, id: \.self) { r in
                            Button {
                                applyPlaybackRate(r)
                            } label: {
                                HStack {
                                    Text(formatRateLabel(r))
                                    if abs(playbackRate - r) < 0.01 { Image(systemName: "checkmark") }
                                }
                            }
                        }
                    } label: {
                        Text(formatRateLabel(playbackRate))
                            .font(.system(size: 13, weight: .bold))
                            .foregroundStyle(abs(playbackRate - 1.0) > 0.01 ? AppTheme.accent : .white)
                    }

                    Button {
                        videoGravity = videoGravity == .resizeAspect ? .resizeAspectFill : .resizeAspect
                        showBanner(videoGravity == .resizeAspect ? "画面：适应" : "画面：铺满")
                        scheduleAutoHide()
                    } label: {
                        Text(videoGravity == .resizeAspect ? "适应" : "铺满")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(.white)
                    }

                    Button {
                        showTracksDrawer = true
                        scheduleAutoHide()
                    } label: {
                        Text("音轨字幕")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(.white)
                    }

                    Button {
                        showSourcesSheet = true
                    } label: {
                        Text("换线")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(.white)
                    }

                    Button {
                        showEpisodesSheet = true
                    } label: {
                        Text("选集")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(.white)
                    }

                    Button {
                        if isCurrentlyLandscape {
                            OrientationManager.switchToPortrait()
                            showBanner("切换至竖屏")
                        } else {
                            OrientationManager.enterLandscape(allowSoftFallback: true)
                            showBanner("切换至横屏")
                        }
                        Haptics.selection()
                        scheduleAutoHide()
                    } label: {
                        Image(systemName: isCurrentlyLandscape ? "rectangle.portrait.rotate" : "rectangle.landscape.rotate")
                            .font(.system(size: 16))
                            .foregroundStyle(.white)
                            .frame(width: 38, height: 38)
                            .contentShape(Rectangle())
                    }
                }
            }
            .padding(.leading, leadingPad)
            .padding(.trailing, trailingPad)
            .padding(.top, 20)
            .padding(.bottom, bottomPad)
            .background(
                LinearGradient(colors: [.clear, .black.opacity(0.82)], startPoint: .top, endPoint: .bottom)
            )
        }
    }

    // MARK: - Landscape Side Drawers

    private func drawerHeader(title: String, onClose: @escaping () -> Void) -> some View {
        HStack {
            Text(title)
                .font(.system(size: 16, weight: .bold))
                .foregroundStyle(.white)
                .lineLimit(1)
            Spacer()
            Button(action: onClose) {
                Image(systemName: "xmark.circle.fill")
                    .font(.system(size: 20))
                    .foregroundStyle(.white.opacity(0.75))
            }
        }
    }

    private func episodesDrawerView(topPad: CGFloat, bottomPad: CGFloat, trailingPad: CGFloat) -> some View {
        let watchedSet = store.watchedEpisodes(for: mediaItem.progressKey)
        return VStack(alignment: .leading, spacing: 10) {
            drawerHeader(title: "选集（\(activeSource?.displayName ?? "")）") {
                showEpisodesSheet = false
                scheduleAutoHide()
            }

            if let sr = activeSource {
                let chunks = sr.episodes.count > 48
                    ? PlaySourceResult.buildEpisodeChunks(total: sr.episodes.count, chunkSize: 50)
                    : []
                let safeChunkIdx = chunks.isEmpty ? 0 : max(0, min(selectedSheetChunk, chunks.count - 1))
                let start = chunks.isEmpty ? 0 : chunks[safeChunkIdx].startIndex
                let end = chunks.isEmpty ? sr.episodes.count : chunks[safeChunkIdx].endIndex
                let basePairs = (start..<end).map { ($0, sr.episodes[$0]) }
                let visiblePairs = reverseSheetEpisodes ? Array(basePairs.reversed()) : basePairs

                if !chunks.isEmpty || sr.episodes.count > 1 {
                    HStack(spacing: 8) {
                        if !chunks.isEmpty {
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 6) {
                                    ForEach(chunks) { chunk in
                                        Button(chunk.label) {
                                            selectedSheetChunk = chunk.id
                                            Haptics.selection()
                                        }
                                        .buttonStyle(MobilePillButtonStyle(selected: chunk.id == safeChunkIdx))
                                    }
                                }
                            }
                        } else {
                            Spacer()
                        }
                        Button(reverseSheetEpisodes ? "倒序" : "正序") {
                            reverseSheetEpisodes.toggle()
                            Haptics.selection()
                        }
                        .buttonStyle(MobilePillButtonStyle(selected: reverseSheetEpisodes))
                    }
                }

                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                            ForEach(visiblePairs, id: \.0) { idx, ep in
                                let num = PlaySourceResult.extractEpisodeNumber(ep.label)
                                let epNum = num > 0 ? num : (idx + 1)
                                let isWatched = watchedSet.contains(epNum)
                                Button {
                                    showEpisodesSheet = false
                                    epIdx = idx
                                    playCurrent(resumeSec: 0)
                                    scheduleAutoHide()
                                } label: {
                                    HStack(spacing: 3) {
                                        Text(ep.label)
                                            .font(.system(size: 12, weight: idx == epIdx ? .bold : .medium))
                                            .lineLimit(1)
                                        if isWatched {
                                            Image(systemName: "checkmark.circle.fill")
                                                .font(.system(size: 10))
                                                .foregroundStyle(idx == epIdx ? .white : AppTheme.accent)
                                        }
                                    }
                                    .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(MobilePillButtonStyle(selected: idx == epIdx))
                                .id(idx)
                            }
                        }
                        .padding(.vertical, 4)
                    }
                    .onAppear {
                        selectedSheetChunk = sr.episodes.count > 48
                            ? PlaySourceResult.chunkIndex(forEpisodeIndex: epIdx, total: sr.episodes.count, chunkSize: 50)
                            : 0
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
                            proxy.scrollTo(epIdx, anchor: .center)
                        }
                    }
                }
            }
        }
        .padding(.top, topPad + 6)
        .padding(.bottom, bottomPad)
        .padding(.leading, 14)
        .padding(.trailing, trailingPad)
    }

    private func sourcesDrawerView(topPad: CGFloat, bottomPad: CGFloat, trailingPad: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            drawerHeader(title: "切换播放线路") {
                showSourcesSheet = false
                scheduleAutoHide()
            }
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(spacing: 8) {
                        ForEach(Array(sources.enumerated()), id: \.offset) { idx, sr in
                            Button {
                                showSourcesSheet = false
                                switchSource(to: idx)
                                scheduleAutoHide()
                            } label: {
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(sr.displayName)
                                            .font(.system(size: 14, weight: .semibold))
                                            .foregroundStyle(idx == sourceIdx ? AppTheme.accent : .white)
                                        Text("\(sr.episodes.count) 集" + (sr.formattedLatency.isEmpty ? "" : " · \(sr.formattedLatency)"))
                                            .font(.system(size: 11))
                                            .foregroundStyle(.white.opacity(0.6))
                                    }
                                    Spacer()
                                    if idx == sourceIdx {
                                        Image(systemName: "checkmark.circle.fill")
                                            .foregroundStyle(AppTheme.accent)
                                    }
                                }
                                .padding(.horizontal, 12)
                                .padding(.vertical, 10)
                                .background(
                                    RoundedRectangle(cornerRadius: 10, style: .continuous)
                                        .fill(idx == sourceIdx ? AppTheme.accent.opacity(0.18) : Color.white.opacity(0.06))
                                )
                            }
                            .id(idx)
                        }
                    }
                }
                .onAppear { proxy.scrollTo(sourceIdx, anchor: .center) }
            }
        }
        .padding(.top, topPad + 6)
        .padding(.bottom, bottomPad)
        .padding(.leading, 14)
        .padding(.trailing, trailingPad)
    }

    private func tracksDrawerView(topPad: CGFloat, bottomPad: CGFloat, trailingPad: CGFloat) -> some View {
        let item = player.currentItem
        let legibleGroup = item?.asset.mediaSelectionGroup(forMediaCharacteristic: .legible)
        let audibleGroup = item?.asset.mediaSelectionGroup(forMediaCharacteristic: .audible)
        let curLegible = legibleGroup.flatMap { item?.currentMediaSelection.selectedMediaOption(in: $0) }
        let curAudible = audibleGroup.flatMap { item?.currentMediaSelection.selectedMediaOption(in: $0) }
        let stylePresets: [(String, String)] = [("standard", "标准白字"), ("yellow", "黄字黑边"), ("large", "大号高对比")]
        return VStack(alignment: .leading, spacing: 10) {
            drawerHeader(title: "字幕样式 / 音轨与 AI 翻译") {
                showTracksDrawer = false
                scheduleAutoHide()
            }
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("字幕样式预设")
                            .font(.caption.bold())
                            .foregroundStyle(AppTheme.accent)
                        HStack(spacing: 8) {
                            ForEach(stylePresets, id: \.0) { code, label in
                                Button(label) {
                                    store.setSubtitleStylePreset(code)
                                    if let it = player.currentItem {
                                        applySubtitleStylePreset(to: it, preset: code)
                                    }
                                    showBanner("字幕样式：\(label)")
                                }
                                .buttonStyle(MobilePillButtonStyle(selected: store.subtitleStylePreset == code))
                            }
                        }
                    }
                    .padding(12)
                    .background(RoundedRectangle(cornerRadius: 12).fill(Color.white.opacity(0.06)))

                    if let group = legibleGroup, !group.options.isEmpty {
                        VStack(alignment: .leading, spacing: 6) {
                            Text("内嵌字幕轨")
                                .font(.caption.bold())
                                .foregroundStyle(AppTheme.accent)
                            Button("关闭字幕") {
                                item?.select(nil, in: group)
                                showBanner("已关闭内嵌字幕")
                            }
                            .buttonStyle(MobilePillButtonStyle(selected: curLegible == nil))
                            ForEach(Array(group.options.enumerated()), id: \.offset) { _, opt in
                                Button(opt.displayName) {
                                    item?.select(opt, in: group)
                                    if let it = player.currentItem {
                                        applySubtitleStylePreset(to: it, preset: store.subtitleStylePreset)
                                    }
                                    showBanner("字幕：\(opt.displayName)")
                                }
                                .buttonStyle(MobilePillButtonStyle(selected: curLegible == opt))
                            }
                        }
                        .padding(12)
                        .background(RoundedRectangle(cornerRadius: 12).fill(Color.white.opacity(0.06)))
                    }

                    if let group = audibleGroup, !group.options.isEmpty {
                        VStack(alignment: .leading, spacing: 6) {
                            Text("音轨选择")
                                .font(.caption.bold())
                                .foregroundStyle(AppTheme.accent)
                            ForEach(Array(group.options.enumerated()), id: \.offset) { _, opt in
                                Button(opt.displayName) {
                                    item?.select(opt, in: group)
                                    showBanner("音轨：\(opt.displayName)")
                                }
                                .buttonStyle(MobilePillButtonStyle(selected: curAudible == opt))
                            }
                        }
                        .padding(12)
                        .background(RoundedRectangle(cornerRadius: 12).fill(Color.white.opacity(0.06)))
                    }

                    VStack(alignment: .leading, spacing: 8) {
                        Text("AI 字幕台词翻译（Workers AI）")
                            .font(.caption.bold())
                            .foregroundStyle(AppTheme.accent)
                        TextField("输入或粘贴外语台词", text: $aiTranslateText)
                            .textFieldStyle(.roundedBorder)
                            .font(.system(size: 13))
                        Button(aiTranslating ? "翻译中..." : "翻译为简体中文") {
                            let q = aiTranslateText.trimmingCharacters(in: .whitespacesAndNewlines)
                            guard !q.isEmpty else { return }
                            aiTranslating = true
                            Task {
                                let res = await ApiClient.shared.translateSubtitle(text: q, targetLang: "zh")
                                aiTranslating = false
                                aiTranslateResult = res ?? "翻译失败或当前节点未启用 Workers AI"
                            }
                        }
                        .buttonStyle(MobilePillButtonStyle(selected: true))
                        .disabled(aiTranslating)
                        if !aiTranslateResult.isEmpty {
                            Text(aiTranslateResult)
                                .font(.system(size: 13))
                                .foregroundStyle(.white)
                                .padding(8)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(RoundedRectangle(cornerRadius: 8).fill(Color.black.opacity(0.35)))
                        }
                    }
                    .padding(12)
                    .background(RoundedRectangle(cornerRadius: 12).fill(Color.white.opacity(0.06)))
                }
            }
        }
        .padding(.top, topPad + 6)
        .padding(.bottom, bottomPad)
        .padding(.leading, 14)
        .padding(.trailing, trailingPad)
    }

    private func skipSettingsDrawerView(topPad: CGFloat, bottomPad: CGFloat, trailingPad: CGFloat) -> some View {
        let curCfg = store.effectiveSkipConfig(for: mediaItem.progressKey)
        return VStack(alignment: .leading, spacing: 10) {
            drawerHeader(title: "片头 / 片尾设置") {
                showSkipSheet = false
                scheduleAutoHide()
            }
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    VStack(alignment: .leading, spacing: 8) {
                        Toggle("社区精准自动跳过", isOn: Binding(
                            get: { store.smartSkipEnabled },
                            set: { store.setSmartSkipEnabled($0) }
                        ))
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(.white)
                        .tint(AppTheme.accent)

                        if skipLoading {
                            HStack(spacing: 6) {
                                ProgressView().scaleEffect(0.75).tint(AppTheme.accent)
                                Text("正在查询本集精准时间...")
                                    .font(.caption)
                                    .foregroundStyle(.white.opacity(0.65))
                            }
                        } else if !skipSegments.isEmpty {
                            Text("来源：\(skipSourceLabel.isEmpty ? "社区数据库" : skipSourceLabel)")
                                .font(.caption)
                                .foregroundStyle(AppTheme.accent)
                            ForEach(skipSegments) { seg in
                                let rangeText = seg.endSec.map { "\(formatClock(seg.startSec))–\(formatClock($0))" } ?? "\(formatClock(seg.startSec))–片尾"
                                Text("\(seg.label)：\(rangeText)")
                                    .font(.system(size: 12))
                                    .foregroundStyle(.white)
                            }
                        } else {
                            Text("本集暂无社区精准时间（可使用下方手动设置）")
                                .font(.caption)
                                .foregroundStyle(.white.opacity(0.65))
                        }

                        Button("重新获取社区时间") {
                            loadSkipTimesForActiveEpisode()
                        }
                        .buttonStyle(MobilePillButtonStyle())
                    }
                    .padding(12)
                    .background(RoundedRectangle(cornerRadius: 12).fill(Color.white.opacity(0.06)))

                    VStack(alignment: .leading, spacing: 8) {
                        Text("手动默认：片头 \(curCfg.skipIntro)s · 片尾 \(curCfg.skipOutro)s")
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.7))

                        Button("快进 +85 秒") {
                            seekBy(85)
                            showBanner("已快进 85 秒")
                            showSkipSheet = false
                        }
                        .buttonStyle(MobilePillButtonStyle())

                        Button("设当前位置为跳片头（\(Int(currentPos))s）") {
                            store.setShowSkipOverride(for: mediaItem.progressKey, intro: max(0, Int(currentPos)))
                            syncProgress(force: true)
                            showBanner("已设为跳片头 \(Int(currentPos))s")
                            showSkipSheet = false
                        }
                        .buttonStyle(MobilePillButtonStyle())

                        Button("设剩余时长为跳片尾") {
                            guard currentDur > currentPos else { return }
                            let remain = max(0, min(600, Int(currentDur - currentPos)))
                            store.setShowSkipOverride(for: mediaItem.progressKey, outro: remain)
                            syncProgress(force: true)
                            showBanner("已设为跳片尾 \(remain)s")
                            showSkipSheet = false
                        }
                        .buttonStyle(MobilePillButtonStyle())

                        Button("恢复全局默认") {
                            store.clearShowSkipOverride(for: mediaItem.progressKey)
                            showBanner("已恢复全局默认跳片头/尾")
                            showSkipSheet = false
                        }
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(AppTheme.danger)
                        .padding(.top, 2)
                    }
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(RoundedRectangle(cornerRadius: 12).fill(Color.white.opacity(0.06)))
                }
            }
        }
        .padding(.top, topPad + 6)
        .padding(.bottom, bottomPad)
        .padding(.leading, 14)
        .padding(.trailing, trailingPad)
    }

    // MARK: - Gestures

    private func handleDragChanged(value: DragGesture.Value, size: CGSize) {
        if dragMode == .none {
            let dx = abs(value.translation.width)
            let dy = abs(value.translation.height)
            if value.startLocation.x < 34 && value.translation.width > 12 && dx > dy * 1.3 {
                dragMode = .exitSwipe
            } else if dx > dy {
                dragMode = .seek
                dragStartPos = currentPos
            } else if value.startLocation.x < size.width * 0.45 {
                dragMode = .brightness
                dragStartBrightness = currentBrightness()
            } else {
                dragMode = .volume
                dragStartVolume = AVAudioSession.sharedInstance().outputVolume
            }
        }
        switch dragMode {
        case .exitSwipe:
            gestureHudIcon = "chevron.left.circle.fill"
            gestureHudText = value.translation.width >= 85 ? "松手退出播放" : "右滑退出播放"
        case .seek:
            let ratio = Double(value.translation.width / max(1, size.width))
            let delta = ratio * min(180.0, max(60.0, currentDur * 0.25))
            let target = max(0, min(max(1, currentDur), dragStartPos + delta))
            gestureHudIcon = delta >= 0 ? "goforward" : "gobackward"
            gestureHudText = "\(formatClock(target)) / \(formatClock(currentDur))"
        case .brightness:
            let delta = -value.translation.height / max(1, size.height * 0.65)
            let next = max(0.05, min(1.0, dragStartBrightness + delta))
            setBrightness(next)
            gestureHudIcon = "sun.max.fill"
            gestureHudText = "亮度 \(Int(next * 100))%"
        case .volume:
            let delta = Float(-value.translation.height / max(1, size.height * 0.65))
            let next = max(0, min(1, dragStartVolume + delta))
            volumeMonitor.suppressNextChange()
            volumeController.setVolume(next)
            gestureHudIcon = "speaker.wave.2.fill"
            gestureHudText = "音量 \(Int(next * 100))%"
        case .none:
            break
        }
    }

    private func handleDragEnded(value: DragGesture.Value, size: CGSize) {
        if dragMode == .exitSwipe {
            dragMode = .none
            gestureHudText = nil
            if value.translation.width >= 85 {
                Haptics.light()
                closePlayer()
            }
            return
        }
        if dragMode == .seek {
            let ratio = Double(value.translation.width / max(1, size.width))
            let delta = ratio * min(180.0, max(60.0, currentDur * 0.25))
            let target = max(0, min(max(1, currentDur), dragStartPos + delta))
            player.seek(to: CMTime(seconds: target, preferredTimescale: 600))
            currentPos = target
        }
        dragMode = .none
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) {
            if dragMode == .none { gestureHudText = nil }
        }
    }

    // MARK: - Playback Logic

    private func formatRateLabel(_ rate: Float) -> String {
        rate == floor(rate) ? String(format: "%.0fx", rate) : String(format: "%.2gx", rate)
    }

    private func togglePlayPause() {
        if isPlaying {
            player.pause()
            isPlaying = false
            UIApplication.shared.isIdleTimerDisabled = false
        } else {
            player.play()
            if abs(playbackRate - 1.0) > 0.01 { player.rate = playbackRate }
            isPlaying = true
            UIApplication.shared.isIdleTimerDisabled = store.keepScreenAwake
        }
        updateNowPlayingInfo()
    }

    private func applyPlaybackRate(_ rate: Float) {
        playbackRate = rate
        if isPlaying { player.rate = rate }
        showBanner("倍速：\(formatRateLabel(rate))")
        scheduleAutoHide()
    }

    private func toggleDanmaku() {
        let next = !store.danmakuEnabled
        store.setDanmakuEnabled(next)
        if next {
            showBanner("弹幕已开启，加载中...")
            loadDanmakuForActiveEpisode()
        } else {
            danmakuComments = []
            showBanner("弹幕已关闭")
        }
        scheduleAutoHide()
    }

    private var activeSkipSegment: SkipSegment? {
        for seg in skipSegments {
            let end = seg.endSec ?? (currentDur > seg.startSec ? currentDur : seg.startSec + 180)
            if currentPos >= seg.startSec && currentPos < end - 0.5 {
                return seg
            }
        }
        return nil
    }

    private var vodDiagRows: [(String, String)] {
        let res = formatResolution(player.currentItem?.presentationSize ?? .zero)
        let buf = bufferedAheadSeconds(player.currentItem)
        let bitrateMbps: String = {
            if let ev = player.currentItem?.accessLog()?.events.last, ev.indicatedBitrate > 0 {
                return String(format: "%.2f Mbps", ev.indicatedBitrate / 1_000_000.0)
            }
            return "未知"
        }()
        let orientDesc: String = {
            let mode = isLandscape ? "硬件横屏" : (orientationState.softLandscapeActive ? "软件横屏" : "竖屏")
            let err = orientationState.lastGeometryError
            return err.isEmpty ? mode : "\(mode) (\(err))"
        }()
        let skipDesc: String = {
            if skipLoading { return "查询中..." }
            if skipSegments.isEmpty { return "无数据" }
            let src = skipSourceLabel.isEmpty ? "社区" : skipSourceLabel
            return "\(src): " + skipSegments.map { "\($0.label) \(Int($0.startSec))s" }.joined(separator: ", ")
        }()
        return [
            ("线路", activeSource?.displayName ?? "-"),
            ("方向", orientDesc),
            ("分辨率", res.isEmpty ? "未知" : res),
            ("码率", bitrateMbps),
            ("缓冲", String(format: "%.1fs", buf)),
            ("跳段", skipDesc),
            ("地址", activeEpisode?.url ?? "-")
        ]
    }

    private func pushVodDiag(_ msg: String) {
        let df = DateFormatter()
        df.dateFormat = "HH:mm:ss"
        diagLogs.insert(StreamDiagnosticEntry(timestamp: df.string(from: Date()), message: msg), at: 0)
        if diagLogs.count > 10 { diagLogs.removeLast(diagLogs.count - 10) }
    }

    private func performSkipSegment(_ seg: SkipSegment) {
        if let end = seg.endSec, end > currentPos {
            let cm = CMTime(seconds: end, preferredTimescale: 600)
            let tol = CMTime(seconds: 0.5, preferredTimescale: 600)
            player.seek(to: cm, toleranceBefore: tol, toleranceAfter: tol)
            currentPos = end
            sliderPos = end
            pushVodDiag("跳过\(seg.label) → \(Int(end))s")
            showBanner("已跳过\(seg.label)")
            Haptics.light()
        } else if seg.type == "credits", let sr = activeSource, epIdx + 1 < sr.episodes.count {
            stepEpisode(1)
        }
    }

    private func loadSkipTimesForActiveEpisode() {
        skipSegments = []
        skipSourceLabel = ""
        introAutoSkippedEp = -1
        let cleanTitle = mediaItem.title.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanOrig = mediaItem.originalTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        guard store.isLoggedIn, (mediaItem.tmdbId > 0 || !cleanTitle.isEmpty || !cleanOrig.isEmpty) else {
            skipLoading = false
            return
        }
        let isMovie = mediaItem.mediaType == "movie" || mediaItem.tmdbType == "movie"
        let season = isMovie
            ? 0
            : (PlaySearchKeywordHelper.extractSeasonNumber(from: activeSource?.title ?? "")
                ?? PlaySearchKeywordHelper.extractSeasonNumber(from: mediaItem.title)
                ?? 1)
        let epNum = isMovie ? 0 : activeEpNumber
        let targetEpIdx = epIdx
        let tmdbId = mediaItem.tmdbId
        let mType = isMovie ? "movie" : "tv"
        skipLoading = true
        Task {
            let result = await ApiClient.shared.fetchSkipTimes(
                tmdbId: tmdbId,
                title: cleanTitle,
                originalTitle: cleanOrig,
                mediaType: mType,
                season: season,
                episode: epNum
            )
            guard epIdx == targetEpIdx else { return }
            skipLoading = false
            skipSegments = result.segments
            if result.source == "aniskip" {
                skipSourceLabel = "AniSkip"
            } else if result.source == "theintrodb" {
                skipSourceLabel = "TheIntroDB"
            } else {
                skipSourceLabel = ""
            }
            if !result.segments.isEmpty {
                let srcName = skipSourceLabel.isEmpty ? "社区数据库" : skipSourceLabel
                pushVodDiag("\(srcName) 命中 \(result.segments.count) 段")
            }
        }
    }

    private func loadDanmakuForActiveEpisode() {
        guard store.danmakuEnabled, store.isLoggedIn, let ep = activeEpisode else {
            danmakuComments = []
            return
        }
        let title = mediaItem.title
        let num = activeEpNumber
        let label = ep.label
        Task {
            let list = await ApiClient.shared.fetchDanmaku(title: title, epNumber: num, epLabel: label)
            if activeEpisode?.label == label {
                danmakuComments = list
                if !list.isEmpty { showBanner("已加载 \(list.count) 条弹幕") }
            }
        }
    }

    private func playCurrent(resumeSec: Double, forceRawUrl: Bool = false) {
        itemStatusObs?.invalidate()
        itemStatusObs = nil
        startupWatchdogTask?.cancel()
        startupWatchdogTask = nil
        m3u8Loader.cancelAll()
        isBuffering = true
        nextEpCountdown = nil
        resolutionText = ""

        guard let sr = activeSource, let ep = activeEpisode else {
            showBanner("播放地址无效")
            isBuffering = false
            return
        }

        let isM3u8 = ep.url.lowercased().contains(".m3u8")
        let shouldClean = !forceRawUrl && store.enableAdFilter && isM3u8
        let targetUrlString = ep.url
        let wasCleaned = shouldClean

        guard let item = makeStreamItem(urlString: targetUrlString, m3u8Loader: m3u8Loader, useLocalAdClean: shouldClean) else {
            showBanner("播放地址无效")
            isBuffering = false
            return
        }

        setPlaybackAudioSession(active: true)
        applySubtitleStylePreset(to: item, preset: store.subtitleStylePreset)
        DiagnosticLogStore.shared.log("VOD", "起播 \(mediaItem.title) · \(sr.displayName) · \(ep.label)")
        UIApplication.shared.isIdleTimerDisabled = store.keepScreenAwake
        player.preventsDisplaySleepDuringVideoPlayback = store.keepScreenAwake
        outroTriggeredForEp = -1

        let skipCfg = store.effectiveSkipConfig(for: mediaItem.progressKey)
        let targetStart: Double
        if resumeSec > 5 {
            targetStart = resumeSec
            if !forceRawUrl {
                showBanner(String(format: "已续播至 %02d:%02d", Int(resumeSec) / 60, Int(resumeSec) % 60))
            }
        } else if skipCfg.skipIntro > 0 && mediaItem.mediaType != "movie" {
            // If community precise skip is enabled, start at 0 so TheIntroDB/AniSkip can skip accurately
            if store.smartSkipEnabled && store.isLoggedIn {
                targetStart = 0
            } else {
                targetStart = Double(skipCfg.skipIntro)
                showBanner("已自动跳过片头 \(skipCfg.skipIntro) 秒")
            }
        } else {
            targetStart = 0
        }
        bufferStallSince = nil
        if !forceRawUrl {
            softReloadedForStall = false
            pushVodDiag("起播 \(sr.displayName) · \(ep.label)")
        }

        pendingSeekSec = targetStart
        currentPos = targetStart
        let attemptedSourceKey = sr.uniqueKey
        let attemptedEpLabel = ep.label

        itemStatusObs = item.observe(\.status, options: [.new, .initial]) { observed, _ in
            switch observed.status {
            case .readyToPlay:
                DispatchQueue.main.async {
                    startupWatchdogTask?.cancel()
                    startupWatchdogTask = nil
                    isBuffering = false
                    if pendingSeekSec > 0 {
                        let actual = player.currentTime().seconds
                        if !actual.isFinite || abs(actual - pendingSeekSec) > 4.0 {
                            let cm = CMTime(seconds: pendingSeekSec, preferredTimescale: 600)
                            let tol = CMTime(seconds: 1.5, preferredTimescale: 600)
                            player.seek(to: cm, toleranceBefore: tol, toleranceAfter: tol)
                        }
                        pendingSeekSec = 0
                    }
                    if abs(playbackRate - 1.0) > 0.01 { player.rate = playbackRate }
                    let res = formatResolution(observed.presentationSize)
                    if !res.isEmpty { resolutionText = res }
                    updateNowPlayingInfo()
                }
            case .failed:
                DispatchQueue.main.async {
                    startupWatchdogTask?.cancel()
                    startupWatchdogTask = nil
                    if wasCleaned {
                        playCurrent(resumeSec: currentPos, forceRawUrl: true)
                        return
                    }
                    failedSourceKeys.insert(attemptedSourceKey)
                    if let fallbackIdx = sources.firstIndex(where: { !failedSourceKeys.contains($0.uniqueKey) && !$0.episodes.isEmpty }) {
                        showBanner("线路异常，自动切至 \(sources[fallbackIdx].displayName)...")
                        switchSource(to: fallbackIdx)
                    } else {
                        isBuffering = false
                        showBanner("当前线路加载失败，请切换线路")
                    }
                }
            default:
                break
            }
        }

        player.replaceCurrentItem(with: item)
        if targetStart > 0 {
            let cm = CMTime(seconds: targetStart, preferredTimescale: 600)
            let tol = CMTime(seconds: 1.5, preferredTimescale: 600)
            let rateToPlay = playbackRate
            player.seek(to: cm, toleranceBefore: tol, toleranceAfter: tol) { _ in
                DispatchQueue.main.async {
                    if isPlaying {
                        player.playImmediately(atRate: rateToPlay)
                    }
                }
            }
        } else {
            player.playImmediately(atRate: playbackRate)
        }
        isPlaying = true

        if wasCleaned {
            startupWatchdogTask = Task {
                try? await Task.sleep(nanoseconds: 5_000_000_000)
                guard !Task.isCancelled else { return }
                if isBuffering && activeSource?.uniqueKey == attemptedSourceKey && activeEpisode?.label == attemptedEpLabel {
                    showBanner("清洗超时，已回退直连播放...")
                    playCurrent(resumeSec: currentPos, forceRawUrl: true)
                }
            }
        }

        syncProgress(force: true)
        updateNowPlayingInfo()
        if !forceRawUrl {
            loadDanmakuForActiveEpisode()
            loadSkipTimesForActiveEpisode()
        }
    }

    private func stepEpisode(_ delta: Int) {
        guard let sr = activeSource else { return }
        let next = epIdx + delta
        guard sr.episodes.indices.contains(next) else { return }
        epIdx = next
        playCurrent(resumeSec: 0)
    }

    private func switchSource(to nextIdx: Int) {
        guard sources.indices.contains(nextIdx), nextIdx != sourceIdx else { return }
        let curLabel = activeEpisode?.label ?? ""
        let curPos = player.currentTime().seconds.isFinite ? player.currentTime().seconds : currentPos
        sourceIdx = nextIdx
        let nextEps = sources[nextIdx].episodes
        epIdx = PlaySourceResult.findMatchingEpisodeIndex(eps: nextEps, targetLabel: curLabel, fallbackIdx: epIdx)
        if nextEps.indices.contains(epIdx) {
            showBanner("已切至 \(sources[nextIdx].displayName) · \(nextEps[epIdx].label)")
        }
        playCurrent(resumeSec: max(0, curPos))
    }

    private func stepSeek(_ seconds: Double) {
        let now = Date()
        let base: Double
        if now.timeIntervalSince(lastSeekAt) < 0.8 {
            base = currentPos
        } else {
            let pSec = player.currentTime().seconds
            base = pSec.isFinite ? pSec : currentPos
        }
        lastSeekAt = now
        let maxTarget = currentDur > 0 ? max(0, currentDur - 0.5) : Double.greatestFiniteMagnitude
        let next = min(maxTarget, max(0, base + seconds))
        currentPos = next
        sliderPos = next
        let tol = CMTime(seconds: 0.5, preferredTimescale: 600)
        player.seek(to: CMTime(seconds: next, preferredTimescale: 600), toleranceBefore: tol, toleranceAfter: tol)
        gestureHudIcon = seconds >= 0 ? "goforward.10" : "gobackward.10"
        let absSec = Int(abs(seconds))
        gestureHudText = "\(seconds >= 0 ? "快进" : "后退") \(absSec) 秒 · \(formatClock(next))"
        Haptics.light()
        seekHudTask?.cancel()
        seekHudTask = Task {
            try? await Task.sleep(nanoseconds: 700_000_000)
            if !Task.isCancelled && dragMode == .none {
                gestureHudText = nil
            }
        }
        updateNowPlayingInfo()
        scheduleAutoHide()
    }

    private func seekBy(_ seconds: Double) {
        stepSeek(seconds)
    }

    private func triggerAutoScrobbleIfNeeded(epNum: Int) {
        guard !scrobbledEps.contains(epNum) else { return }
        scrobbledEps.insert(epNum)
        store.markEpisodeWatched(key: mediaItem.progressKey, epNumber: epNum)
        guard store.autoScrobble && store.isLoggedIn && mediaItem.isSaved && !mediaItem.id.isEmpty else { return }
        let nextWatched = mediaItem.total > 0 ? min(mediaItem.total, max(mediaItem.watched, epNum)) : max(mediaItem.watched, epNum)
        var patch: [String: Any] = ["watched": nextWatched]
        if mediaItem.status == "想看" { patch["status"] = "在追" }
        if mediaItem.total > 0 && nextWatched >= mediaItem.total { patch["status"] = "已看完" }
        let itemId = mediaItem.id
        Task { _ = try? await ApiClient.shared.updateSavedItem(id: itemId, patch: patch) }
    }

    private func attachObservers() {
        let interval = CMTime(seconds: 1, preferredTimescale: 600)
        timeObserver = player.addPeriodicTimeObserver(forInterval: interval, queue: .main) { time in
            if time.seconds.isFinite && !isDraggingSlider { currentPos = time.seconds }
            isBuffering = player.timeControlStatus == .waitingToPlayAtSpecifiedRate
            if player.timeControlStatus == .paused && player.rate == 0 && isPlaying && !isBuffering {
                isPlaying = false
            }
            if let curItem = player.currentItem {
                if resolutionText.isEmpty {
                    let res = formatResolution(curItem.presentationSize)
                    if !res.isEmpty { resolutionText = res }
                }
                let dur = curItem.duration.seconds
                if dur.isFinite, dur > 0 {
                    currentDur = dur
                    if currentPos / dur >= 0.85 {
                        triggerAutoScrobbleIfNeeded(epNum: activeEpNumber)
                    }
                    let skipCfg = store.effectiveSkipConfig(for: mediaItem.progressKey)
                    // Community precise auto-skip intro/recap (TheIntroDB / AniSkip, preferred over fixed seconds)
                    if (store.smartSkipEnabled || skipCfg.skipIntro > 0) && introAutoSkippedEp != epIdx && !isDraggingSlider,
                       let dbIntro = skipSegments.first(where: { ($0.type == "intro" || $0.type == "recap") && ($0.endSec ?? 0) > $0.startSec }),
                       let introEnd = dbIntro.endSec,
                       currentPos >= dbIntro.startSec && currentPos < introEnd - 1 {
                        introAutoSkippedEp = epIdx
                        player.seek(to: CMTime(seconds: introEnd, preferredTimescale: 600))
                        currentPos = introEnd
                        let srcName = skipSourceLabel.isEmpty ? "社区精准" : skipSourceLabel
                        pushVodDiag("\(srcName) 精准跳过\(dbIntro.label) → \(Int(introEnd))s")
                        showBanner("\(srcName) 已精准跳过\(dbIntro.label)")
                    }
                    let hasNext = (activeSource?.episodes.count ?? 0) > epIdx + 1
                    let remain = dur - currentPos
                    if hasNext && remain > 0 && remain <= 15 && skipCfg.skipOutro == 0 {
                        nextEpCountdown = max(1, Int(ceil(remain)))
                    } else {
                        nextEpCountdown = nil
                    }
                    let dbCredits = skipSegments.first(where: { $0.type == "credits" })
                    let hitDbCredits = dbCredits != nil && currentPos >= (dbCredits?.startSec ?? Double.greatestFiniteMagnitude)
                    let hitFixedOutro = dbCredits == nil && skipCfg.skipOutro > 0 && dur > Double(skipCfg.skipOutro + 30) && currentPos >= dur - Double(skipCfg.skipOutro)
                    if (store.smartSkipEnabled || skipCfg.skipOutro > 0) && mediaItem.mediaType != "movie",
                       outroTriggeredForEp != epIdx,
                       (hitDbCredits || hitFixedOutro) {
                        outroTriggeredForEp = epIdx
                        triggerAutoScrobbleIfNeeded(epNum: activeEpNumber)
                        if hasNext {
                            epIdx += 1
                            let srcName = skipSourceLabel.isEmpty ? "社区精准" : skipSourceLabel
                            showBanner(hitDbCredits ? "\(srcName) 已跳过片尾，切至下一集" : "已自动跳过片尾，切至下一集")
                            playCurrent(resumeSec: 0)
                            return
                        }
                    }
                }
            }
            // VOD stall watchdog (soft reload once after 15s stuck buffering)
            if isBuffering && isPlaying {
                if bufferStallSince == nil {
                    bufferStallSince = Date()
                } else if let since = bufferStallSince, Date().timeIntervalSince(since) >= 15, !softReloadedForStall {
                    softReloadedForStall = true
                    bufferStallSince = nil
                    pushVodDiag("缓冲卡顿超过15s，尝试重连...")
                    showBanner("缓冲卡顿，正在重连当前位置...")
                    playCurrent(resumeSec: currentPos, forceRawUrl: true)
                    return
                }
            } else {
                bufferStallSince = nil
            }
            updateNowPlayingInfo()
            if isPlaying && !isBuffering {
                pendingWatchSec += 1
                if pendingWatchSec >= 60 {
                    let delta = pendingWatchSec
                    pendingWatchSec = 0
                    store.recordWatchDuration(seconds: delta, mediaType: mediaItem.mediaType)
                }
            }
            syncProgress(force: false)
        }

        endObserver = NotificationCenter.default.addObserver(
            forName: .AVPlayerItemDidPlayToEndTime,
            object: nil,
            queue: .main
        ) { note in
            guard let ended = note.object as? AVPlayerItem, ended === player.currentItem else { return }
            triggerAutoScrobbleIfNeeded(epNum: activeEpNumber)
            if let sr = activeSource, epIdx + 1 < sr.episodes.count {
                epIdx += 1
                playCurrent(resumeSec: 0)
            } else {
                isPlaying = false
            }
        }

        interruptionObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification,
            object: AVAudioSession.sharedInstance(),
            queue: .main
        ) { note in
            guard let info = note.userInfo,
                  let typeVal = info[AVAudioSessionInterruptionTypeKey] as? UInt,
                  let type = AVAudioSession.InterruptionType(rawValue: typeVal) else { return }
            if type == .began {
                isPlaying = false
                if isTempFastForward { isTempFastForward = false }
            }
        }
    }

    private func detachObservers() {
        itemStatusObs?.invalidate()
        itemStatusObs = nil
        if let obs = timeObserver {
            player.removeTimeObserver(obs)
            timeObserver = nil
        }
        if let obs = endObserver {
            NotificationCenter.default.removeObserver(obs)
            endObserver = nil
        }
        if let obs = interruptionObserver {
            NotificationCenter.default.removeObserver(obs)
            interruptionObserver = nil
        }
    }

    private func setupRemoteCommands() {
        let center = MPRemoteCommandCenter.shared()
        center.playCommand.isEnabled = true
        center.playCommand.addTarget { _ in
            if !isPlaying { togglePlayPause() }
            return .success
        }
        center.pauseCommand.isEnabled = true
        center.pauseCommand.addTarget { _ in
            if isPlaying { togglePlayPause() }
            return .success
        }
        center.nextTrackCommand.isEnabled = true
        center.nextTrackCommand.addTarget { _ in
            stepEpisode(1)
            return .success
        }
        center.previousTrackCommand.isEnabled = true
        center.previousTrackCommand.addTarget { _ in
            stepEpisode(-1)
            return .success
        }
        center.skipBackwardCommand.isEnabled = true
        center.skipBackwardCommand.preferredIntervals = [10]
        center.skipBackwardCommand.addTarget { event in
            let interval = (event as? MPSkipIntervalCommandEvent)?.interval ?? 10
            stepSeek(-abs(interval))
            return .success
        }
        center.skipForwardCommand.isEnabled = true
        center.skipForwardCommand.preferredIntervals = [10]
        center.skipForwardCommand.addTarget { event in
            let interval = (event as? MPSkipIntervalCommandEvent)?.interval ?? 10
            stepSeek(abs(interval))
            return .success
        }
        center.changePlaybackPositionCommand.isEnabled = true
        center.changePlaybackPositionCommand.addTarget { event in
            if let posEvt = event as? MPChangePlaybackPositionCommandEvent {
                player.seek(to: CMTime(seconds: posEvt.positionTime, preferredTimescale: 600))
                currentPos = posEvt.positionTime
                return .success
            }
            return .commandFailed
        }
    }

    private func clearRemoteCommands() {
        let center = MPRemoteCommandCenter.shared()
        center.playCommand.removeTarget(nil)
        center.pauseCommand.removeTarget(nil)
        center.nextTrackCommand.removeTarget(nil)
        center.previousTrackCommand.removeTarget(nil)
        center.skipBackwardCommand.removeTarget(nil)
        center.skipForwardCommand.removeTarget(nil)
        center.changePlaybackPositionCommand.removeTarget(nil)
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
    }

    private func updateNowPlayingInfo() {
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: mediaItem.title,
            MPMediaItemPropertyArtist: "\(activeSource?.displayName ?? "") · \(activeEpisode?.label ?? "")",
            MPNowPlayingInfoPropertyElapsedPlaybackTime: currentPos,
            MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? playbackRate : 0.0
        ]
        if currentDur > 0 {
            info[MPMediaItemPropertyPlaybackDuration] = currentDur
        }
        if let img = ImageLoader.shared.cachedImage(rawUrl: mediaItem.cover) {
            info[MPMediaItemPropertyArtwork] = MPMediaItemArtwork(boundsSize: img.size) { _ in img }
        }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    private func syncProgress(force: Bool) {
        guard store.isLoggedIn, let sr = activeSource, let ep = activeEpisode else { return }
        if !force && Date().timeIntervalSince(lastSavedAt) < 10 { return }
        lastSavedAt = Date()
        let skipCfg = store.effectiveSkipConfig(for: mediaItem.progressKey)
        let watchedList = Array(store.watchedEpisodes(for: mediaItem.progressKey)).sorted()
        let p = PlayProgress(
            key: mediaItem.progressKey,
            title: mediaItem.title,
            mediaType: mediaItem.mediaType,
            cover: mediaItem.cover,
            source: sr.source,
            sourceName: sr.displayName,
            sourceTitle: sr.title,
            sourceId: mediaItem.sourceId,
            bgmId: mediaItem.bgmId,
            tmdbId: mediaItem.tmdbId,
            tmdbType: mediaItem.tmdbType,
            total: mediaItem.total > 0 ? mediaItem.total : sr.episodes.count,
            epIndex: epIdx,
            epLabel: ep.label,
            position: currentPos,
            duration: currentDur,
            watchedEps: watchedList,
            skipIntro: skipCfg.skipIntro,
            skipOutro: skipCfg.skipOutro
        )
        let lease = force ? BackgroundTaskLease(name: "YunzhongSyncProgress") : nil
        Task {
            defer { lease?.end() }
            await ApiClient.shared.savePlayProgress(p)
            if force {
                DispatchQueue.main.async {
                    NotificationCenter.default.post(name: .yunzhongPlaybackProgressUpdated, object: nil)
                }
            }
        }
    }

    private func finalizePlaybackIfNeeded() {
        guard !didFinalize else { return }
        didFinalize = true
        if pendingWatchSec >= 5 {
            store.recordWatchDuration(seconds: pendingWatchSec, mediaType: mediaItem.mediaType)
            pendingWatchSec = 0
        }
        hideControlsTask?.cancel()
        bannerTask?.cancel()
        startupWatchdogTask?.cancel()
        seekHudTask?.cancel()
        m3u8Loader.cancelAll()
        let pos = player.currentTime().seconds.isFinite ? player.currentTime().seconds : currentPos
        currentPos = pos
        syncProgress(force: true)
        NotificationCenter.default.post(name: .yunzhongPlaybackProgressUpdated, object: nil)
        player.pause()
        player.replaceCurrentItem(with: nil)
        onFinish(sourceIdx, epIdx, currentPos, currentDur)
    }

    private func closePlayer() {
        finalizePlaybackIfNeeded()
        if let onClose = onClose {
            onClose()
        } else {
            dismiss()
        }
    }

    private func scheduleAutoHide() {
        hideControlsTask?.cancel()
        hideControlsTask = Task {
            try? await Task.sleep(nanoseconds: 4_500_000_000)
            if !Task.isCancelled && isPlaying && !isDraggingSlider {
                withAnimation(.easeInOut(duration: 0.22)) {
                    showControls = false
                }
            }
        }
    }

    private func showBanner(_ text: String) {
        bannerTask?.cancel()
        statusBanner = text
        bannerTask = Task {
            try? await Task.sleep(nanoseconds: 2_600_000_000)
            if !Task.isCancelled && statusBanner == text { statusBanner = nil }
        }
    }
}

// MARK: - IPTV Live Player

struct IptvPlayerView: View {
    let channels: [IptvChannel]
    let initialIndex: Int
    var onClose: (() -> Void)? = nil

    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: AppStore

    @State private var player = AVPlayer()
    @StateObject private var pipHolder = PiPControllerHolder()
    @StateObject private var volumeMonitor = VolumeButtonMonitor()
    @ObservedObject private var orientationState = OrientationState.shared
    @State private var exitSwipeHint: String? = nil
    @State private var channelIdx: Int
    @State private var lineIdx: Int = 0
    @State private var videoGravity: AVLayerVideoGravity = .resizeAspect
    @State private var isLandscape: Bool = UIDevice.current.userInterfaceIdiom == .phone ? true : false
    @State private var isBuffering: Bool = true
    @State private var showControls: Bool = true
    @State private var hideControlsTask: Task<Void, Never>? = nil
    @State private var showChannelsSheet: Bool = false
    @State private var showCatchupSheet: Bool = false
    @State private var showDiagPanel: Bool = false
    @State private var showTracksDrawer: Bool = false
    @State private var aiTranslateText: String = ""
    @State private var aiTranslateResult: String = ""
    @State private var aiTranslating: Bool = false
    @State private var diagLogs: [StreamDiagnosticEntry] = []
    @State private var catchupUrl: String? = nil
    @State private var catchupLabel: String? = nil
    @State private var reconnectCount: Int = 0
    @State private var stallSince: Date? = nil
    @State private var watchdogTask: Task<Void, Never>? = nil
    @State private var statusBanner: String? = nil
    @State private var statusObs: NSKeyValueObservation? = nil
    @State private var timeControlObs: NSKeyValueObservation? = nil

    init(channels: [IptvChannel], initialIndex: Int, onClose: (() -> Void)? = nil) {
        self.channels = channels
        self.initialIndex = initialIndex
        self.onClose = onClose
        _channelIdx = State(initialValue: max(0, min(initialIndex, max(0, channels.count - 1))))
    }

    @State private var didSelectInitialHealthyLine: Bool = false

    private var activeChannel: IptvChannel? {
        guard channels.indices.contains(channelIdx) else { return nil }
        return channels[channelIdx]
    }

    var body: some View {
        GeometryReader { geo in
            let isHardwareLandscape = geo.size.width > geo.size.height
            let useSoftLandscape = !isHardwareLandscape && orientationState.softLandscapeActive
            let effectiveLandscape = isHardwareLandscape || useSoftLandscape
            let canvasSize = useSoftLandscape ? CGSize(width: geo.size.height, height: geo.size.width) : geo.size
            let winInsets = OrientationManager.activeKeyWindow(in: OrientationManager.activeWindowScene())?.safeAreaInsets ?? .zero
            let leadingSafePad: CGFloat = useSoftLandscape ? max(20, winInsets.top) : max(16, winInsets.left)
            let trailingSafePad: CGFloat = useSoftLandscape ? max(20, winInsets.bottom) : max(16, winInsets.right)
            let topSafePad: CGFloat = useSoftLandscape ? 12 : max(12, winInsets.top)
            let bottomSafePad: CGFloat = useSoftLandscape ? 16 : max(16, winInsets.bottom)

            ZStack {
                Color.black

                ZStack {
                    Color.black
                    PlayerLayerView(player: player, videoGravity: videoGravity, pipHolder: pipHolder)

                    Color.clear
                        .contentShape(Rectangle())
                        .onTapGesture {
                            withAnimation(.easeInOut(duration: 0.2)) { showControls.toggle() }
                            if showControls { scheduleAutoHide() }
                        }
                        .gesture(
                            DragGesture(minimumDistance: 16)
                                .onChanged { value in
                                    if value.startLocation.x < 34 && value.translation.width > 12 && abs(value.translation.width) > abs(value.translation.height) * 1.3 {
                                        exitSwipeHint = value.translation.width >= 85 ? "松手退出直播" : "右滑退出直播"
                                    }
                                }
                                .onEnded { value in
                                    let shouldExit = value.startLocation.x < 34 && value.translation.width >= 85
                                    exitSwipeHint = nil
                                    if shouldExit {
                                        Haptics.light()
                                        closeIptvPlayer()
                                    }
                                }
                        )
                        .onChange(of: isHardwareLandscape) { hwLand in
                            isLandscape = hwLand
                            if hwLand && orientationState.softLandscapeActive {
                                orientationState.softLandscapeActive = false
                            }
                        }

                if isBuffering {
                    VStack {
                        HStack {
                            Spacer()
                            HStack(spacing: 8) {
                                ProgressView()
                                    .scaleEffect(0.8)
                                    .tint(AppTheme.accent)
                                Text(reconnectCount > 0 ? "弱网重连 \(reconnectCount)/2 · 保留末帧" : "正在缓冲 · 保留画面")
                                    .font(.system(size: 12, weight: .semibold))
                                    .foregroundStyle(.white)
                            }
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
                            .background(.ultraThinMaterial, in: Capsule())
                            .overlay(Capsule().stroke(Color.white.opacity(0.18), lineWidth: 1))
                        }
                        Spacer()
                    }
                    .padding(.top, topSafePad + 54)
                    .padding(.trailing, trailingSafePad)
                    .allowsHitTesting(false)
                }

                if let banner = exitSwipeHint ?? statusBanner {
                    VStack {
                        Text(banner)
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 6)
                            .background(Capsule().fill(Color.black.opacity(0.78)))
                            .padding(.top, 56)
                        Spacer()
                    }
                    .allowsHitTesting(false)
                }

                if showDiagPanel {
                    VStack {
                        HStack {
                            streamDiagOverlayView(
                                title: "直播流诊断",
                                rows: iptvDiagRows,
                                logs: diagLogs,
                                onCopy: {
                                    UIPasteboard.general.string = iptvDiagRows.map { "\($0.0): \($0.1)" }.joined(separator: "\n") + (diagLogs.isEmpty ? "" : "\n---\n" + diagLogs.map { "[\($0.timestamp)] \($0.message)" }.joined(separator: "\n"))
                                    showBanner("已复制直播诊断日志")
                                },
                                onClose: { showDiagPanel = false }
                            )
                            Spacer()
                        }
                        Spacer()
                    }
                    .padding(.leading, leadingSafePad)
                    .padding(.top, topSafePad + 52)
                }

                if showControls {
                    VStack {
                        HStack(spacing: 12) {
                            Button {
                                closeIptvPlayer()
                            } label: {
                                Image(systemName: "chevron.left")
                                    .font(.system(size: 18, weight: .bold))
                                    .foregroundStyle(.white)
                                    .frame(width: 44, height: 44)
                                    .background(Circle().fill(Color.white.opacity(0.16)))
                                    .contentShape(Circle())
                            }

                            if let ch = activeChannel {
                                let epg = store.currentAndNextProgram(for: ch.name)
                                let srcTag = ch.sourceName(at: lineIdx)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(String(format: "%03d  %@", channelIdx + 1, ch.name) + (catchupLabel.map { " · 回看：\($0)" } ?? ""))
                                        .font(.system(size: 16, weight: .bold))
                                        .foregroundStyle(.white)
                                        .lineLimit(1)
                                    if let cur = epg.current, catchupUrl == nil {
                                        Text("正在播：\(cur.title)" + (epg.next.map { " · 稍后：\($0.title)" } ?? ""))
                                            .font(.system(size: 12))
                                            .foregroundStyle(AppTheme.accent)
                                            .lineLimit(1)
                                    } else {
                                        Text("\(ch.group)\(srcTag.isEmpty ? "" : " · \(srcTag)") · 线路 \(lineIdx + 1)/\(max(1, ch.urls.count))")
                                            .font(.system(size: 12))
                                            .foregroundStyle(.white.opacity(0.78))
                                    }
                                }
                            }

                            Spacer()
                            Button {
                                showDiagPanel.toggle()
                                Haptics.selection()
                                scheduleAutoHide()
                            } label: {
                                Image(systemName: showDiagPanel ? "info.circle.fill" : "info.circle")
                                    .foregroundStyle(showDiagPanel ? AppTheme.accent : .white)
                                    .frame(width: 34, height: 34)
                            }
                            if pipHolder.isSupported {
                                Button { pipHolder.toggle() } label: {
                                    Image(systemName: "pip.enter").foregroundStyle(.white).frame(width: 34, height: 34)
                                }
                            }
                            AirPlayButton().frame(width: 34, height: 34)
                        }
                        .padding(.leading, leadingSafePad)
                        .padding(.trailing, trailingSafePad)
                        .padding(.top, topSafePad)
                        .padding(.bottom, 12)
                        .background(LinearGradient(colors: [.black.opacity(0.8), .clear], startPoint: .top, endPoint: .bottom))

                        Spacer()

                        HStack(spacing: 14) {
                            Button("上一台") { stepChannel(-1); scheduleAutoHide() }.buttonStyle(MobilePillButtonStyle())
                            Button("下一台") { stepChannel(1); scheduleAutoHide() }.buttonStyle(MobilePillButtonStyle())
                            if (activeChannel?.urls.count ?? 0) > 1 {
                                Button("换线路") { switchLine(); scheduleAutoHide() }.buttonStyle(MobilePillButtonStyle())
                            }
                            if catchupUrl != nil {
                                Button("回到直播") {
                                    catchupUrl = nil
                                    catchupLabel = nil
                                    playCurrentChannel()
                                    scheduleAutoHide()
                                }
                                .buttonStyle(MobilePillButtonStyle(selected: true))
                            } else if activeChannel?.supportsCatchup == true {
                                Button("回看") { showCatchupSheet = true }.buttonStyle(MobilePillButtonStyle())
                            }
                            if let ch = activeChannel {
                                let isFav = store.iptvFavorites.contains(ch.favKey)
                                Button(isFav ? "已收藏" : "收藏") {
                                    let added = store.toggleIptvFavorite(ch)
                                    showBanner(added ? "已收藏 \(ch.name)" : "已取消收藏 \(ch.name)")
                                    scheduleAutoHide()
                                }
                                .buttonStyle(MobilePillButtonStyle(selected: isFav))
                            }
                            Spacer()
                            Button("频道") { showChannelsSheet = true }.buttonStyle(MobilePillButtonStyle())
                            Button {
                                if effectiveLandscape {
                                    OrientationManager.switchToPortrait()
                                    showBanner("切换至竖屏")
                                } else {
                                    OrientationManager.enterLandscape(allowSoftFallback: true)
                                    showBanner("切换至横屏")
                                }
                                Haptics.selection()
                                scheduleAutoHide()
                            } label: {
                                Image(systemName: effectiveLandscape ? "rectangle.portrait.rotate" : "rectangle.landscape.rotate")
                                    .foregroundStyle(.white)
                                    .frame(width: 38, height: 38)
                                    .contentShape(Rectangle())
                            }
                        }
                        .padding(.leading, leadingSafePad)
                        .padding(.trailing, trailingSafePad)
                        .padding(.top, 16)
                        .padding(.bottom, bottomSafePad)
                        .background(LinearGradient(colors: [.clear, .black.opacity(0.84)], startPoint: .top, endPoint: .bottom))
                    }
                }

                // Landscape physical-button Volume HUD (rotates with live player canvas)
                if let vol = volumeMonitor.hudVolume {
                    VStack {
                        LandscapeVolumeHudPill(volume: vol)
                            .padding(.top, topSafePad + 6)
                        Spacer()
                    }
                    .allowsHitTesting(false)
                    .transition(.opacity)
                }

                // In-canvas right-side landscape drawers for IPTV channels & 7-day catch-up
                if showChannelsSheet || showCatchupSheet {
                    ZStack(alignment: .trailing) {
                        Color.black.opacity(0.45)
                            .contentShape(Rectangle())
                            .onTapGesture {
                                withAnimation(.easeInOut(duration: 0.2)) {
                                    showChannelsSheet = false
                                    showCatchupSheet = false
                                }
                                scheduleAutoHide()
                            }

                        let drawerWidth = min(380, max(270, canvasSize.width * 0.46))
                        Group {
                            if showCatchupSheet {
                                iptvCatchupDrawerView(topPad: topSafePad, bottomPad: bottomSafePad, trailingPad: trailingSafePad)
                            } else {
                                iptvChannelsDrawerView(topPad: topSafePad, bottomPad: bottomSafePad, trailingPad: trailingSafePad)
                            }
                        }
                        .frame(width: drawerWidth, height: canvasSize.height)
                        .background(Color(red: 0.07, green: 0.09, blue: 0.13).opacity(0.95))
                        .overlay(alignment: .leading) {
                            Rectangle()
                                .fill(Color.white.opacity(0.14))
                                .frame(width: 1)
                        }
                        .transition(.move(edge: .trailing).combined(with: .opacity))
                    }
                    .frame(width: canvasSize.width, height: canvasSize.height)
                    .zIndex(50)
                }
                }
                .frame(width: canvasSize.width, height: canvasSize.height)
                .clipped()
                .rotationEffect(useSoftLandscape ? .degrees(90) : .zero)
                .position(x: geo.size.width / 2, y: geo.size.height / 2)
                .animation(.easeInOut(duration: 0.22), value: useSoftLandscape)
            }
            .frame(width: geo.size.width, height: geo.size.height)
            .onAppear {
                if !didSelectInitialHealthyLine, let ch = activeChannel {
                    didSelectInitialHealthyLine = true
                    lineIdx = store.lineHealth.bestLineIndex(channelKey: ch.favKey, urls: ch.urls, fallback: 0)
                }
                attachTimeControlObserver()
                volumeMonitor.start()
                playCurrentChannel()
                scheduleAutoHide()
            }
        }
        .ignoresSafeArea()
        .statusBarHidden(true)
        .persistentSystemOverlays(.hidden)
        .onDisappear {
            hideControlsTask?.cancel()
            watchdogTask?.cancel()
            watchdogTask = nil
            statusObs?.invalidate()
            timeControlObs?.invalidate()
            timeControlObs = nil
            volumeMonitor.stop()
            player.pause()
            player.replaceCurrentItem(with: nil)
            UIApplication.shared.isIdleTimerDisabled = false
            setPlaybackAudioSession(active: false)
            if onClose == nil {
                OrientationManager.lockPortraitIfPhone()
            }
        }
    }

    private func iptvCatchupDrawerView(topPad: CGFloat, bottomPad: CGFloat, trailingPad: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("7天回看 / 时移")
                    .font(.system(size: 16, weight: .bold))
                    .foregroundStyle(.white)
                Spacer()
                Button {
                    showCatchupSheet = false
                    scheduleAutoHide()
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.system(size: 20))
                        .foregroundStyle(.white.opacity(0.75))
                }
            }
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    if let ch = activeChannel, let cuCfg = ch.catchup(at: lineIdx), ch.urls.indices.contains(lineIdx) {
                        let base = ch.urls[lineIdx]
                        VStack(alignment: .leading, spacing: 8) {
                            Text("快捷时移")
                                .font(.caption)
                                .foregroundStyle(.white.opacity(0.65))
                            ForEach([("回看 30 分钟前", 1800.0), ("回看 1 小时前", 3600.0), ("回看 2 小时前", 7200.0), ("昨天此时", 86400.0)], id: \.0) { item in
                                Button(item.0) {
                                    let now = Date().timeIntervalSince1970
                                    if let u = IptvCatchupHelper.buildUrl(baseUrl: base, config: cuCfg, startSec: now - item.1, endSec: now, nowSec: now) {
                                        showCatchupSheet = false
                                        catchupUrl = u
                                        catchupLabel = item.0
                                        playCurrentChannel()
                                    }
                                }
                                .buttonStyle(MobilePillButtonStyle())
                            }
                            if catchupUrl != nil {
                                Button("回到实时直播") {
                                    showCatchupSheet = false
                                    catchupUrl = nil
                                    catchupLabel = nil
                                    playCurrentChannel()
                                }
                                .buttonStyle(MobilePillButtonStyle(selected: true))
                            }
                        }
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(RoundedRectangle(cornerRadius: 12).fill(Color.white.opacity(0.06)))

                        let past = store.pastPrograms(for: ch.name, days: cuCfg.days)
                        VStack(alignment: .leading, spacing: 8) {
                            Text("历史节目单（近 \(cuCfg.days) 天）")
                                .font(.caption)
                                .foregroundStyle(.white.opacity(0.65))
                            if past.isEmpty {
                                Text("暂无历史 EPG 节目单，可直接使用上方快捷时移。")
                                    .font(.caption)
                                    .foregroundStyle(.white.opacity(0.55))
                            } else {
                                ForEach(past.prefix(60)) { prog in
                                    Button {
                                        if let u = IptvCatchupHelper.buildUrl(baseUrl: base, config: cuCfg, startSec: prog.start, endSec: prog.end) {
                                            showCatchupSheet = false
                                            catchupUrl = u
                                            catchupLabel = prog.title
                                            playCurrentChannel()
                                        }
                                    } label: {
                                        HStack {
                                            VStack(alignment: .leading, spacing: 2) {
                                                Text(prog.title)
                                                    .font(.system(size: 13, weight: .semibold))
                                                    .foregroundStyle(.white)
                                                    .lineLimit(1)
                                                Text(formatCatchupRange(start: prog.start, end: prog.end))
                                                    .font(.caption2)
                                                    .foregroundStyle(.white.opacity(0.6))
                                            }
                                            Spacer()
                                            Image(systemName: "clock.arrow.circlepath")
                                                .foregroundStyle(AppTheme.accent)
                                        }
                                        .padding(.horizontal, 10)
                                        .padding(.vertical, 8)
                                        .background(RoundedRectangle(cornerRadius: 8).fill(Color.white.opacity(0.06)))
                                    }
                                }
                            }
                        }
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(RoundedRectangle(cornerRadius: 12).fill(Color.white.opacity(0.06)))
                    } else {
                        Text("当前频道未提供 M3U catchup 回看模板。")
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.65))
                    }
                }
            }
        }
        .padding(.top, topPad + 6)
        .padding(.bottom, bottomPad)
        .padding(.leading, 14)
        .padding(.trailing, trailingPad)
    }

    private func iptvChannelsDrawerView(topPad: CGFloat, bottomPad: CGFloat, trailingPad: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("切换频道")
                    .font(.system(size: 16, weight: .bold))
                    .foregroundStyle(.white)
                Spacer()
                Button {
                    showChannelsSheet = false
                    scheduleAutoHide()
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.system(size: 20))
                        .foregroundStyle(.white.opacity(0.75))
                }
            }
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(spacing: 6) {
                        ForEach(Array(channels.enumerated()), id: \.offset) { idx, ch in
                            Button {
                                showChannelsSheet = false
                                channelIdx = idx
                                lineIdx = 0
                                catchupUrl = nil
                                catchupLabel = nil
                                playCurrentChannel()
                                scheduleAutoHide()
                            } label: {
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(ch.name)
                                            .font(.system(size: 14, weight: .semibold))
                                            .foregroundStyle(idx == channelIdx ? AppTheme.accent : .white)
                                        Text(ch.group)
                                            .font(.system(size: 11))
                                            .foregroundStyle(.white.opacity(0.6))
                                    }
                                    Spacer()
                                    if idx == channelIdx {
                                        Image(systemName: "play.fill").foregroundStyle(AppTheme.accent)
                                    }
                                }
                                .padding(.horizontal, 12)
                                .padding(.vertical, 9)
                                .background(
                                    RoundedRectangle(cornerRadius: 10, style: .continuous)
                                        .fill(idx == channelIdx ? AppTheme.accent.opacity(0.18) : Color.white.opacity(0.06))
                                )
                            }
                            .id(idx)
                        }
                    }
                }
                .onAppear { proxy.scrollTo(channelIdx, anchor: .center) }
            }
        }
        .padding(.top, topPad + 6)
        .padding(.bottom, bottomPad)
        .padding(.leading, 14)
        .padding(.trailing, trailingPad)
    }

    private var iptvDiagRows: [(String, String)] {
        let ch = activeChannel
        let hdrs = ch?.headers(at: lineIdx) ?? [:]
        let res = formatResolution(player.currentItem?.presentationSize ?? .zero)
        let buf = bufferedAheadSeconds(player.currentItem)
        let bitrateMbps: String = {
            if let ev = player.currentItem?.accessLog()?.events.last, ev.indicatedBitrate > 0 {
                return String(format: "%.2f Mbps", ev.indicatedBitrate / 1_000_000.0)
            }
            return "未知"
        }()
        let orientDesc: String = {
            let mode = isLandscape ? "硬件横屏" : (orientationState.softLandscapeActive ? "软件横屏" : "竖屏")
            let err = orientationState.lastGeometryError
            return err.isEmpty ? mode : "\(mode) (\(err))"
        }()
        return [
            ("频道", ch?.name ?? "-"),
            ("方向", orientDesc),
            ("来源", ch?.sourceName(at: lineIdx) ?? "-"),
            ("模式", catchupLabel.map { "回看: \($0)" } ?? "实时直播"),
            ("分辨率", res.isEmpty ? "未知" : res),
            ("码率", bitrateMbps),
            ("缓冲", String(format: "%.1fs", buf)),
            ("重连", "\(reconnectCount)/2"),
            ("UA", hdrs["User-Agent"] ?? "系统默认"),
            ("Ref", hdrs["Referer"] ?? "无"),
            ("地址", catchupUrl ?? (ch?.urls.indices.contains(lineIdx) == true ? ch!.urls[lineIdx] : "-"))
        ]
    }

    private func pushIptvDiag(_ msg: String) {
        let df = DateFormatter()
        df.dateFormat = "HH:mm:ss"
        diagLogs.insert(StreamDiagnosticEntry(timestamp: df.string(from: Date()), message: msg), at: 0)
        if diagLogs.count > 10 { diagLogs.removeLast(diagLogs.count - 10) }
    }

    private func formatCatchupRange(start: Double, end: Double) -> String {
        let df = DateFormatter()
        df.dateFormat = "MM-dd HH:mm"
        let tf = DateFormatter()
        tf.dateFormat = "HH:mm"
        return "\(df.string(from: Date(timeIntervalSince1970: start)))-\(tf.string(from: Date(timeIntervalSince1970: end)))"
    }

    private func handleIptvReconnectOrFailover(reason: String) {
        guard catchupUrl == nil else {
            isBuffering = false
            showBanner("回看加载失败：\(reason)")
            return
        }
        if reconnectCount < 2 {
            reconnectCount += 1
            let delayNs: UInt64 = reconnectCount == 1 ? 1_500_000_000 : 3_000_000_000
            pushIptvDiag("\(reason)，重连 (\(reconnectCount)/2)")
            showBanner("直播异常，自动重连 (\(reconnectCount)/2)...")
            let targetIdx = channelIdx
            let targetLine = lineIdx
            Task {
                try? await Task.sleep(nanoseconds: delayNs)
                if channelIdx == targetIdx && lineIdx == targetLine && catchupUrl == nil {
                    playCurrentChannel(isRetry: true)
                }
            }
        } else if let cur = activeChannel, lineIdx + 1 < cur.urls.count {
            reconnectCount = 0
            lineIdx += 1
            pushIptvDiag("重连失败，切至线路 \(lineIdx + 1)")
            showBanner("线路异常，自动切至线路 \(lineIdx + 1)")
            playCurrentChannel()
        } else {
            isBuffering = false
            pushIptvDiag("全部线路失败：\(reason)")
            showBanner("直播信号加载失败")
        }
    }

    private func startIptvWatchdog() {
        watchdogTask?.cancel()
        watchdogTask = Task {
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 2_000_000_000)
                if Task.isCancelled { break }
                await MainActor.run {
                    if isBuffering {
                        if stallSince == nil {
                            stallSince = Date()
                        } else if let since = stallSince, Date().timeIntervalSince(since) >= 10 {
                            stallSince = nil
                            handleIptvReconnectOrFailover(reason: "缓冲超时")
                        }
                    } else {
                        stallSince = nil
                    }
                }
            }
        }
    }

    private func playCurrentChannel(isRetry: Bool = false) {
        statusObs?.invalidate()
        isBuffering = true
        stallSince = nil
        if !isRetry { reconnectCount = 0 }
        guard let ch = activeChannel, ch.urls.indices.contains(lineIdx) else {
            isBuffering = false
            return
        }
        let targetUrl = catchupUrl ?? ch.urls[lineIdx]
        if catchupUrl == nil {
            store.recordRecentIptvChannel(ch)
        }
        pushIptvDiag("\(catchupUrl == nil ? "播放" : "回看") \(ch.name) 线\(lineIdx + 1)")
        guard let item = makeStreamItem(urlString: targetUrl, customHeaders: ch.headers(at: lineIdx), isLiveStream: true) else {
            isBuffering = false
            store.lineHealth.recordFailure(url: targetUrl)
            DiagnosticLogStore.shared.log("IPTV", "无效流地址：\(ch.name)")
            showBanner("直播流地址无效")
            return
        }
        setPlaybackAudioSession(active: true)
        applySubtitleStylePreset(to: item, preset: store.subtitleStylePreset)
        DiagnosticLogStore.shared.log("IPTV", "\(catchupUrl == nil ? "播放" : "回看") \(ch.name) 线\(lineIdx + 1)")
        UIApplication.shared.isIdleTimerDisabled = store.keepScreenAwake
        item.preferredForwardBufferDuration = 1.5
        let playedUrl = targetUrl
        let playedKey = ch.favKey
        let playedLine = lineIdx
        statusObs = item.observe(\.status, options: [.new]) { observed, _ in
            if observed.status == .readyToPlay {
                DispatchQueue.main.async {
                    isBuffering = false
                    stallSince = nil
                    reconnectCount = 0
                    store.lineHealth.recordSuccess(channelKey: playedKey, lineIndex: playedLine, url: playedUrl)
                }
            } else if observed.status == .failed {
                DispatchQueue.main.async {
                    store.lineHealth.recordFailure(url: playedUrl)
                    DiagnosticLogStore.shared.log("IPTV", "流失败：\(ch.name) 线\(playedLine + 1)")
                    handleIptvReconnectOrFailover(reason: "流加载失败")
                }
            }
        }
        player.replaceCurrentItem(with: item)
        player.playImmediately(atRate: 1.0)
        startIptvWatchdog()
    }

    private func attachTimeControlObserver() {
        timeControlObs?.invalidate()
        timeControlObs = player.observe(\.timeControlStatus, options: [.new]) { p, _ in
            DispatchQueue.main.async {
                isBuffering = p.timeControlStatus == .waitingToPlayAtSpecifiedRate
            }
        }
    }

    private func scheduleAutoHide() {
        hideControlsTask?.cancel()
        hideControlsTask = Task {
            try? await Task.sleep(nanoseconds: 5_000_000_000)
            if !Task.isCancelled {
                withAnimation(.easeInOut(duration: 0.22)) {
                    showControls = false
                }
            }
        }
    }

    private func stepChannel(_ delta: Int) {
        guard !channels.isEmpty else { return }
        channelIdx = (channelIdx + delta + channels.count) % channels.count
        if let ch = activeChannel {
            lineIdx = store.lineHealth.bestLineIndex(channelKey: ch.favKey, urls: ch.urls, fallback: 0)
        } else {
            lineIdx = 0
        }
        catchupUrl = nil
        catchupLabel = nil
        playCurrentChannel()
    }

    private func switchLine() {
        guard let ch = activeChannel, ch.urls.count > 1 else { return }
        lineIdx = (lineIdx + 1) % ch.urls.count
        catchupUrl = nil
        catchupLabel = nil
        let src = ch.sourceName(at: lineIdx)
        showBanner("切换至线路 \(lineIdx + 1)/\(ch.urls.count)\(src.isEmpty ? "" : " · \(src)")")
        playCurrentChannel()
    }

    private func closeIptvPlayer() {
        hideControlsTask?.cancel()
        watchdogTask?.cancel()
        watchdogTask = nil
        statusObs?.invalidate()
        timeControlObs?.invalidate()
        timeControlObs = nil
        player.pause()
        player.replaceCurrentItem(with: nil)
        UIApplication.shared.isIdleTimerDisabled = false
        setPlaybackAudioSession(active: false)
        if let onClose = onClose {
            onClose()
        } else {
            dismiss()
        }
    }

    private func showBanner(_ text: String) {
        statusBanner = text
        Task {
            try? await Task.sleep(nanoseconds: 2_400_000_000)
            if statusBanner == text { statusBanner = nil }
        }
    }
}

private func applySubtitleStylePreset(to item: AVPlayerItem, preset: String) {
    let fg: [Double]
    let bg: [Double]
    let size: Double
    switch preset {
    case "yellow":
        fg = [1.0, 1.0, 0.88, 0.25]
        bg = [0.68, 0.0, 0.0, 0.0]
        size = 115
    case "large":
        fg = [1.0, 1.0, 1.0, 1.0]
        bg = [0.82, 0.0, 0.0, 0.0]
        size = 140
    default:
        fg = [1.0, 1.0, 1.0, 1.0]
        bg = [0.55, 0.0, 0.0, 0.0]
        size = 100
    }
    let attrs: [String: Any] = [
        kCMTextMarkupAttribute_ForegroundColorARGB as String: fg,
        kCMTextMarkupAttribute_BackgroundColorARGB as String: bg,
        kCMTextMarkupAttribute_RelativeFontSize as String: size,
        kCMTextMarkupAttribute_CharacterEdgeStyle as String: kCMTextMarkupCharacterEdgeStyle_DropShadow as String
    ]
    if let rule = AVTextStyleRule(textMarkupAttributes: attrs) {
        item.textStyleRules = [rule]
    }
}
