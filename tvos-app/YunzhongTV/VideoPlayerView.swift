import SwiftUI
import AVKit
import AVFoundation
import CoreMedia
import UIKit

struct NativeAVPlayerView<InfoContent: View>: UIViewControllerRepresentable {
    let player: AVPlayer
    let videoGravity: AVLayerVideoGravity
    let updateSignature: String
    let makeMenuItems: () -> [UIMenuElement]
    let infoTabTitle: String
    let infoContent: InfoContent

    final class Coordinator {
        var lastSignature: String = ""
        var infoHostingController: UIHostingController<InfoContent>?
    }

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIViewController(context: Context) -> AVPlayerViewController {
        let vc = AVPlayerViewController()
        vc.player = player
        vc.showsPlaybackControls = true
        vc.videoGravity = videoGravity
        vc.allowsPictureInPicturePlayback = false
        vc.transportBarCustomMenuItems = makeMenuItems()

        let hosting = UIHostingController(rootView: infoContent)
        hosting.title = infoTabTitle
        hosting.view.backgroundColor = .clear
        hosting.preferredContentSize = CGSize(width: 1920, height: 170)
        context.coordinator.infoHostingController = hosting
        context.coordinator.lastSignature = updateSignature
        vc.customInfoViewControllers = [hosting]
        return vc
    }

    func updateUIViewController(_ uiViewController: AVPlayerViewController, context: Context) {
        if uiViewController.player !== player {
            uiViewController.player = player
        }
        if uiViewController.videoGravity != videoGravity {
            uiViewController.videoGravity = videoGravity
        }
        guard context.coordinator.lastSignature != updateSignature else { return }
        context.coordinator.lastSignature = updateSignature
        uiViewController.transportBarCustomMenuItems = makeMenuItems()
        if let hosting = context.coordinator.infoHostingController {
            hosting.rootView = infoContent
            hosting.title = infoTabTitle
        }
    }
}

private func configureTvAudioSession() {
    let session = AVAudioSession.sharedInstance()
    try? session.setCategory(.playback, mode: .moviePlayback)
    try? session.setActive(true)
}

private func makeMetadataItem(identifier: AVMetadataIdentifier, value: String) -> AVMetadataItem {
    let item = AVMutableMetadataItem()
    item.identifier = identifier
    item.value = value as NSString
    item.extendedLanguageTag = "und"
    return (item.copy() as? AVMetadataItem) ?? item
}

// MARK: - On-Device M3U8 Resource Loader (Zero Worker Hop)

final class LocalM3u8ResourceLoader: NSObject, AVAssetResourceLoaderDelegate, ObservableObject {
    let queue = DispatchQueue(label: "com.weyhall.yunzhong.tvos.m3u8loader")
    private let session: URLSession
    private let lock = NSLock()
    private var inFlight: [ObjectIdentifier: URLSessionDataTask] = [:]

    private static let userAgent = "Mozilla/5.0 (AppleTV; CPU tvOS 27_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) YunzhongTV-tvOS/2.1"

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

private func makeStreamPlayerItem(
    urlString: String,
    title: String = "",
    subtitle: String = "",
    summary: String = "",
    customHeaders: [String: String] = [:],
    isLiveStream: Bool = false,
    m3u8Loader: LocalM3u8ResourceLoader? = nil,
    useLocalAdClean: Bool = false
) -> AVPlayerItem? {
    guard let url = URL(string: urlString.trimmingCharacters(in: .whitespacesAndNewlines)) else { return nil }
    var headers = customHeaders
    if !isLiveStream && headers["User-Agent"] == nil {
        headers["User-Agent"] = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"
    }
    let assetOptions: [String: Any]? = headers.isEmpty ? nil : ["AVURLAssetHTTPHeaderFieldsKey": headers]
    let asset: AVURLAsset
    if useLocalAdClean, let loader = m3u8Loader, let customUrl = LocalM3u8Cleaner.customURL(for: url) {
        asset = AVURLAsset(url: customUrl, options: assetOptions)
        asset.resourceLoader.setDelegate(loader, queue: loader.queue)
    } else {
        asset = AVURLAsset(url: url, options: assetOptions)
    }
    let item = AVPlayerItem(asset: asset)
    item.preferredForwardBufferDuration = 2.0
    item.canUseNetworkResourcesForLiveStreamingWhilePaused = true
    var metadata: [AVMetadataItem] = []
    if !title.isEmpty {
        metadata.append(makeMetadataItem(identifier: .commonIdentifierTitle, value: title))
    }
    if !subtitle.isEmpty {
        metadata.append(makeMetadataItem(identifier: .iTunesMetadataTrackSubTitle, value: subtitle))
    }
    if !summary.isEmpty {
        metadata.append(makeMetadataItem(identifier: .commonIdentifierDescription, value: summary))
    }
    if !metadata.isEmpty {
        item.externalMetadata = metadata
    }
    return item
}

private func tvBufferedAheadSeconds(_ item: AVPlayerItem?) -> Double {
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
private func tvStreamDiagOverlayView(
    title: String,
    rows: [(String, String)],
    logs: [StreamDiagnosticEntry]
) -> some View {
    VStack(alignment: .leading, spacing: 8) {
        Text(title)
            .font(.system(size: 19, weight: .bold))
            .foregroundStyle(AppTheme.accent)
        ForEach(Array(rows.enumerated()), id: \.offset) { _, pair in
            HStack(alignment: .top, spacing: 10) {
                Text(pair.0)
                    .font(.system(size: 16, design: .monospaced))
                    .foregroundStyle(.white.opacity(0.65))
                    .frame(width: 82, alignment: .leading)
                Text(pair.1)
                    .font(.system(size: 16, design: .monospaced))
                    .foregroundStyle(.white)
                    .lineLimit(2)
            }
        }
        if !logs.isEmpty {
            Divider().background(Color.white.opacity(0.25))
            ForEach(logs.prefix(4)) { entry in
                Text("[\(entry.timestamp)] \(entry.message)")
                    .font(.system(size: 14, design: .monospaced))
                    .foregroundStyle(.white.opacity(0.85))
                    .lineLimit(1)
            }
        }
    }
    .padding(18)
    .frame(maxWidth: 620, alignment: .leading)
    .background(RoundedRectangle(cornerRadius: 16).fill(Color.black.opacity(0.84)))
    .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.white.opacity(0.22), lineWidth: 1))
}

private func formatResolutionLabel(_ size: CGSize) -> String {
    let h = Int(max(0, size.height))
    let w = Int(max(0, size.width))
    if h >= 2000 || w >= 3800 { return "4K" }
    if h >= 1400 || w >= 2500 { return "2K" }
    if h >= 1000 || w >= 1900 { return "1080P" }
    if h >= 700 || w >= 1200 { return "720P" }
    if h > 0 { return "\(h)P" }
    return ""
}

