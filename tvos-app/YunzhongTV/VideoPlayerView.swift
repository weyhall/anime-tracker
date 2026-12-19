import SwiftUI
import AVKit
import AVFoundation
import UIKit

struct NativeAVPlayerView<InfoContent: View>: UIViewControllerRepresentable {
    let player: AVPlayer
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
        vc.allowsPictureInPicturePlayback = false
        vc.transportBarCustomMenuItems = makeMenuItems()

        let hosting = UIHostingController(rootView: infoContent)
        hosting.title = infoTabTitle
        hosting.view.backgroundColor = .clear
        hosting.preferredContentSize = CGSize(width: 1920, height: 150)
        context.coordinator.infoHostingController = hosting
        context.coordinator.lastSignature = updateSignature
        vc.customInfoViewControllers = [hosting]
        return vc
    }

    func updateUIViewController(_ uiViewController: AVPlayerViewController, context: Context) {
        if uiViewController.player !== player {
            uiViewController.player = player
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

private func makeStreamPlayerItem(
    urlString: String,
    title: String = "",
    subtitle: String = "",
    summary: String = ""
) -> AVPlayerItem? {
    guard let url = URL(string: urlString.trimmingCharacters(in: .whitespacesAndNewlines)) else { return nil }
    let headers: [String: String] = [
        "User-Agent": "Mozilla/5.0 (AppleTV; CPU tvOS 27_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) YunzhongTV-tvOS/1.0"
    ]
    let asset = AVURLAsset(url: url, options: ["AVURLAssetHTTPHeaderFieldsKey": headers])
    let item = AVPlayerItem(asset: asset)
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
    @State private var sourceIdx: Int
    @State private var epIdx: Int
    @State private var currentPos: Double = 0
    @State private var currentDur: Double = 0
    @State private var showSourcesSheet = false
    @State private var showEpisodesSheet = false
    @State private var statusBanner: String? = nil
    @State private var timeObserver: Any? = nil
    @State private var endObserver: NSObjectProtocol? = nil
    @State private var lastSavedAt: Date = .distantPast
    @State private var outroTriggeredForEp = -1
    @State private var didFinalize = false
    @State private var itemStatusObs: NSKeyValueObservation? = nil
    @State private var pendingSeekSec: Double = 0
    @State private var failedSourceKeys: Set<String> = []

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

    private var playerSignature: String {
        "\(sourceIdx)|\(epIdx)|\(activeSource?.episodes.count ?? 0)"
    }

    private func buildVodMenuItems() -> [UIMenuElement] {
        let hasPrev = epIdx > 0
        let hasNext = (activeSource?.episodes.count ?? 0) > epIdx + 1

        let prevAction = UIAction(
            title: "上一集",
            image: UIImage(systemName: "backward.end.fill"),
            attributes: hasPrev ? [] : [.disabled]
        ) { _ in
            stepEpisode(-1)
        }
        let nextAction = UIAction(
            title: "下一集",
            image: UIImage(systemName: "forward.end.fill"),
            attributes: hasNext ? [] : [.disabled]
        ) { _ in
            stepEpisode(1)
        }
        let episodesAction = UIAction(
            title: "选集",
            image: UIImage(systemName: "list.number")
        ) { _ in
            showEpisodesSheet = true
        }
        let sourcesAction = UIAction(
            title: "切换线路",
            image: UIImage(systemName: "arrow.triangle.2.circlepath")
        ) { _ in
            showSourcesSheet = true
        }
        let skipIntroAction = UIAction(
            title: "+85s",
            image: UIImage(systemName: "goforward.plus")
        ) { _ in
            seekBy(85)
            showBanner("已快进 85 秒")
        }
        let closeAction = UIAction(
            title: "退出播放",
            image: UIImage(systemName: "xmark.circle"),
            attributes: [.destructive]
        ) { _ in
            closePlayer()
        }
        return [prevAction, nextAction, episodesAction, sourcesAction, skipIntroAction, closeAction]
    }

    private var vodInfoBar: some View {
        HStack(spacing: 16) {
            VStack(alignment: .leading, spacing: 4) {
                Text(mediaItem.title)
                    .font(.system(size: 24, weight: .bold))
                    .foregroundStyle(.white)
                    .lineLimit(1)
                if let sr = activeSource, let ep = activeEpisode {
                    Text("\(sr.displayName) · \(ep.label)")
                        .font(.system(size: 19))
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

            Button("切换线路") { showSourcesSheet = true }
                .buttonStyle(FilterPillButtonStyle(selected: false))

            Button("+85s") {
                seekBy(85)
                showBanner("已快进 85 秒")
            }
            .buttonStyle(FilterPillButtonStyle(selected: false))

            Button("退出") { closePlayer() }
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
                updateSignature: playerSignature,
                makeMenuItems: buildVodMenuItems,
                infoTabTitle: "播放控制",
                infoContent: vodInfoBar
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
        }
        .animation(.easeInOut(duration: 0.2), value: statusBanner)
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
                ScrollViewReader { proxy in
                    ScrollView {
                        if let sr = activeSource {
                            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 16), count: 6), spacing: 16) {
                                ForEach(Array(sr.episodes.enumerated()), id: \.offset) { idx, ep in
                                    Button(ep.label) {
                                        showEpisodesSheet = false
                                        epIdx = idx
                                        playCurrent(resumeSec: 0)
                                    }
                                    .buttonStyle(FilterPillButtonStyle(selected: idx == epIdx))
                                    .id(idx)
                                }
                            }
                            .padding(44)
                        }
                    }
                    .onAppear {
                        proxy.scrollTo(epIdx, anchor: .center)
                    }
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
                    .onAppear {
                        proxy.scrollTo(sourceIdx, anchor: .center)
                    }
                }
                .background(AppTheme.bgGradient.ignoresSafeArea())
                .navigationTitle("切换播放线路")
            }
        }
    }

    private func playCurrent(resumeSec: Double) {
        itemStatusObs?.invalidate()
        itemStatusObs = nil
        guard let sr = activeSource,
              let ep = activeEpisode,
              let item = makeStreamPlayerItem(
                urlString: ep.url,
                title: mediaItem.title,
                subtitle: "\(sr.displayName) · \(ep.label)",
                summary: mediaItem.summary
              ) else {
            showBanner("播放地址无效")
            return
        }
        configureTvAudioSession()
        player.preventsDisplaySleepDuringVideoPlayback = true
        outroTriggeredForEp = -1

        let targetStart: Double
        if resumeSec > 5 {
            targetStart = resumeSec
            showBanner(String(format: "已续播至 %02d:%02d", Int(resumeSec) / 60, Int(resumeSec) % 60))
        } else if store.skipIntroSeconds > 0 && mediaItem.mediaType != "movie" {
            targetStart = Double(store.skipIntroSeconds)
            showBanner("已自动跳过片头 \(store.skipIntroSeconds) 秒")
        } else {
            targetStart = 0
        }

        pendingSeekSec = targetStart
        currentPos = targetStart
        let attemptedSourceKey = sr.uniqueKey

        itemStatusObs = item.observe(\.status, options: [.new, .initial]) { observed, _ in
            switch observed.status {
            case .readyToPlay:
                DispatchQueue.main.async {
                    if pendingSeekSec > 0 {
                        let cm = CMTime(seconds: pendingSeekSec, preferredTimescale: 600)
                        pendingSeekSec = 0
                        player.seek(to: cm, toleranceBefore: .zero, toleranceAfter: .zero)
                    }
                }
            case .failed:
                DispatchQueue.main.async {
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
        syncProgress(force: true)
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

    private func seekBy(_ seconds: Double) {
        let cur = player.currentTime().seconds.isFinite ? player.currentTime().seconds : currentPos
        let next = max(0, cur + seconds)
        player.seek(to: CMTime(seconds: next, preferredTimescale: 600))
        currentPos = next
    }

    private func attachObservers() {
        let interval = CMTime(seconds: 5, preferredTimescale: 600)
        timeObserver = player.addPeriodicTimeObserver(forInterval: interval, queue: .main) { time in
            if time.seconds.isFinite { currentPos = time.seconds }
            if let dur = player.currentItem?.duration.seconds, dur.isFinite, dur > 0 {
                currentDur = dur
                if store.skipOutroSeconds > 0 && mediaItem.mediaType != "movie",
                   outroTriggeredForEp != epIdx,
                   dur > Double(store.skipOutroSeconds + 30),
                   currentPos >= dur - Double(store.skipOutroSeconds) {
                    outroTriggeredForEp = epIdx
                    if let sr = activeSource, epIdx + 1 < sr.episodes.count {
                        epIdx += 1
                        showBanner("已自动跳过片尾，切至下一集")
                        playCurrent(resumeSec: 0)
                        return
                    }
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
        let p = PlayProgress(
            key: mediaItem.progressKey,
            source: sr.source,
            sourceTitle: sr.title,
            epIndex: epIdx,
            epLabel: ep.label,
            position: currentPos,
            duration: currentDur
        )
        Task { await ApiClient.shared.savePlayProgress(p) }
    }

    private func finalizePlaybackIfNeeded() {
        guard !didFinalize else { return }
        didFinalize = true
        let pos = player.currentTime().seconds.isFinite ? player.currentTime().seconds : currentPos
        currentPos = pos
        syncProgress(force: true)
        player.pause()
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
    @State private var showChannelsSheet = false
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
        "\(channelIdx)|\(lineIdx)|\(activeChannel?.urls.count ?? 0)|\(isActiveFavorite ? 1 : 0)"
    }

    private func buildIptvMenuItems() -> [UIMenuElement] {
        var items: [UIMenuElement] = [
            UIAction(
                title: "上一台",
                image: UIImage(systemName: "backward.end.fill")
            ) { _ in
                stepChannel(-1)
            },
            UIAction(
                title: "下一台",
                image: UIImage(systemName: "forward.end.fill")
            ) { _ in
                stepChannel(1)
            }
        ]
        if (activeChannel?.urls.count ?? 0) > 1 {
            items.append(
                UIAction(
                    title: "换线路",
                    image: UIImage(systemName: "arrow.triangle.2.circlepath")
                ) { _ in
                    switchLine()
                }
            )
        }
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
        items.append(
            UIAction(
                title: "频道列表",
                image: UIImage(systemName: "list.bullet.rectangle")
            ) { _ in
                showChannelsSheet = true
            }
        )
        items.append(
            UIAction(
                title: "退出播放",
                image: UIImage(systemName: "xmark.circle"),
                attributes: [.destructive]
            ) { _ in
                player.pause()
                dismiss()
            }
        )
        return items
    }

    private var iptvInfoBar: some View {
        HStack(spacing: 16) {
            if let ch = activeChannel {
                VStack(alignment: .leading, spacing: 4) {
                    Text(ch.name)
                        .font(.system(size: 24, weight: .bold))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                    Text("\(ch.group) · 线路 \(lineIdx + 1)/\(max(1, ch.urls.count))")
                        .font(.system(size: 19))
                        .foregroundStyle(AppTheme.accent)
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
        }
        .animation(.easeInOut(duration: 0.2), value: statusBanner)
        .onAppear { playCurrentChannel() }
        .onDisappear {
            statusObs?.invalidate()
            player.pause()
        }
        .onExitCommand {
            player.pause()
            dismiss()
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
                    .onAppear {
                        proxy.scrollTo(channelIdx, anchor: .center)
                    }
                }
                .background(AppTheme.bgGradient.ignoresSafeArea())
                .navigationTitle("切换直播频道")
            }
        }
    }

    private func playCurrentChannel() {
        statusObs?.invalidate()
        guard let ch = activeChannel, ch.urls.indices.contains(lineIdx) else { return }
        guard let item = makeStreamPlayerItem(
            urlString: ch.urls[lineIdx],
            title: ch.name,
            subtitle: "\(ch.group) · 线路 \(lineIdx + 1)/\(max(1, ch.urls.count))"
        ) else {
            showBanner("直播流地址无效")
            return
        }
        configureTvAudioSession()
        player.preventsDisplaySleepDuringVideoPlayback = true
        item.preferredForwardBufferDuration = 3.0
        statusObs = item.observe(\.status, options: [.new]) { observed, _ in
            if observed.status == .failed {
                DispatchQueue.main.async {
                    if let cur = activeChannel, lineIdx + 1 < cur.urls.count {
                        lineIdx += 1
                        showBanner("当前线路异常，自动切至线路 \(lineIdx + 1)")
                        playCurrentChannel()
                    } else {
                        showBanner("直播信号加载失败")
                    }
                }
            }
        }
        player.replaceCurrentItem(with: item)
        player.play()
    }

    private func stepChannel(_ delta: Int) {
        guard !channels.isEmpty else { return }
        channelIdx = (channelIdx + delta + channels.count) % channels.count
        lineIdx = 0
        playCurrentChannel()
    }

    private func switchLine() {
        guard let ch = activeChannel, ch.urls.count > 1 else { return }
        lineIdx = (lineIdx + 1) % ch.urls.count
        showBanner("切换至线路 \(lineIdx + 1)/\(ch.urls.count)")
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
