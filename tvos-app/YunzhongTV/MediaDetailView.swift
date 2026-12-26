import SwiftUI

struct MediaDetailView: View {
    let initialItem: MediaItem
    @EnvironmentObject private var store: AppStore

    @State private var item: MediaItem
    @State private var seriesRelations: [SeriesRelation] = []
    @State private var selectedSeasonNumber: Int? = nil
    @State private var sources: [PlaySourceResult] = []
    @State private var selectedSourceIdx: Int = 0
    @State private var userLockedSource: Bool = false
    @State private var lockedSourceKey: String? = nil
    @State private var resumeProgress: PlayProgress? = nil
    @State private var searchStatusText: String = "正在搜索播放线路..."
    @State private var isSearchingSources: Bool = false
    @State private var streamTask: Task<Void, Never>? = nil
    @State private var activePlayerLaunch: VodLaunchPayload? = nil
    @State private var statusMessage: String? = nil
    @State private var hasLoadedInitial: Bool = false
    @State private var selectedEpisodeChunk: Int = 0
    @State private var reverseEpisodes: Bool = false
    @State private var showDetailedEpisodes: Bool = false
    @State private var episodeMetaMap: [Int: EpisodeMeta] = [:]
    @State private var sourceProbeMap: [String: StreamProbeInfo] = [:]
    @State private var probedSourceKeys: Set<String> = []
    @State private var showManualKeywordAlert: Bool = false
    @State private var manualKeywordInput: String = ""

    private let episodeColumns = Array(repeating: GridItem(.flexible(), spacing: 18), count: 6)
    private let collectStatuses = ["想看", "在追", "已看完", "搁置"]

    init(initialItem: MediaItem) {
        self.initialItem = initialItem
        _item = State(initialValue: initialItem)
    }

    private var activeSource: PlaySourceResult? {
        guard sources.indices.contains(selectedSourceIdx) else { return sources.first }
        return sources[selectedSourceIdx]
    }

    private var seasonItems: [SeriesRelation] {
        seriesRelations
            .filter { $0.isSeason }
            .sorted { a, b in
                if a.seasonNumber == 0 && b.seasonNumber != 0 { return false }
                if b.seasonNumber == 0 && a.seasonNumber != 0 { return true }
                return a.seasonNumber < b.seasonNumber
            }
    }

    private var nonSeasonRelations: [SeriesRelation] {
        seriesRelations.filter { !$0.isSeason }
    }