// MARK: - VOD Player View

struct VodPlayerView: View {
    let mediaItem: MediaItem
    let sources: [PlaySourceResult]
    let initialSourceIndex: Int
    let initialEpisodeIndex: Int
    let initialPosition: Double
    let onFinish: (Int, Int, Double, Double) -> Void

    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: AppStore

    @State private var player = AVPlayer()
    @StateObject private var m3u8Loader = LocalM3u8ResourceLoader()
    @State private var sourceIdx: Int
    @State private var epIdx: Int
    @State private var currentPos: Double = 0
    @State private var currentDur: Double = 0
    @State private var playbackRate: Float = 1.0
    @State private var videoGravity: AVLayerVideoGravity = .resizeAspect
    @State private var resolutionText: String = ""
    @State private var nextEpCountdown: Int? = nil
    @State private var showSourcesSheet = false
    @State private var showEpisodesSheet = false
    @State private var statusBanner: String? = nil
    @State private var danmakuComments: [DanmakuComment] = []
    @State private var skipSegments: [SkipSegment] = []
    @State private var introAutoSkippedEp = -1
    @State private var showDiagPanel = false
    @State private var diagLogs: [StreamDiagnosticEntry] = []
    @State private var bufferStallSince: Date? = nil
    @State private var softReloadedForStall = false
    @State private var timeObserver: Any? = nil
    @State private var endObserver: NSObjectProtocol? = nil
    @State private var lastSavedAt: Date = .distantPast
    @State private var pendingWatchSec: Int = 0
    @State private var skipSourceLabel: String = ""
    @State private var outroTriggeredForEp = -1
    @State private var didFinalize = false
    @State private var itemStatusObs: NSKeyValueObservation? = nil
    @State private var pendingSeekSec: Double = 0
    @State private var failedSourceKeys: Set<String> = []
    @State private var usedCleanUrlForCurrent = false
    @State private var scrobbledEps: Set<Int> = []

    private let speedOptions: [Float] = [0.75, 1.0, 1.25, 1.5, 2.0]