    private var activeSeason: SeriesRelation? {
        guard let sn = selectedSeasonNumber else { return nil }
        return seasonItems.first { $0.seasonNumber == sn }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 32) {
                heroSection

                if let msg = statusMessage {
                    Text(msg)
                        .font(.system(size: 22, weight: .medium))
                        .foregroundStyle(AppTheme.accent)
                        .padding(.horizontal, 22)
                        .padding(.vertical, 10)
                        .tvGlassCapsule(selected: true)
                }

                if !nonSeasonRelations.isEmpty {
                    seriesSection
                }

                sourcesAndEpisodesSection
            }
            .padding(.horizontal, 52)
            .padding(.vertical, 36)
        }
        .background(AppTheme.bgGradient.ignoresSafeArea())
        .fullScreenCover(item: $activePlayerLaunch) { payload in
            VodPlayerView(
                mediaItem: item,
                sources: sources,
                initialSourceIndex: payload.sourceIndex,
                initialEpisodeIndex: payload.episodeIndex,
                initialPosition: payload.startPosition
            ) { finalSourceIdx, finalEpIdx, finalPos, finalDur in
                selectedSourceIdx = finalSourceIdx
                if sources.indices.contains(finalSourceIdx) {
                    userLockedSource = true
                    lockedSourceKey = sources[finalSourceIdx].uniqueKey
                    let sr = sources[finalSourceIdx]
                    let epLabel = sr.episodes.indices.contains(finalEpIdx) ? sr.episodes[finalEpIdx].label : ""
                    resumeProgress = PlayProgress(
                        key: item.progressKey,
                        source: sr.source,
                        sourceTitle: sr.title,
                        epIndex: finalEpIdx,
                        epLabel: epLabel,
                        position: finalPos,
                        duration: finalDur
                    )
                    syncEpisodeChunkToResume()
                }
            }
        }
        .task {
            guard !hasLoadedInitial else { return }
            hasLoadedInitial = true
            await loadAll(refreshSources: false)
        }
        .onDisappear {
            streamTask?.cancel()
        }
        .alert("自定义搜源关键词", isPresented: $showManualKeywordAlert) {
            TextField("输入片名关键词（如：葬送的芙莉莲）", text: $manualKeywordInput)
            Button("搜索") {
                let kw = manualKeywordInput.trimmingCharacters(in: .whitespacesAndNewlines)
                if !kw.isEmpty { startStreamSearch(refresh: true, customKeyword: kw) }
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("当自动搜源未命中时，可去掉副标题、季数或换用简称重试。")
        }
    }

    // MARK: - Hero Section

    private var heroSection: some View {
        HStack(alignment: .top, spacing: 40) {
            RemotePosterView(rawUrl: item.cover, cornerRadius: 20)
                .frame(width: 280)
                .shadow(color: .black.opacity(0.45), radius: 22, y: 12)

            VStack(alignment: .leading, spacing: 16) {
                Text(item.title.isEmpty ? "未命名作品" : item.title)
                    .font(.system(size: 46, weight: .bold))
                    .foregroundStyle(AppTheme.textPrimary)
                    .lineLimit(2)

                if !item.originalTitle.isEmpty && item.originalTitle != item.title {
                    Text(item.originalTitle)
                        .font(.system(size: 24))
                        .foregroundStyle(AppTheme.textMuted)
                        .lineLimit(1)
                }

                HStack(spacing: 16) {
                    if let sc = item.displayScore {
                        Text(String(format: "★ %.1f", sc))
                            .font(.system(size: 22, weight: .bold))
                            .foregroundStyle(AppTheme.gold)
                            .padding(.horizontal, 16)
                            .padding(.vertical, 6)
                            .background(Capsule().fill(AppTheme.surfaceSoft))
                    }
                    if !item.airDate.isEmpty {
                        Text(item.airDate)
                            .font(.system(size: 22))
                            .foregroundStyle(AppTheme.textMuted)
                    }
                    if item.total > 0 {
                        Text("共 \(item.total) 集")
                            .font(.system(size: 22))
                            .foregroundStyle(AppTheme.textMuted)
                    }
                    if item.isSaved {
                        Text("已收藏 · \(item.status)")
                            .font(.system(size: 21, weight: .semibold))
                            .foregroundStyle(AppTheme.accent)
                    }
                }

                if !item.studio.isEmpty || !item.directors.isEmpty || !item.actors.isEmpty {
                    VStack(alignment: .leading, spacing: 6) {
                        if !item.studio.isEmpty {
                            Text("制作：\(item.studio)")
                                .font(.system(size: 21))
                                .foregroundStyle(AppTheme.textMuted)
                        }
                        if !item.directors.isEmpty {
                            Text("导演：\(item.directors)")
                                .font(.system(size: 21))
                                .foregroundStyle(AppTheme.textMuted)
                        }
                        if !item.actors.isEmpty {
                            Text("主演：\(item.actors)")
                                .font(.system(size: 21))
                                .foregroundStyle(AppTheme.textMuted)
                                .lineLimit(1)
                        }
                    }
                }

                Text(item.summary.isEmpty ? "暂无简介" : item.summary)
                    .font(.system(size: 23))
                    .foregroundStyle(AppTheme.textPrimary.opacity(0.86))
                    .lineLimit(4)
                    .lineSpacing(6)

                HStack(spacing: 18) {
                    Button {
                        startPrimaryPlayback()
                    } label: {
                        Label(primaryPlayButtonTitle, systemImage: "play.fill")
                    }
                    .buttonStyle(GlassActionButtonStyle(prominent: true))
                    .disabled(sources.isEmpty)

                    Button {
                        Task { await cycleCollectOrStatus() }
                    } label: {
                        Label(item.isSaved ? "状态：\(item.status)" : "加入片单", systemImage: item.isSaved ? "checkmark.circle.fill" : "plus.circle")
                    }
                    .buttonStyle(GlassActionButtonStyle())

                    if item.isSaved && item.mediaType != "movie" {
                        Button {
                            Task { await incrementWatched() }
                        } label: {
                            Label("+1 集 (\(item.watched)/\(item.total))", systemImage: "plus")
                        }
                        .buttonStyle(GlassActionButtonStyle())
                    }

                    Button {
                        let kw = activeSeason.map {
                            PlaySearchKeywordHelper.seasonSearchKeyword(baseTitle: item.title, seasonNumber: $0.seasonNumber, seasonTitle: $0.title)
                        }
                        startStreamSearch(refresh: true, customKeyword: kw)
                    } label: {
                        Label("刷新线路", systemImage: "arrow.clockwise")
                    }
                    .buttonStyle(GlassActionButtonStyle())
                }
                .padding(.top, 8)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(32)
        .tvGlassSurface(cornerRadius: 28)
    }

    private var primaryPlayButtonTitle: String {
        guard let sr = activeSource else {
            return isSearchingSources ? "搜源中..." : "暂无播放源"
        }
        let seasonTag = activeSeason.map {
            PlaySearchKeywordHelper.seasonDisplayLabel(seasonNumber: $0.seasonNumber, fallbackTitle: $0.title) + " · "
        } ?? ""
        if let rp = resumeProgress, rp.source == sr.source || userLockedSource {
            let epIdx = PlaySourceResult.findMatchingEpisodeIndex(
                eps: sr.episodes,
                targetLabel: rp.epLabel,
                fallbackIdx: rp.epIndex
            )
            let label = sr.episodes.indices.contains(epIdx) ? sr.episodes[epIdx].label : "第\(epIdx + 1)集"
            return "继续播放 · \(seasonTag)\(sr.displayName) · \(label)"
        }
        let firstEp = sr.episodes.first?.label ?? "第1集"
        return "立即播放 · \(seasonTag)\(sr.displayName) · \(firstEp)"
    }

    // MARK: - Series Relations

    private var seriesSection: some View {
        VStack(alignment: .leading, spacing: 18) {
            Text("相关系列 / 分季")
                .font(.system(size: 30, weight: .bold))
                .foregroundStyle(AppTheme.textPrimary)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 24) {
                    ForEach(nonSeasonRelations) { rel in
                        let cardContent = VStack(alignment: .leading, spacing: 8) {
                            RemotePosterView(rawUrl: rel.cover, cornerRadius: 14)
                                .frame(width: 170)
                            Text(rel.title)
                                .font(.system(size: 20, weight: .semibold))
                                .foregroundStyle(AppTheme.textPrimary)
                                .lineLimit(1)
                                .frame(width: 170, alignment: .leading)
                            Text(rel.isCurrent ? "当前作品" : (!rel.relation.isEmpty ? rel.relation : rel.seasonLabel))
                                .font(.system(size: 17))
                                .foregroundStyle(rel.isCurrent ? AppTheme.accent : AppTheme.textMuted)
                                .lineLimit(1)
                        }
                        .padding(10)
                        .background(
                            RoundedRectangle(cornerRadius: 18)
                                .fill(AppTheme.surface)
                                .overlay(
                                    RoundedRectangle(cornerRadius: 18)
                                        .stroke(rel.isCurrent ? AppTheme.accent.opacity(0.65) : .clear, lineWidth: 2)
                                )
                        )

                        if rel.isCurrent {
                            Button {} label: { cardContent }
                                .buttonStyle(.card)
                                .disabled(true)
                        } else {
                            NavigationLink(value: rel.toMediaItem()) { cardContent }
                                .buttonStyle(.card)
                        }
                    }
                }
                .padding(.vertical, 8)
            }
        }
    }

    // MARK: - Sources & Episodes

    private var seasonSelectorBar: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 14) {
                Text("选择季数")
                    .font(.system(size: 30, weight: .bold))
                    .foregroundStyle(AppTheme.textPrimary)
                Text("共 \(seasonItems.count) 季")
                    .font(.system(size: 21))
                    .foregroundStyle(AppTheme.textMuted)
            }
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 16) {
                    ForEach(seasonItems) { s in
                        let isSelected = selectedSeasonNumber == s.seasonNumber
                        let label = PlaySearchKeywordHelper.seasonDisplayLabel(seasonNumber: s.seasonNumber, fallbackTitle: s.title)
                        Button {
                            guard selectedSeasonNumber != s.seasonNumber else { return }
                            selectedSeasonNumber = s.seasonNumber
                            userLockedSource = false
                            lockedSourceKey = nil
                            selectedSourceIdx = 0
                            selectedEpisodeChunk = 0
                            let kw = PlaySearchKeywordHelper.seasonSearchKeyword(
                                baseTitle: item.title,
                                seasonNumber: s.seasonNumber,
                                seasonTitle: s.title
                            )
                            startStreamSearch(refresh: false, customKeyword: kw)
                        } label: {
                            HStack(spacing: 8) {
                                Text(label).font(.system(size: 22, weight: .semibold))
                                if s.eps > 0 {
                                    Text("\(s.eps)集")
                                        .font(.system(size: 18))
                                        .foregroundStyle(isSelected ? Color.white.opacity(0.88) : AppTheme.textMuted)
                                }
                            }
                        }
                        .buttonStyle(FilterPillButtonStyle(selected: isSelected))
                    }
                }
                .padding(.vertical, 6)
            }
        }
    }

    private var sourcesAndEpisodesSection: some View {
        VStack(alignment: .leading, spacing: 22) {
            if seasonItems.count > 1 {
                seasonSelectorBar
            }
            HStack {
                Text("播放线路")
                    .font(.system(size: 30, weight: .bold))
                    .foregroundStyle(AppTheme.textPrimary)
                Text(searchStatusText)
                    .font(.system(size: 21))
                    .foregroundStyle(AppTheme.textMuted)
                if isSearchingSources {
                    ProgressView().tint(AppTheme.accent)
                }
                Spacer()
                if store.isLoggedIn {
                    Button("换词重试") {
                        manualKeywordInput = PlaySearchKeywordHelper.primaryKeyword(title: item.title, mediaType: item.mediaType)
                        showManualKeywordAlert = true
                    }
                    .buttonStyle(FilterPillButtonStyle())
                }
            }

            if !sources.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 16) {
                        ForEach(Array(sources.enumerated()), id: \.element.id) { idx, sr in
                            let dupCount = sources.filter { $0.displayName == sr.displayName }.count
                            let sNum = dupCount > 1 ? PlaySearchKeywordHelper.extractSeasonNumber(from: sr.title) : 0
                            let probe = sourceProbeMap[sr.uniqueKey]
                            let qualityTag = probe?.qualityLabel ?? ""
                            let latText = (probe?.reachable == true && (probe?.latencyMs ?? 0) > 0)
                                ? (probe?.formattedLatency ?? "")
                                : sr.formattedLatency
                            let badge = [
                                sNum > 0 ? "第\(sNum)季" : "",
                                "\(sr.episodes.count)集",
                                !qualityTag.isEmpty ? qualityTag : (sr.globalCdn ? "CDN" : ""),
                                latText
                            ].filter { !$0.isEmpty }.joined(separator: " · ")

                            Button {
                                selectedSourceIdx = idx
                                userLockedSource = true
                                lockedSourceKey = sr.uniqueKey
                                syncEpisodeChunkToResume()
                            } label: {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(sr.displayName)
                                        .font(.system(size: 22, weight: .semibold))
                                    Text(badge)
                                        .font(.system(size: 18))
                                        .foregroundStyle(idx == selectedSourceIdx ? Color.white.opacity(0.9) : AppTheme.textMuted)
                                }
                            }
                            .buttonStyle(FilterPillButtonStyle(selected: idx == selectedSourceIdx))
                        }
                    }
                    .padding(.vertical, 8)
                }

                if let sr = activeSource {
                    let chunks = sr.episodes.count > 48
                        ? PlaySourceResult.buildEpisodeChunks(total: sr.episodes.count, chunkSize: 50)
                        : []
                    let safeChunkIdx = chunks.isEmpty ? 0 : max(0, min(selectedEpisodeChunk, chunks.count - 1))
                    let rangeStart = chunks.isEmpty ? 0 : chunks[safeChunkIdx].startIndex
                    let rangeEnd = chunks.isEmpty ? sr.episodes.count : chunks[safeChunkIdx].endIndex
                    let basePairs = (rangeStart..<rangeEnd).map { idx in (idx, sr.episodes[idx]) }
                    let visiblePairs = reverseEpisodes ? Array(basePairs.reversed()) : basePairs

                    let localWatched = store.watchedEpisodes(for: item.progressKey)
                    let remoteWatched = Set(resumeProgress?.watchedEps ?? [])
                    let watchedSet = localWatched.union(remoteWatched)

                    HStack(spacing: 14) {
                        Text("选集（\(sr.displayName) · 共 \(sr.episodes.count) 集）")
                            .font(.system(size: 26, weight: .semibold))
                            .foregroundStyle(AppTheme.textPrimary)
                        Spacer()
                        if !episodeMetaMap.isEmpty {
                            Button(showDetailedEpisodes ? "网格视图" : "详细视图") {
                                showDetailedEpisodes.toggle()
                            }
                            .buttonStyle(FilterPillButtonStyle(selected: showDetailedEpisodes))
                        }
                        Button(reverseEpisodes ? "倒序" : "正序") {
                            reverseEpisodes.toggle()
                        }
                        .buttonStyle(FilterPillButtonStyle(selected: reverseEpisodes))
                    }
                    .padding(.top, 6)

                    if !chunks.isEmpty {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 12) {
                                ForEach(chunks) { chunk in
                                    Button(chunk.label) {
                                        selectedEpisodeChunk = chunk.id
                                    }
                                    .buttonStyle(FilterPillButtonStyle(selected: chunk.id == safeChunkIdx))
                                }
                            }
                            .padding(.vertical, 4)
                        }
                    }

                    if showDetailedEpisodes && !episodeMetaMap.isEmpty {
                        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 18), count: 2), spacing: 16) {
                            ForEach(visiblePairs, id: \.0) { epIdx, ep in
                                let epNum = max(1, PlaySourceResult.extractEpisodeNumber(ep.label) > 0 ? PlaySourceResult.extractEpisodeNumber(ep.label) : (epIdx + 1))
                                let isWatched = watchedSet.contains(epNum)
                                let isResumeEp = resumeProgress.map {
                                    ($0.source == sr.source || userLockedSource) &&
                                    PlaySourceResult.findMatchingEpisodeIndex(eps: sr.episodes, targetLabel: $0.epLabel, fallbackIdx: $0.epIndex) == epIdx
                                } ?? false
                                let meta = episodeMetaMap[epNum]
                                Button {
                                    let startPos = (resumeProgress?.source == sr.source && isResumeEp) ? (resumeProgress?.position ?? 0) : 0
                                    activePlayerLaunch = VodLaunchPayload(
                                        sourceIndex: selectedSourceIdx,
                                        episodeIndex: epIdx,
                                        startPosition: startPos
                                    )
                                } label: {
                                    VStack(alignment: .leading, spacing: 6) {
                                        HStack {
                                            Text(ep.label)
                                                .font(.system(size: 21, weight: .bold))
                                                .foregroundStyle(isResumeEp ? .white : AppTheme.accent)
                                            if isWatched {
                                                Image(systemName: "checkmark.circle.fill")
                                                    .foregroundStyle(AppTheme.accent)
                                            }
                                            Spacer()
                                            if let ad = meta?.airDate, !ad.isEmpty {
                                                Text(ad)
                                                    .font(.system(size: 16))
                                                    .foregroundStyle(AppTheme.textMuted)
                                            }
                                        }
                                        Text(meta?.displayTitle ?? ep.label)
                                            .font(.system(size: 20, weight: .medium))
                                            .foregroundStyle(.white)
                                            .lineLimit(1)
                                    }
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                }
                                .buttonStyle(FilterPillButtonStyle(selected: isResumeEp))
                            }
                        }
                    } else {
                        LazyVGrid(columns: episodeColumns, spacing: 18) {
                            ForEach(visiblePairs, id: \.0) { epIdx, ep in
                                let epNum = max(1, PlaySourceResult.extractEpisodeNumber(ep.label) > 0 ? PlaySourceResult.extractEpisodeNumber(ep.label) : (epIdx + 1))
                                let isWatched = watchedSet.contains(epNum)
                                let isResumeEp = resumeProgress.map {
                                    ($0.source == sr.source || userLockedSource) &&
                                    PlaySourceResult.findMatchingEpisodeIndex(eps: sr.episodes, targetLabel: $0.epLabel, fallbackIdx: $0.epIndex) == epIdx
                                } ?? false

                                Button {
                                    let startPos = (resumeProgress?.source == sr.source && isResumeEp) ? (resumeProgress?.position ?? 0) : 0
                                    activePlayerLaunch = VodLaunchPayload(
                                        sourceIndex: selectedSourceIdx,
                                        episodeIndex: epIdx,
                                        startPosition: startPos
                                    )
                                } label: {
                                    HStack(spacing: 6) {
                                        Text(ep.label).lineLimit(1)
                                        if isWatched {
                                            Image(systemName: "checkmark.circle.fill")
                                                .font(.system(size: 16))
                                                .foregroundStyle(isResumeEp ? .white : AppTheme.accent)
                                        }
                                    }
                                    .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(FilterPillButtonStyle(selected: isResumeEp))
                            }
                        }
                    }
                }
            } else if !isSearchingSources {
                VStack(spacing: 16) {
                    emptyStateView(icon: "play.slash", message: "暂未搜到可用播放线路，可点击「刷新线路」或「换词重试」", retry: nil)
                    if store.isLoggedIn {
                        Button("换关键词重试") {
                            manualKeywordInput = PlaySearchKeywordHelper.primaryKeyword(title: item.title, mediaType: item.mediaType)
                            showManualKeywordAlert = true
                        }
                        .buttonStyle(GlassActionButtonStyle())
                    }
                }
            }
        }
    }

    // MARK: - Actions

    private func loadAll(refreshSources: Bool) async {
        // Start SSE stream search immediately in parallel with metadata/progress requests.
        startStreamSearch(refresh: refreshSources)

        async let detailTask: MediaItem? = (!item.isSaved && !item.discoverKey.isEmpty)
            ? (try? await ApiClient.shared.fetchDiscoverDetail(kind: item.mediaType, id: item.discoverKey))
            : nil
        async let libraryTask: [MediaItem] = (!item.isSaved && store.isLoggedIn)
            ? await ApiClient.shared.fetchMyItemsCached()
            : []
        async let seriesTask = (try? await ApiClient.shared.fetchSeries(for: item)) ?? []
        async let progressTask = ApiClient.shared.fetchPlayProgress(key: item.progressKey)

        if !item.isSaved && store.isLoggedIn {
            let myItems = await libraryTask
            let itemNorm = PlaySearchKeywordHelper.normalizeTitleKey(item.title)
            let matchedSaved = myItems.first { saved in
                if !item.myItemId.isEmpty && saved.id == item.myItemId { return true }
                if !item.id.isEmpty && saved.id == item.id { return true }
                if item.bgmId > 0 && saved.bgmId == item.bgmId { return true }
                if item.tmdbId > 0 && saved.tmdbId == item.tmdbId { return true }
                return !itemNorm.isEmpty && saved.mediaType == item.mediaType && PlaySearchKeywordHelper.normalizeTitleKey(saved.title) == itemNorm
            }
            if let saved = matchedSaved {
                let prevCover = item.cover
                let prevSummary = item.summary
                let prevStudio = item.studio
                let prevDirectors = item.directors
                let prevActors = item.actors
                let prevScore = item.score
                item.id = saved.id
                item.isSaved = true
                item.status = saved.status
                item.watched = saved.watched
                if saved.total > 0 { item.total = saved.total }
                if item.cover.isEmpty { item.cover = saved.cover.isEmpty ? prevCover : saved.cover }
                if item.summary.isEmpty { item.summary = saved.summary.isEmpty ? prevSummary : saved.summary }
                if item.studio.isEmpty { item.studio = saved.studio.isEmpty ? prevStudio : saved.studio }
                if item.directors.isEmpty { item.directors = saved.directors.isEmpty ? prevDirectors : saved.directors }
                if item.actors.isEmpty { item.actors = saved.actors.isEmpty ? prevActors : saved.actors }
                if item.score == nil { item.score = saved.score ?? prevScore }
                if item.bgmId == 0 && saved.bgmId > 0 { item.bgmId = saved.bgmId }
                if item.tmdbId == 0 && saved.tmdbId > 0 {
                    item.tmdbId = saved.tmdbId
                    if item.tmdbType.isEmpty { item.tmdbType = saved.tmdbType }
                }
            }
        }

        if let detailed = await detailTask {
            if item.summary.isEmpty { item.summary = detailed.summary }
            if item.studio.isEmpty { item.studio = detailed.studio }
            if item.directors.isEmpty { item.directors = detailed.directors }
            if item.actors.isEmpty { item.actors = detailed.actors }
            if item.cover.isEmpty { item.cover = detailed.cover }
            if item.total == 0 { item.total = detailed.total }
            if item.score == nil { item.score = detailed.score }
            if item.bgmId == 0 && detailed.bgmId > 0 { item.bgmId = detailed.bgmId }
        }
        if item.cover.isEmpty {
            let probeProg = PlayProgress(
                key: item.progressKey,
                title: item.title,
                mediaType: item.mediaType,
                sourceId: item.sourceId,
                bgmId: item.bgmId,
                tmdbId: item.tmdbId,
                tmdbType: item.tmdbType
            )
            if let resolved = await ApiClient.shared.resolveProgressCover(for: probeProg) {
                if item.cover.isEmpty && !resolved.cover.isEmpty { item.cover = resolved.cover }
                if item.bgmId == 0 && resolved.bgmId > 0 { item.bgmId = resolved.bgmId }
                if item.tmdbId == 0 && resolved.tmdbId > 0 { item.tmdbId = resolved.tmdbId }
                if item.sourceId.isEmpty && !resolved.sourceId.isEmpty { item.sourceId = resolved.sourceId }
            }
        }
        if item.bgmId > 0 {
            let bgmId = item.bgmId
            Task {
                let meta = await ApiClient.shared.fetchEpisodeMetadata(bgmId: bgmId)
                if !meta.isEmpty { episodeMetaMap = meta }
            }
        }
        seriesRelations = await seriesTask
        let loadedProgress = await progressTask
        resumeProgress = loadedProgress
        if seasonItems.count > 1 && selectedSeasonNumber == nil {
            let resSeason = PlaySearchKeywordHelper.extractSeasonNumber(from: loadedProgress?.sourceTitle ?? "")
            let picked = (resSeason > 0 ? seasonItems.first(where: { $0.seasonNumber == resSeason }) : nil)
                ?? seasonItems.first(where: { $0.seasonNumber == 1 })
                ?? seasonItems.first
            if let picked = picked {
                selectedSeasonNumber = picked.seasonNumber
                if store.isLoggedIn && !userLockedSource {
                    let kw = PlaySearchKeywordHelper.seasonSearchKeyword(
                        baseTitle: item.title,
                        seasonNumber: picked.seasonNumber,
                        seasonTitle: picked.title
                    )
                    startStreamSearch(refresh: refreshSources, customKeyword: kw)
                }
            }
        }
        if !userLockedSource && !sources.isEmpty {
            selectedSourceIdx = PlaySourceResult.resolveSelectedSourceIndex(
                sources: sources,
                userLocked: userLockedSource,
                lockedKey: lockedSourceKey,
                resumeSource: loadedProgress?.source,
                currentIdx: selectedSourceIdx
            )
        }
        syncEpisodeChunkToResume()
    }

    private func syncEpisodeChunkToResume() {
        guard let sr = activeSource, sr.episodes.count > 48 else {
            selectedEpisodeChunk = 0
            return
        }
        if let rp = resumeProgress, rp.source == sr.source || userLockedSource {
            let epIdx = PlaySourceResult.findMatchingEpisodeIndex(
                eps: sr.episodes,
                targetLabel: rp.epLabel,
                fallbackIdx: rp.epIndex
            )
            selectedEpisodeChunk = PlaySourceResult.chunkIndex(forEpisodeIndex: epIdx, total: sr.episodes.count, chunkSize: 50)
        } else {
            let chunkCount = max(1, (sr.episodes.count + 49) / 50)
            selectedEpisodeChunk = max(0, min(selectedEpisodeChunk, chunkCount - 1))
        }
    }

    private func startStreamSearch(refresh: Bool, customKeyword: String? = nil) {
        streamTask?.cancel()
        sources = []
        isSearchingSources = true
        searchStatusText = "正在流式搜源..."

        let trimmedCustom = (customKeyword ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let candidates: [String] = !trimmedCustom.isEmpty
            ? [trimmedCustom]
            : PlaySearchKeywordHelper.searchCandidates(title: item.title, originalTitle: item.originalTitle, mediaType: item.mediaType)
        let mt = item.mediaType

        streamTask = Task {
            defer { isSearchingSources = false }
            var authFailed = false

            for (idx, cand) in candidates.enumerated() {
                if Task.isCancelled { return }
                searchStatusText = idx == 0 ? "正在流式搜源..." : "换词重试「\(cand)」..."
                var lastErr: String? = nil

                let stream = ApiClient.shared.streamPlaySources(kw: cand, mediaType: mt, refresh: refresh)
                for await ev in stream {
                    if Task.isCancelled { return }
                    switch ev {
                    case .start(let total, let cached):
                        searchStatusText = cached ? "已命中缓存线路" : (idx == 0 ? "正在并发搜源 (0/\(total))..." : "「\(cand)」并发搜源 (0/\(total))...")
                    case .batch(let batch, let completed, let total):
                        mergeSources(batch)
                        searchStatusText = "已找到 \(sources.count) 路 (\(completed)/\(max(total, completed)))"
                    case .progress(let completed, let total):
                        searchStatusText = "已找到 \(sources.count) 路 (\(completed)/\(max(total, completed)))"
                    case .complete:
                        break
                    case .error(let msg):
                        lastErr = msg
                        if msg.contains("登录") || msg.contains("401") { authFailed = true }
                    }
                }

                if Task.isCancelled { return }
                if authFailed {
                    searchStatusText = "搜源异常：\(lastErr ?? "请先登录")"
                    return
                }

                if sources.isEmpty {
                    let fallback = await ApiClient.shared.searchPlaySourcesFallback(kw: cand, mediaType: mt, refresh: refresh)
                    if Task.isCancelled { return }
                    if !fallback.isEmpty {
                        mergeSources(fallback)
                    }
                }

                if !sources.isEmpty {
                    searchStatusText = "共 \(sources.count) 路可用线路"
                    probeTopSources()
                    return
                }
            }

            if !Task.isCancelled {
                searchStatusText = "未找到可用线路（可点右侧手动换词）"
            }
        }
    }

    private func mergeSources(_ batch: [PlaySourceResult]) {
        guard !batch.isEmpty else { return }
        var map: [String: PlaySourceResult] = [:]
        for sr in sources { map[sr.uniqueKey] = sr }
        for sr in batch {
            if let old = map[sr.uniqueKey] {
                if sr.episodes.count >= old.episodes.count {
                    map[sr.uniqueKey] = sr
                }
            } else {
                map[sr.uniqueKey] = sr
            }
        }
        let sorted = Array(map.values).sorted(by: PlaySourceResult.compare)
        let nextIdx = PlaySourceResult.resolveSelectedSourceIndex(
            sources: sorted,
            userLocked: userLockedSource,
            lockedKey: lockedSourceKey,
            resumeSource: resumeProgress?.source,
            currentIdx: selectedSourceIdx
        )
        sources = sorted
        selectedSourceIdx = nextIdx
        syncEpisodeChunkToResume()
    }

    private func probeTopSources() {
        let candidates = Array(sources.prefix(6)).filter { !probedSourceKeys.contains($0.uniqueKey) && !$0.episodes.isEmpty }
        guard !candidates.isEmpty else { return }
        let coalescer = MainActorCoalescer<[String: StreamProbeInfo]>(
            minIntervalMs: 120,
            merge: { old, new in old.merging(new) { _, latest in latest } },
            apply: { merged in
                for (k, v) in merged {
                    sourceProbeMap[k] = v
                }
            }
        )
        for sr in candidates {
            probedSourceKeys.insert(sr.uniqueKey)
            guard let firstUrl = sr.episodes.first?.url, !firstUrl.isEmpty else { continue }
            let key = sr.uniqueKey
            Task {
                let info = await ApiClient.shared.probeStreamQuality(urlString: firstUrl)
                coalescer.submit([key: info])
            }
        }
    }

    private func startPrimaryPlayback() {
        guard let sr = activeSource, !sr.episodes.isEmpty else { return }
        var epIdx = 0
        var startPos: Double = 0
        if let rp = resumeProgress {
            epIdx = PlaySourceResult.findMatchingEpisodeIndex(eps: sr.episodes, targetLabel: rp.epLabel, fallbackIdx: rp.epIndex)
            if rp.source == sr.source && rp.position > 5 {
                startPos = rp.position
            }
        }
        activePlayerLaunch = VodLaunchPayload(sourceIndex: selectedSourceIdx, episodeIndex: epIdx, startPosition: startPos)
    }

    private func cycleCollectOrStatus() async {
        guard store.isLoggedIn else {
            showTransientStatus("请先到「账号与设置」登录账号")
            return
        }
        do {
            if !item.isSaved {
                let saved = try await ApiClient.shared.collectItem(item, status: "在追")
                item = saved
                showTransientStatus("已加入我的片单（在追）")
            } else {
                let curIdx = collectStatuses.firstIndex(of: item.status) ?? 0
                let nextStatus = collectStatuses[(curIdx + 1) % collectStatuses.count]
                let updated = try await ApiClient.shared.updateSavedItem(id: item.id, patch: ["status": nextStatus])
                item = updated
                showTransientStatus("状态已更新为：\(nextStatus)")
            }
        } catch {
            showTransientStatus("操作失败：\(error.localizedDescription)")
        }
    }

    private func incrementWatched() async {
        guard item.isSaved else { return }
        let nextWatched = item.total > 0 ? min(item.total, item.watched + 1) : (item.watched + 1)
        var patch: [String: Any] = ["watched": nextWatched]
        if item.total > 0 && nextWatched >= item.total {
            patch["status"] = "已看完"
        }
        do {
            item = try await ApiClient.shared.updateSavedItem(id: item.id, patch: patch)
            showTransientStatus("进度已更新至 \(item.watched)/\(item.total)")
        } catch {
            showTransientStatus("更新失败：\(error.localizedDescription)")
        }
    }

    private func showTransientStatus(_ msg: String) {
        statusMessage = msg
        Task {
            try? await Task.sleep(nanoseconds: 2_600_000_000)
            if statusMessage == msg { statusMessage = nil }
        }
    }
}

struct VodLaunchPayload: Identifiable {
    let id = UUID()
    let sourceIndex: Int
    let episodeIndex: Int
    let startPosition: Double
}