    init(
        mediaItem: MediaItem,
        sources: [PlaySourceResult],
        initialSourceIndex: Int,
        initialEpisodeIndex: Int,
        initialPosition: Double,
        onFinish: @escaping (Int, Int, Double, Double) -> Void
    ) {
        self.mediaItem = mediaItem
        self.sources = sources
        self.initialSourceIndex = initialSourceIndex
        self.initialEpisodeIndex = initialEpisodeIndex
        self.initialPosition = initialPosition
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

    private var activeSkipSegment: SkipSegment? {
        for seg in skipSegments {
            let end = seg.endSec ?? (currentDur > seg.startSec ? currentDur : seg.startSec + 180)
            if currentPos >= seg.startSec && currentPos < end - 0.5 {
                return seg
            }
        }
        return nil
    }

    private var playerSignature: String {
        "\(sourceIdx)|\(epIdx)|\(activeSource?.episodes.count ?? 0)|\(playbackRate)|\(videoGravity.rawValue)|\(store.danmakuEnabled ? 1 : 0)|\(resolutionText)|\(store.hasSkipOverride(for: mediaItem.progressKey) ? 1 : 0)|\(showDiagPanel ? 1 : 0)|\(activeSkipSegment?.id ?? "")"
    }

    private func formatRateLabel(_ rate: Float) -> String {
        return rate == floor(rate) ? String(format: "%.0fx", rate) : String(format: "%.2gx", rate)
    }

    private func buildVodMenuItems() -> [UIMenuElement] {
        let hasPrev = epIdx > 0
        let hasNext = (activeSource?.episodes.count ?? 0) > epIdx + 1

        let prevAction = UIAction(
            title: "上一集",
            image: UIImage(systemName: "backward.end.fill"),
            attributes: hasPrev ? [] : [.disabled]
        ) { _ in stepEpisode(-1) }

        let nextAction = UIAction(
            title: "下一集",
            image: UIImage(systemName: "forward.end.fill"),
            attributes: hasNext ? [] : [.disabled]
        ) { _ in stepEpisode(1) }

        let episodesAction = UIAction(
            title: "选集",
            image: UIImage(systemName: "list.number")
        ) { _ in showEpisodesSheet = true }

        let sourcesAction = UIAction(
            title: "切换线路",
            image: UIImage(systemName: "arrow.triangle.2.circlepath")
        ) { _ in showSourcesSheet = true }

        let speedActions = speedOptions.map { r in
            UIAction(
                title: formatRateLabel(r),
                state: abs(playbackRate - r) < 0.01 ? .on : .off
            ) { _ in applyPlaybackRate(r) }
        }
        let speedMenu = UIMenu(
            title: "倍速 \(formatRateLabel(playbackRate))",
            image: UIImage(systemName: "speedometer"),
            children: speedActions
        )

        let ratioAction = UIAction(
            title: videoGravity == .resizeAspect ? "画面：适应" : "画面：铺满",
            image: UIImage(systemName: videoGravity == .resizeAspect ? "arrow.up.left.and.arrow.down.right" : "rectangle.compress.vertical")
        ) { _ in toggleVideoGravity() }

        let danmakuAction = UIAction(
            title: store.danmakuEnabled ? "弹幕：开" : "弹幕：关",
            image: UIImage(systemName: store.danmakuEnabled ? "text.bubble.fill" : "text.bubble")
        ) { _ in toggleDanmaku() }

        let skipMenu = UIMenu(
            title: "片头/片尾",
            image: UIImage(systemName: "goforward.plus"),
            children: [
                UIAction(title: "快进 +85 秒", image: UIImage(systemName: "goforward.plus")) { _ in
                    seekBy(85)
                    showBanner("已快进 85 秒")
                },
                UIAction(title: "设当前位置为跳片头", image: UIImage(systemName: "arrow.right.to.line")) { _ in
                    let sec = max(0, Int(player.currentTime().seconds.isFinite ? player.currentTime().seconds : currentPos))
                    store.setShowSkipOverride(for: mediaItem.progressKey, intro: sec)
                    showBanner("已为本剧设置跳过片头 \(sec) 秒")
                    syncProgress(force: true)
                },
                UIAction(title: "设剩余时长为跳片尾", image: UIImage(systemName: "arrow.left.to.line")) { _ in
                    let cur = player.currentTime().seconds.isFinite ? player.currentTime().seconds : currentPos
                    let dur = currentDur > 0 ? currentDur : (player.currentItem?.duration.seconds ?? 0)
                    guard dur.isFinite && dur > cur else {
                        showBanner("请等待视频时长加载后再设置")
                        return
                    }
                    let remain = max(0, min(600, Int(dur - cur)))
                    store.setShowSkipOverride(for: mediaItem.progressKey, outro: remain)
                    showBanner("已为本剧设置跳过片尾 \(remain) 秒")
                    syncProgress(force: true)
                },
                UIAction(title: "恢复全局默认", image: UIImage(systemName: "arrow.counterclockwise")) { _ in
                    store.clearShowSkipOverride(for: mediaItem.progressKey)
                    showBanner("已恢复全局跳片头/片尾设置")
                }
            ]
        )

        let subStyleMenu = UIMenu(
            title: "字幕样式",
            image: UIImage(systemName: "captions.bubble"),
            children: [
                ("standard", "标准白字"),
                ("yellow", "黄字黑边"),
                ("large", "大号高对比")
            ].map { code, label in
                UIAction(title: label, state: store.subtitleStylePreset == code ? .on : .off) { _ in
                    store.setSubtitleStylePreset(code)
                    if let it = player.currentItem {
                        applyTvSubtitleStylePreset(to: it, preset: code)
                    }
                    showBanner("字幕样式：\(label)")
                }
            }
        )

        let diagAction = UIAction(
            title: showDiagPanel ? "隐藏流诊断" : "流诊断",
            image: UIImage(systemName: showDiagPanel ? "info.circle.fill" : "info.circle")
        ) { _ in showDiagPanel.toggle() }

        let closeAction = UIAction(
            title: "退出播放",
            image: UIImage(systemName: "xmark.circle"),
            attributes: [.destructive]
        ) { _ in closePlayer() }

        var items: [UIMenuElement] = [prevAction, nextAction, episodesAction, sourcesAction, speedMenu, subStyleMenu, ratioAction, danmakuAction, skipMenu, diagAction]
        if let seg = activeSkipSegment {
            items.insert(
                UIAction(title: "跳过\(seg.label)", image: UIImage(systemName: "forward.fill")) { _ in
                    performSkipSegment(seg)
                },
                at: 0
            )
        }
        items.append(closeAction)
        return items
    }

    private var vodInfoBar: some View {
        HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 10) {
                    Text(mediaItem.title)
                        .font(.system(size: 23, weight: .bold))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                    if !resolutionText.isEmpty {
                        Text(resolutionText)
                            .font(.system(size: 15, weight: .bold))
                            .foregroundStyle(.black)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 2)
                            .background(Capsule().fill(AppTheme.accent))
                    }
                }
                if let sr = activeSource, let ep = activeEpisode {
                    let skipCfg = store.effectiveSkipConfig(for: mediaItem.progressKey)
                    let skipTag = (skipCfg.skipIntro > 0 || skipCfg.skipOutro > 0)
                        ? " · 片头\(skipCfg.skipIntro)s/尾\(skipCfg.skipOutro)s"
                        : ""
                    Text("\(sr.displayName) · \(ep.label)\(skipTag)")
                        .font(.system(size: 18))
                        .foregroundStyle(AppTheme.accent)
                        .lineLimit(1)
                }
            }

            Spacer()

            Button("上一集") { stepEpisode(-1) }
                .buttonStyle(FilterPillButtonStyle(selected: false))
                .disabled(epIdx <= 0)

            Button("下一集") { stepEpisode(1) }
                .buttonStyle(FilterPillButtonStyle(selected: false))
                .disabled((activeSource?.episodes.count ?? 0) <= epIdx + 1)

            Button("选集") { showEpisodesSheet = true }
                .buttonStyle(FilterPillButtonStyle(selected: false))

            Button("换线") { showSourcesSheet = true }
                .buttonStyle(FilterPillButtonStyle(selected: false))

            Button(formatRateLabel(playbackRate)) {
                let idx = speedOptions.firstIndex(where: { abs($0 - playbackRate) < 0.01 }) ?? 1
                applyPlaybackRate(speedOptions[(idx + 1) % speedOptions.count])
            }
            .buttonStyle(FilterPillButtonStyle(selected: abs(playbackRate - 1.0) > 0.01))

            Button(store.danmakuEnabled ? "弹幕开" : "弹幕关") { toggleDanmaku() }
                .buttonStyle(FilterPillButtonStyle(selected: store.danmakuEnabled))

            if let seg = activeSkipSegment {
                Button("跳过\(seg.label)") { performSkipSegment(seg) }
                    .buttonStyle(GlassActionButtonStyle(prominent: true))
            }

            Button(showDiagPanel ? "关诊断" : "流诊断") { showDiagPanel.toggle() }
                .buttonStyle(FilterPillButtonStyle(selected: showDiagPanel))

            Button("退出") { closePlayer() }
                .buttonStyle(GlassActionButtonStyle(destructive: true))
        }
        .padding(.horizontal, 42)
        .padding(.vertical, 18)
    }

    var body: some View {
        ZStack(alignment: .top) {
            Color.black.ignoresSafeArea()
            NativeAVPlayerView(
                player: player,
                videoGravity: videoGravity,
                updateSignature: playerSignature,
                makeMenuItems: buildVodMenuItems,
                infoTabTitle: "播放控制",
                infoContent: vodInfoBar
            )
            .ignoresSafeArea()

            DanmakuOverlayView(
                player: player,
                comments: danmakuComments,
                enabled: store.danmakuEnabled,
                opacity: store.danmakuOpacity
            )

            VStack(spacing: 12) {
                if let banner = statusBanner {
                    Text(banner)
                        .font(.system(size: 20, weight: .semibold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 22)
                        .padding(.vertical, 8)
                        .background(Capsule().fill(Color.black.opacity(0.78)))
                        .transition(.opacity)
                }

                if let seg = activeSkipSegment {
                    Text("按菜单或下拉控制栏可跳过\(seg.label) →")
                        .font(.system(size: 18, weight: .semibold))
                        .foregroundStyle(.black)
                        .padding(.horizontal, 20)
                        .padding(.vertical, 7)
                        .background(Capsule().fill(AppTheme.accent))
                        .transition(.opacity)
                }

                if let countdown = nextEpCountdown {
                    Text("即将播放下一集（\(countdown)s）")
                        .font(.system(size: 19, weight: .semibold))
                        .foregroundStyle(AppTheme.accent)
                        .padding(.horizontal, 20)
                        .padding(.vertical, 8)
                        .background(Capsule().fill(Color.black.opacity(0.82)))
                        .transition(.opacity)
                }
            }
            .padding(.top, 36)
            .allowsHitTesting(false)

            if isSoftBuffering {
                HStack {
                    Spacer()
                    HStack(spacing: 10) {
                        ProgressView()
                            .tint(AppTheme.accent)
                        Text(reconnectCount > 0 ? "弱网重连 \(reconnectCount)/2 · 保留末帧" : "正在缓冲 · 保留画面")
                            .font(.system(size: 19, weight: .semibold))
                            .foregroundStyle(.white)
                    }
                    .padding(.horizontal, 20)
                    .padding(.vertical, 10)
                    .background(.ultraThinMaterial, in: Capsule())
                    .overlay(Capsule().stroke(Color.white.opacity(0.2), lineWidth: 1))
                }
                .padding(.trailing, 48)
                .padding(.top, 42)
                .allowsHitTesting(false)
            }

            if showDiagPanel {
                HStack {
                    tvStreamDiagOverlayView(title: "点播流诊断", rows: vodDiagRows, logs: diagLogs)
                    Spacer()
                }
                .padding(.leading, 48)
                .padding(.top, 44)
                .allowsHitTesting(false)
            }
        }
        .animation(.easeInOut(duration: 0.2), value: statusBanner)
        .animation(.easeInOut(duration: 0.2), value: nextEpCountdown)
        .onAppear {
            didFinalize = false
            attachObservers()
            playCurrent(resumeSec: initialPosition)
        }
        .onDisappear {
            detachObservers()
            finalizePlaybackIfNeeded()
        }
        .onExitCommand {
            closePlayer()
        }
        .sheet(isPresented: $showEpisodesSheet) {
            NavigationStack {
                let watchedSet = store.watchedEpisodes(for: mediaItem.progressKey)
                ScrollViewReader { proxy in
                    ScrollView {
                        if let sr = activeSource {
                            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 16), count: 6), spacing: 16) {
                                ForEach(Array(sr.episodes.enumerated()), id: \.offset) { idx, ep in
                                    let num = PlaySourceResult.extractEpisodeNumber(ep.label)
                                    let epNum = num > 0 ? num : (idx + 1)
                                    let isWatched = watchedSet.contains(epNum)
                                    Button {
                                        showEpisodesSheet = false
                                        epIdx = idx
                                        playCurrent(resumeSec: 0)
                                    } label: {
                                        HStack(spacing: 6) {
                                            Text(ep.label).lineLimit(1)
                                            if isWatched {
                                                Image(systemName: "checkmark.circle.fill")
                                                    .font(.system(size: 16))
                                                    .foregroundStyle(idx == epIdx ? .white : AppTheme.accent)
                                            }
                                        }
                                        .frame(maxWidth: .infinity)
                                    }
                                    .buttonStyle(FilterPillButtonStyle(selected: idx == epIdx))
                                    .id(idx)
                                }
                            }
                            .padding(44)
                        }
                    }
                    .onAppear { proxy.scrollTo(epIdx, anchor: .center) }
                }
                .background(AppTheme.bgGradient.ignoresSafeArea())
                .navigationTitle("选集（\(activeSource?.displayName ?? "")）")
            }
        }
        .sheet(isPresented: $showSourcesSheet) {
            NavigationStack {
                ScrollViewReader { proxy in
                    ScrollView {
                        VStack(spacing: 14) {
                            ForEach(Array(sources.enumerated()), id: \.offset) { idx, sr in
                                Button {
                                    showSourcesSheet = false
                                    switchSource(to: idx)
                                } label: {
                                    HStack {
                                        Text(sr.displayName)
                                            .font(.system(size: 24, weight: .semibold))
                                        Spacer()
                                        Text("\(sr.episodes.count) 集" + (sr.formattedLatency.isEmpty ? "" : " · \(sr.formattedLatency)"))
                                            .font(.system(size: 20))
                                            .foregroundStyle(AppTheme.textMuted)
                                    }
                                    .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(FilterPillButtonStyle(selected: idx == sourceIdx))
                                .id(idx)
                            }
                        }
                        .padding(44)
                    }
                    .onAppear { proxy.scrollTo(sourceIdx, anchor: .center) }
                }
                .background(AppTheme.bgGradient.ignoresSafeArea())
                .navigationTitle("切换播放线路")
            }
        }
    }

    private func applyPlaybackRate(_ rate: Float) {
        playbackRate = rate
        if player.timeControlStatus == .playing || player.rate > 0 {
            player.rate = rate
        }
        showBanner("倍速：\(formatRateLabel(rate))")
    }

    private func toggleVideoGravity() {
        videoGravity = videoGravity == .resizeAspect ? .resizeAspectFill : .resizeAspect
        showBanner(videoGravity == .resizeAspect ? "画面比例：适应屏幕" : "画面比例：铺满屏幕")
    }

    private func toggleDanmaku() {
        let next = !store.danmakuEnabled
        store.setDanmakuEnabled(next)
        if next {
            showBanner("弹幕已开启，正在加载...")
            loadDanmakuForActiveEpisode()
        } else {
            danmakuComments = []
            showBanner("弹幕已关闭")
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
                if !list.isEmpty {
                    showBanner("已加载 \(list.count) 条弹幕")
                }
            }
        }
    }

    private func playCurrent(resumeSec: Double, forceRawUrl: Bool = false) {
        itemStatusObs?.invalidate()
        itemStatusObs = nil
        nextEpCountdown = nil
        resolutionText = ""

        guard let sr = activeSource, let ep = activeEpisode else {
            showBanner("播放地址无效")
            return
        }

        let isM3u8 = ep.url.lowercased().contains(".m3u8")
        let shouldLocalClean = !forceRawUrl && store.enableAdFilter && isM3u8
        usedCleanUrlForCurrent = shouldLocalClean

        guard let item = makeStreamPlayerItem(
            urlString: ep.url,
            title: mediaItem.title,
            subtitle: "\(sr.displayName) · \(ep.label)",
            summary: mediaItem.summary,
            m3u8Loader: m3u8Loader,
            useLocalAdClean: shouldLocalClean
        ) else {
            showBanner("播放地址无效")
            return
        }

        configureTvAudioSession()
        applyTvSubtitleStylePreset(to: item, preset: store.subtitleStylePreset)
        DiagnosticLogStore.shared.log("VOD", "起播 \(mediaItem.title) · \(sr.displayName) · \(ep.label)")
        player.preventsDisplaySleepDuringVideoPlayback = true
        outroTriggeredForEp = -1

        let skipCfg = store.effectiveSkipConfig(for: mediaItem.progressKey)
        let targetStart: Double
        if resumeSec > 5 {
            targetStart = resumeSec
            if !forceRawUrl {
                showBanner(String(format: "已续播至 %02d:%02d", Int(resumeSec) / 60, Int(resumeSec) % 60))
            }
        } else if skipCfg.skipIntro > 0 && mediaItem.mediaType != "movie" {
            if mediaItem.tmdbId > 0 && store.isLoggedIn {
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
        let wasCleaned = usedCleanUrlForCurrent

        itemStatusObs = item.observe(\.status, options: [.new, .initial]) { observed, _ in
            switch observed.status {
            case .readyToPlay:
                DispatchQueue.main.async {
                    if pendingSeekSec > 0 {
                        let cm = CMTime(seconds: pendingSeekSec, preferredTimescale: 600)
                        let tol = CMTime(seconds: 1.5, preferredTimescale: 600)
                        pendingSeekSec = 0
                        player.seek(to: cm, toleranceBefore: tol, toleranceAfter: tol) { _ in
                            DispatchQueue.main.async {
                                player.playImmediately(atRate: playbackRate)
                            }
                        }
                    } else {
                        player.playImmediately(atRate: playbackRate)
                    }
                    let res = formatResolutionLabel(observed.presentationSize)
                    if !res.isEmpty { resolutionText = res }
                }
            case .failed:
                DispatchQueue.main.async {
                    if wasCleaned {
                        // Fallback once to direct upstream m3u8
                        playCurrent(resumeSec: currentPos, forceRawUrl: true)
                        return
                    }
                    failedSourceKeys.insert(attemptedSourceKey)
                    if let fallbackIdx = sources.firstIndex(where: { !failedSourceKeys.contains($0.uniqueKey) && !$0.episodes.isEmpty }) {
                        showBanner("线路异常，自动切换至 \(sources[fallbackIdx].displayName)...")
                        switchSource(to: fallbackIdx)
                    } else {
                        showBanner("当前线路加载失败，可在控制栏切换线路")
                    }
                }
            default:
                break
            }
        }

        player.replaceCurrentItem(with: item)
        player.play()
        if abs(playbackRate - 1.0) > 0.01 {
            player.rate = playbackRate
        }
        syncProgress(force: true)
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
            showBanner("已切换至 \(sources[nextIdx].displayName) · \(nextEps[epIdx].label)")
        } else {
            showBanner("已切换至 \(sources[nextIdx].displayName)")
        }
        playCurrent(resumeSec: max(0, curPos))
    }

    private var vodDiagRows: [(String, String)] {
        let res = formatResolutionLabel(player.currentItem?.presentationSize ?? .zero)
        let buf = tvBufferedAheadSeconds(player.currentItem)
        let bitrateMbps: String = {
            if let ev = player.currentItem?.accessLog()?.events.last, ev.indicatedBitrate > 0 {
                return String(format: "%.2f Mbps", ev.indicatedBitrate / 1_000_000.0)
            }
            return "未知"
        }()
        return [
            ("线路", activeSource?.displayName ?? "-"),
            ("分辨率", res.isEmpty ? "未知" : res),
            ("码率", bitrateMbps),
            ("缓冲", String(format: "%.1fs", buf)),
            ("IntroDB", skipSegments.isEmpty ? "无数据" : skipSegments.map { "\($0.label) \(Int($0.startSec))s" }.joined(separator: ", ")),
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
            pushVodDiag("跳过\(seg.label) → \(Int(end))s")
            showBanner("已跳过\(seg.label)")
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
        guard store.isLoggedIn, (mediaItem.tmdbId > 0 || !cleanTitle.isEmpty || !cleanOrig.isEmpty) else { return }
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

    private func seekBy(_ seconds: Double) {
        let cur = player.currentTime().seconds.isFinite ? player.currentTime().seconds : currentPos
        let next = max(0, cur + seconds)
        player.seek(to: CMTime(seconds: next, preferredTimescale: 600))
        currentPos = next
    }

    private func triggerAutoScrobbleIfNeeded(epNum: Int) {
        guard !scrobbledEps.contains(epNum) else { return }
        scrobbledEps.insert(epNum)
        store.markEpisodeWatched(key: mediaItem.progressKey, epNumber: epNum)
        guard store.autoScrobble && store.isLoggedIn && mediaItem.isSaved && !mediaItem.id.isEmpty else { return }
        let nextWatched = mediaItem.total > 0 ? min(mediaItem.total, max(mediaItem.watched, epNum)) : max(mediaItem.watched, epNum)
        var patch: [String: Any] = ["watched": nextWatched]
        if mediaItem.status == "想看" {
            patch["status"] = "在追"
        }
        if mediaItem.total > 0 && nextWatched >= mediaItem.total {
            patch["status"] = "已看完"
        }
        let itemId = mediaItem.id
        Task {
            _ = try? await ApiClient.shared.updateSavedItem(id: itemId, patch: patch)
        }
    }

    private func attachObservers() {
        let interval = CMTime(seconds: 2, preferredTimescale: 600)
        timeObserver = player.addPeriodicTimeObserver(forInterval: interval, queue: .main) { time in
            if time.seconds.isFinite { currentPos = time.seconds }
            if let curItem = player.currentItem {
                if resolutionText.isEmpty {
                    let res = formatResolutionLabel(curItem.presentationSize)
                    if !res.isEmpty { resolutionText = res }
                }
                let dur = curItem.duration.seconds
                if dur.isFinite, dur > 0 {
                    currentDur = dur
                    let ratio = currentPos / dur
                    if ratio >= 0.85 {
                        triggerAutoScrobbleIfNeeded(epNum: activeEpNumber)
                    }
                    let skipCfg = store.effectiveSkipConfig(for: mediaItem.progressKey)
                    if (store.smartSkipEnabled || skipCfg.skipIntro > 0) && introAutoSkippedEp != epIdx,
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
            if player.timeControlStatus == .waitingToPlayAtSpecifiedRate {
                if bufferStallSince == nil {
                    bufferStallSince = Date()
                } else if let since = bufferStallSince, Date().timeIntervalSince(since) >= 15, !softReloadedForStall {
                    softReloadedForStall = true
                    bufferStallSince = nil
                    pushVodDiag("缓冲卡顿超过15s，重连当前位置")
                    showBanner("缓冲卡顿，正在重连...")
                    playCurrent(resumeSec: currentPos, forceRawUrl: true)
                    return
                }
            } else {
                bufferStallSince = nil
            }
            if player.timeControlStatus == .playing {
                pendingWatchSec += 2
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
        let lease = force ? BackgroundTaskLease(name: "YunzhongSyncProgressTV") : nil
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
        let pos = player.currentTime().seconds.isFinite ? player.currentTime().seconds : currentPos
        currentPos = pos
        syncProgress(force: true)
        NotificationCenter.default.post(name: .yunzhongPlaybackProgressUpdated, object: nil)
        m3u8Loader.cancelAll()
        player.pause()
        player.replaceCurrentItem(with: nil)
        onFinish(sourceIdx, epIdx, currentPos, currentDur)
    }

    private func closePlayer() {
        finalizePlaybackIfNeeded()
        dismiss()
    }

    private func showBanner(_ text: String) {
        statusBanner = text
        Task {
            try? await Task.sleep(nanoseconds: 2_800_000_000)
            if statusBanner == text { statusBanner = nil }
        }
    }
}

// MARK: - IPTV Live Player View

struct IptvPlayerView: View {
    let channels: [IptvChannel]
    let initialIndex: Int

    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: AppStore

    @State private var player = AVPlayer()
    @State private var channelIdx: Int
    @State private var lineIdx: Int = 0
    @State private var videoGravity: AVLayerVideoGravity = .resizeAspect
    @State private var showChannelsSheet = false
    @State private var showCatchupSheet = false
    @State private var showDiagPanel = false
    @State private var showKeypadSheet = false
    @State private var digitBuffer = ""
    @State private var isSoftBuffering = false
    @State private var didSelectInitialHealthyLine = false
    @State private var diagLogs: [StreamDiagnosticEntry] = []
    @State private var catchupUrl: String? = nil
    @State private var catchupLabel: String? = nil
    @State private var reconnectCount = 0
    @State private var stallSince: Date? = nil
    @State private var watchdogTask: Task<Void, Never>? = nil
    @State private var statusBanner: String? = nil
    @State private var statusObs: NSKeyValueObservation? = nil

    init(channels: [IptvChannel], initialIndex: Int) {
        self.channels = channels
        self.initialIndex = initialIndex
        _channelIdx = State(initialValue: max(0, min(initialIndex, max(0, channels.count - 1))))
    }

    private var activeChannel: IptvChannel? {
        guard channels.indices.contains(channelIdx) else { return nil }
        return channels[channelIdx]
    }

    private var isActiveFavorite: Bool {
        guard let ch = activeChannel else { return false }
        return store.iptvFavorites.contains(ch.favKey)
    }

    private var iptvSignature: String {
        "\(channelIdx)|\(lineIdx)|\(activeChannel?.urls.count ?? 0)|\(isActiveFavorite ? 1 : 0)|\(videoGravity.rawValue)|\(showDiagPanel ? 1 : 0)|\(store.minimalLiveMode ? 1 : 0)|\(catchupUrl ?? "")"
    }

    private func buildIptvMenuItems() -> [UIMenuElement] {
        var items: [UIMenuElement] = [
            UIAction(title: "上一台", image: UIImage(systemName: "backward.end.fill")) { _ in stepChannel(-1) },
            UIAction(title: "下一台", image: UIImage(systemName: "forward.end.fill")) { _ in stepChannel(1) }
        ]
        if (activeChannel?.urls.count ?? 0) > 1 {
            items.append(UIAction(title: "换线路", image: UIImage(systemName: "arrow.triangle.2.circlepath")) { _ in switchLine() })
        }
        if catchupUrl != nil {
            items.append(UIAction(title: "回到实时直播", image: UIImage(systemName: "dot.radiowaves.left.and.right")) { _ in
                catchupUrl = nil
                catchupLabel = nil
                playCurrentChannel()
            })
        } else if activeChannel?.supportsCatchup == true {
            items.append(UIAction(title: "7天回看 / 时移", image: UIImage(systemName: "clock.arrow.circlepath")) { _ in showCatchupSheet = true })
        }
        items.append(UIAction(title: showDiagPanel ? "隐藏流诊断" : "流诊断", image: UIImage(systemName: showDiagPanel ? "info.circle.fill" : "info.circle")) { _ in
            showDiagPanel.toggle()
        })
        items.append(UIAction(
            title: videoGravity == .resizeAspect ? "画面：适应" : "画面：铺满",
            image: UIImage(systemName: "rectangle.compress.vertical")
        ) { _ in
            videoGravity = videoGravity == .resizeAspect ? .resizeAspectFill : .resizeAspect
        })
        if let ch = activeChannel {
            let fav = store.iptvFavorites.contains(ch.favKey)
            items.append(
                UIAction(
                    title: fav ? "取消收藏" : "收藏频道",
                    image: UIImage(systemName: fav ? "star.fill" : "star")
                ) { _ in
                    let added = store.toggleIptvFavorite(ch)
                    showBanner(added ? "已收藏 \(ch.name)" : "已取消收藏 \(ch.name)")
                }
            )
        }
        items.append(UIAction(title: "数字跳台", image: UIImage(systemName: "number.square")) { _ in
            digitBuffer = ""
            showKeypadSheet = true
        })
        items.append(UIAction(title: "频道列表", image: UIImage(systemName: "list.bullet.rectangle")) { _ in showChannelsSheet = true })
        items.append(UIAction(title: "退出播放", image: UIImage(systemName: "xmark.circle"), attributes: [.destructive]) { _ in
            player.pause()
            dismiss()
        })
        return items
    }

    private var iptvInfoBar: some View {
        HStack(spacing: 16) {
            if let ch = activeChannel {
                let epg = store.currentAndNextProgram(for: ch.name)
                VStack(alignment: .leading, spacing: 4) {
                    Text(String(format: "%03d  %@", channelIdx + 1, ch.name))
                        .font(.system(size: 24 * store.tvFontScale, weight: .bold))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                    if !store.minimalLiveMode {
                        if let cur = epg.current {
                            Text("正在播：\(cur.title)" + (epg.next.map { "  ·  稍后：\($0.title)" } ?? ""))
                                .font(.system(size: 18 * store.tvFontScale))
                                .foregroundStyle(AppTheme.accent)
                                .lineLimit(1)
                        } else {
                            Text("\(ch.group) · 线路 \(lineIdx + 1)/\(max(1, ch.urls.count))")
                                .font(.system(size: 18 * store.tvFontScale))
                                .foregroundStyle(AppTheme.accent)
                        }
                    }
                }
            }

            Spacer()

            Button("上一台") { stepChannel(-1) }
                .buttonStyle(FilterPillButtonStyle(selected: false))
            Button("下一台") { stepChannel(1) }
                .buttonStyle(FilterPillButtonStyle(selected: false))

            if (activeChannel?.urls.count ?? 0) > 1 {
                Button("换线路") { switchLine() }
                    .buttonStyle(FilterPillButtonStyle(selected: false))
            }

            if let ch = activeChannel {
                let isFav = store.iptvFavorites.contains(ch.favKey)
                Button(isFav ? "已收藏" : "收藏") {
                    let added = store.toggleIptvFavorite(ch)
                    showBanner(added ? "已收藏 \(ch.name)" : "已取消收藏 \(ch.name)")
                }
                .buttonStyle(FilterPillButtonStyle(selected: isFav))
            }

            if catchupUrl != nil {
                Button("回到直播") {
                    catchupUrl = nil
                    catchupLabel = nil
                    playCurrentChannel()
                }
                .buttonStyle(GlassActionButtonStyle(prominent: true))
            } else if activeChannel?.supportsCatchup == true {
                Button("7天回看") { showCatchupSheet = true }
                    .buttonStyle(FilterPillButtonStyle(selected: false))
            }

            Button(showDiagPanel ? "关诊断" : "流诊断") { showDiagPanel.toggle() }
                .buttonStyle(FilterPillButtonStyle(selected: showDiagPanel))

            Button("数字跳台") {
                digitBuffer = ""
                showKeypadSheet = true
            }
            .buttonStyle(FilterPillButtonStyle(selected: false))

            Button("频道列表") { showChannelsSheet = true }
                .buttonStyle(FilterPillButtonStyle(selected: false))

            Button("退出") {
                player.pause()
                dismiss()
            }
            .buttonStyle(GlassActionButtonStyle(destructive: true))
        }
        .padding(.horizontal, 48)
        .padding(.vertical, 20)
    }

    var body: some View {
        ZStack(alignment: .top) {
            Color.black.ignoresSafeArea()
            NativeAVPlayerView(
                player: player,
                videoGravity: videoGravity,
                updateSignature: iptvSignature,
                makeMenuItems: buildIptvMenuItems,
                infoTabTitle: "直播控制",
                infoContent: iptvInfoBar
            )
            .ignoresSafeArea()

            if let banner = statusBanner {
                Text(banner)
                    .font(.system(size: 20, weight: .semibold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 22)
                    .padding(.vertical, 8)
                    .background(Capsule().fill(Color.black.opacity(0.75)))
                    .padding(.top, 36)
                    .allowsHitTesting(false)
                    .transition(.opacity)
            }

            if isSoftBuffering {
                HStack {
                    Spacer()
                    HStack(spacing: 10) {
                        ProgressView()
                            .tint(AppTheme.accent)
                        Text(reconnectCount > 0 ? "弱网重连 \(reconnectCount)/2 · 保留末帧" : "正在缓冲 · 保留画面")
                            .font(.system(size: 19, weight: .semibold))
                            .foregroundStyle(.white)
                    }
                    .padding(.horizontal, 20)
                    .padding(.vertical, 10)
                    .background(.ultraThinMaterial, in: Capsule())
                    .overlay(Capsule().stroke(Color.white.opacity(0.2), lineWidth: 1))
                }
                .padding(.trailing, 48)
                .padding(.top, 42)
                .allowsHitTesting(false)
            }

            if showDiagPanel {
                HStack {
                    tvStreamDiagOverlayView(title: "直播流诊断", rows: iptvDiagRows, logs: diagLogs)
                    Spacer()
                }
                .padding(.leading, 48)
                .padding(.top, 44)
                .allowsHitTesting(false)
            }
        }
        .animation(.easeInOut(duration: 0.2), value: statusBanner)
        .onAppear {
            if !didSelectInitialHealthyLine, let ch = activeChannel {
                didSelectInitialHealthyLine = true
                lineIdx = store.lineHealth.bestLineIndex(channelKey: ch.favKey, urls: ch.urls, fallback: 0)
            }
            playCurrentChannel()
        }
        .onDisappear {
            watchdogTask?.cancel()
            watchdogTask = nil
            statusObs?.invalidate()
            player.pause()
            player.replaceCurrentItem(with: nil)
        }
        .onExitCommand {
            watchdogTask?.cancel()
            watchdogTask = nil
            player.pause()
            dismiss()
        }
        .sheet(isPresented: $showKeypadSheet) {
            NavigationStack {
                VStack(spacing: 28) {
                    Text(digitBuffer.isEmpty ? "输入频道号（1 - \(channels.count)）" : digitBuffer)
                        .font(.system(size: 56, weight: .bold).monospacedDigit())
                        .foregroundStyle(AppTheme.accent)
                    let keys: [[String]] = [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["清空", "0", "跳转"]]
                    VStack(spacing: 16) {
                        ForEach(keys, id: \.self) { row in
                            HStack(spacing: 16) {
                                ForEach(row, id: \.self) { k in
                                    Button(k) {
                                        if k == "清空" {
                                            digitBuffer = ""
                                        } else if k == "跳转" {
                                            if let num = Int(digitBuffer), num >= 1, num <= channels.count {
                                                showKeypadSheet = false
                                                channelIdx = num - 1
                                                if let ch = activeChannel {
                                                    lineIdx = store.lineHealth.bestLineIndex(channelKey: ch.favKey, urls: ch.urls, fallback: 0)
                                                } else {
                                                    lineIdx = 0
                                                }
                                                catchupUrl = nil
                                                catchupLabel = nil
                                                playCurrentChannel()
                                            } else {
                                                showBanner("频道号超出范围")
                                            }
                                        } else if digitBuffer.count < 4 {
                                            digitBuffer += k
                                        }
                                    }
                                    .font(.system(size: 28, weight: .bold))
                                    .frame(width: 150, height: 76)
                                    .buttonStyle(FilterPillButtonStyle(selected: k == "跳转"))
                                }
                            }
                        }
                    }
                }
                .padding(52)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(AppTheme.bgGradient.ignoresSafeArea())
                .navigationTitle("数字快跳频道")
            }
        }
        .sheet(isPresented: $showCatchupSheet) {
            NavigationStack {
                ScrollView {
                    VStack(alignment: .leading, spacing: 24) {
                        if let ch = activeChannel, let cuCfg = ch.catchup(at: lineIdx), ch.urls.indices.contains(lineIdx) {
                            let base = ch.urls[lineIdx]
                            HStack(spacing: 14) {
                                ForEach([("30分钟前", 1800.0), ("1小时前", 3600.0), ("2小时前", 7200.0), ("昨天此时", 86400.0)], id: \.0) { preset in
                                    Button(preset.0) {
                                        let now = Date().timeIntervalSince1970
                                        if let u = IptvCatchupHelper.buildUrl(baseUrl: base, config: cuCfg, startSec: now - preset.1, endSec: now, nowSec: now) {
                                            showCatchupSheet = false
                                            catchupUrl = u
                                            catchupLabel = preset.0
                                            playCurrentChannel()
                                        }
                                    }
                                    .buttonStyle(FilterPillButtonStyle(selected: false))
                                }
                                if catchupUrl != nil {
                                    Button("回到直播") {
                                        showCatchupSheet = false
                                        catchupUrl = nil
                                        catchupLabel = nil
                                        playCurrentChannel()
                                    }
                                    .buttonStyle(GlassActionButtonStyle(prominent: true))
                                }
                            }
                            let past = store.pastPrograms(for: ch.name, days: cuCfg.days)
                            if past.isEmpty {
                                Text("暂无历史 EPG 节目单，可直接使用上方快捷时移按钮。")
                                    .font(.system(size: 22))
                                    .foregroundStyle(AppTheme.textMuted)
                            } else {
                                VStack(spacing: 12) {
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
                                                Text(prog.title)
                                                    .font(.system(size: 22, weight: .semibold))
                                                    .lineLimit(1)
                                                Spacer()
                                                Text(formatTvCatchupRange(start: prog.start, end: prog.end))
                                                    .font(.system(size: 18))
                                                    .foregroundStyle(AppTheme.textMuted)
                                            }
                                            .frame(maxWidth: .infinity)
                                        }
                                        .buttonStyle(FilterPillButtonStyle(selected: false))
                                    }
                                }
                            }
                        } else {
                            Text("当前频道未提供 M3U catchup 回看模板。")
                                .font(.system(size: 22))
                                .foregroundStyle(AppTheme.textMuted)
                        }
                    }
                    .padding(44)
                }
                .background(AppTheme.bgGradient.ignoresSafeArea())
                .navigationTitle("7天回看 / 时移")
            }
        }
        .sheet(isPresented: $showChannelsSheet) {
            NavigationStack {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 18), count: 4), spacing: 18) {
                            ForEach(Array(channels.enumerated()), id: \.offset) { idx, ch in
                                Button {
                                    showChannelsSheet = false
                                    channelIdx = idx
                                    lineIdx = 0
                                    playCurrentChannel()
                                } label: {
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(ch.name)
                                            .font(.system(size: 22, weight: .semibold))
                                            .lineLimit(1)
                                        Text(ch.group)
                                            .font(.system(size: 18))
                                            .foregroundStyle(AppTheme.textMuted)
                                            .lineLimit(1)
                                    }
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                }
                                .buttonStyle(FilterPillButtonStyle(selected: idx == channelIdx))
                                .id(idx)
                            }
                        }
                        .padding(44)
                    }
                    .onAppear { proxy.scrollTo(channelIdx, anchor: .center) }
                }
                .background(AppTheme.bgGradient.ignoresSafeArea())
                .navigationTitle("切换直播频道")
            }
        }
    }

    private var iptvDiagRows: [(String, String)] {
        let ch = activeChannel
        let hdrs = ch?.headers(at: lineIdx) ?? [:]
        let res = formatResolutionLabel(player.currentItem?.presentationSize ?? .zero)
        let buf = tvBufferedAheadSeconds(player.currentItem)
        let bitrateMbps: String = {
            if let ev = player.currentItem?.accessLog()?.events.last, ev.indicatedBitrate > 0 {
                return String(format: "%.2f Mbps", ev.indicatedBitrate / 1_000_000.0)
            }
            return "未知"
        }()
        return [
            ("频道", ch?.name ?? "-"),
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

    private func formatTvCatchupRange(start: Double, end: Double) -> String {
        let df = DateFormatter()
        df.dateFormat = "MM-dd HH:mm"
        let tf = DateFormatter()
        tf.dateFormat = "HH:mm"
        return "\(df.string(from: Date(timeIntervalSince1970: start)))-\(tf.string(from: Date(timeIntervalSince1970: end)))"
    }

    private func handleIptvReconnectOrFailover(reason: String) {
        guard catchupUrl == nil else {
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
            showBanner("当前线路异常，自动切至线路 \(lineIdx + 1)")
            playCurrentChannel()
        } else {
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
                    if player.timeControlStatus == .waitingToPlayAtSpecifiedRate {
                        isSoftBuffering = true
                        if stallSince == nil {
                            stallSince = Date()
                        } else if let since = stallSince, Date().timeIntervalSince(since) >= 10 {
                            stallSince = nil
                            handleIptvReconnectOrFailover(reason: "缓冲超时")
                        }
                    } else {
                        isSoftBuffering = false
                        stallSince = nil
                    }
                }
            }
        }
    }

    private func playCurrentChannel(isRetry: Bool = false) {
        statusObs?.invalidate()
        stallSince = nil
        if !isRetry { reconnectCount = 0 }
        guard let ch = activeChannel, ch.urls.indices.contains(lineIdx) else { return }
        let targetUrl = catchupUrl ?? ch.urls[lineIdx]
        if catchupUrl == nil {
            store.recordRecentIptvChannel(ch)
        }
        pushIptvDiag("\(catchupUrl == nil ? "播放" : "回看") \(ch.name) 线\(lineIdx + 1)")
        let epg = store.currentAndNextProgram(for: ch.name)
        let srcTag = ch.sourceName(at: lineIdx)
        let sub = catchupLabel.map { "回看：\($0) · \(srcTag)" }
            ?? (epg.current.map { "正在播：\($0.title) · 线路 \(lineIdx + 1)/\(max(1, ch.urls.count))" }
                ?? "\(ch.group)\(srcTag.isEmpty ? "" : " · \(srcTag)") · 线路 \(lineIdx + 1)/\(max(1, ch.urls.count))")
        guard let item = makeStreamPlayerItem(
            urlString: targetUrl,
            title: ch.name,
            subtitle: sub,
            customHeaders: ch.headers(at: lineIdx),
            isLiveStream: true
        ) else {
            store.lineHealth.recordFailure(url: targetUrl)
            DiagnosticLogStore.shared.log("IPTV", "无效流地址：\(ch.name)")
            showBanner("直播流地址无效")
            return
        }
        configureTvAudioSession()
        applyTvSubtitleStylePreset(to: item, preset: store.subtitleStylePreset)
        DiagnosticLogStore.shared.log("IPTV", "\(catchupUrl == nil ? "播放" : "回看") \(ch.name) 线\(lineIdx + 1)")
        player.preventsDisplaySleepDuringVideoPlayback = true
        item.preferredForwardBufferDuration = 1.5
        isSoftBuffering = true
        let playedUrl = targetUrl
        let playedKey = ch.favKey
        let playedLine = lineIdx
        statusObs = item.observe(\.status, options: [.new]) { observed, _ in
            if observed.status == .readyToPlay {
                DispatchQueue.main.async {
                    stallSince = nil
                    reconnectCount = 0
                    isSoftBuffering = false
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
        player.play()
        startIptvWatchdog()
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

    private func showBanner(_ text: String) {
        statusBanner = text
        Task {
            try? await Task.sleep(nanoseconds: 2_600_000_000)
            if statusBanner == text { statusBanner = nil }
        }
    }
}

private func applyTvSubtitleStylePreset(to item: AVPlayerItem, preset: String) {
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
