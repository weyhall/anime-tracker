import SwiftUI

struct VodLaunchPayload: Identifiable {
    let id = UUID()
    let sourceIndex: Int
    let episodeIndex: Int
    let startPosition: Double
}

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
    @State private var searchStatusText: String = "正在搜索线路..."
    @State private var isSearchingSources: Bool = false
    @State private var streamTask: Task<Void, Never>? = nil
    @State private var probeTasks: [Task<Void, Never>] = []
    @State private var statusMessage: String? = nil
    @State private var hasLoadedInitial: Bool = false
    @State private var expandSummary: Bool = false
    @State private var selectedEpisodeChunk: Int = 0
    @State private var reverseEpisodes: Bool = false
    @State private var showDetailedEpisodes: Bool = false
    @State private var episodeMetaMap: [Int: EpisodeMeta] = [:]
    @State private var sourceProbeMap: [String: StreamProbeInfo] = [:]
    @State private var probedSourceKeys: Set<String> = []
    @State private var showManualKeywordAlert: Bool = false
    @State private var manualKeywordInput: String = ""

    private let episodeColumns = Array(repeating: GridItem(.flexible(), spacing: 10), count: 4)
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
            VStack(alignment: .leading, spacing: 20) {
                heroSection

                if let msg = statusMessage {
                    Text(msg)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(AppTheme.accent)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .iosGlassCapsule(selected: true)
                        .padding(.horizontal, 16)
                }

                if !nonSeasonRelations.isEmpty {
                    seriesSection
                }

                sourcesAndEpisodesSection
                    .padding(.horizontal, 16)
            }
            .padding(.top, 14)
            .padding(.bottom, 24)
        }
        .background(AppTheme.bgGradient.ignoresSafeArea())
        .navigationTitle(item.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                Button {
                    Task { await pushToTv() }
                } label: {
                    Image(systemName: "tv.and.mediabox")
                }
                .disabled(!store.isLoggedIn)
            }
        }
        .task {
            guard !hasLoadedInitial else { return }
            hasLoadedInitial = true
            await loadAll(refreshSources: false)
        }
        .onDisappear {
            streamTask?.cancel()
            probeTasks.forEach { $0.cancel() }
            probeTasks.removeAll()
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

    private var heroSection: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top, spacing: 14) {
                RemotePosterView(rawUrl: item.cover, cornerRadius: 14)
                    .frame(width: 118)
                    .shadow(color: .black.opacity(0.42), radius: 12, y: 6)

                VStack(alignment: .leading, spacing: 7) {
                    Text(item.title.isEmpty ? "未命名作品" : item.title)
                        .font(.system(size: 20, weight: .bold))
                        .foregroundStyle(AppTheme.textPrimary)
                        .lineLimit(2)

                    if !item.originalTitle.isEmpty && item.originalTitle != item.title {
                        Text(item.originalTitle)
                            .font(.system(size: 12))
                            .foregroundStyle(AppTheme.textMuted)
                            .lineLimit(1)
                    }

                    HStack(spacing: 8) {
                        if let sc = item.displayScore {
                            Text(String(format: "★ %.1f", sc))
                                .font(.system(size: 12, weight: .bold))
                                .foregroundStyle(AppTheme.gold)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(Capsule().fill(AppTheme.surfaceSoft))
                        }
                        if !item.airDate.isEmpty {
                            Text(item.airDate).font(.system(size: 12)).foregroundStyle(AppTheme.textMuted)
                        }
                        if item.total > 0 {
                            Text("共\(item.total)集").font(.system(size: 12)).foregroundStyle(AppTheme.textMuted)
                        }
                    }

                    if !item.studio.isEmpty {
                        Text("制作：\(item.studio)")
                            .font(.system(size: 12))
                            .foregroundStyle(AppTheme.textMuted)
                            .lineLimit(1)
                    }
                    if !item.directors.isEmpty {
                        Text("导演：\(item.directors)")
                            .font(.system(size: 12))
                            .foregroundStyle(AppTheme.textMuted)
                            .lineLimit(1)
                    }
                }
                Spacer(minLength: 0)
            }

            if !item.summary.isEmpty {
                Text(item.summary)
                    .font(.system(size: 13))
                    .foregroundStyle(AppTheme.textPrimary.opacity(0.84))
                    .lineLimit(expandSummary ? nil : 3)
                    .lineSpacing(4)
                    .onTapGesture {
                        withAnimation(.easeInOut(duration: 0.2)) { expandSummary.toggle() }
                    }
            }

            HStack(spacing: 10) {
                Button {
                    Haptics.light()
                    startPrimaryPlayback()
                } label: {
                    Label(primaryPlayButtonTitle, systemImage: "play.fill")
                        .lineLimit(1)
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(MobileActionButtonStyle(prominent: true))
                .disabled(sources.isEmpty)
            }

            HStack(spacing: 10) {
                Button {
                    Task { await cycleCollectOrStatus() }
                } label: {
                    Label(item.isSaved ? item.status : "收藏", systemImage: item.isSaved ? "checkmark.circle.fill" : "plus.circle")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(MobileActionButtonStyle())

                if item.isSaved && item.mediaType != "movie" {
                    Button {
                        Task { await incrementWatched() }
                    } label: {
                        Text("+1 (\(item.watched)/\(item.total))")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(MobileActionButtonStyle())
                }

                Button {
                    Task { await pushToTv() }
                } label: {
                    Label("推到电视", systemImage: "tv")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(MobileActionButtonStyle())
            }
        }
        .padding(16)
        .iosGlassSurface(cornerRadius: 20)
        .padding(.horizontal, 16)
    }

    private var primaryPlayButtonTitle: String {
        guard let sr = activeSource else {
            if !store.isLoggedIn { return "请先登录账号播放" }
            return isSearchingSources ? "正在搜源..." : "暂无播放源"
        }
        let seasonPrefix = activeSeason.map {
            PlaySearchKeywordHelper.seasonDisplayLabel(seasonNumber: $0.seasonNumber, fallbackTitle: $0.title) + " · "
        } ?? ""
        if let rp = resumeProgress, rp.source == sr.source || userLockedSource {
            let epIdx = PlaySourceResult.findMatchingEpisodeIndex(eps: sr.episodes, targetLabel: rp.epLabel, fallbackIdx: rp.epIndex)
            let label = sr.episodes.indices.contains(epIdx) ? sr.episodes[epIdx].label : "第\(epIdx + 1)集"
            return "继续播放 · \(seasonPrefix)\(label)"
        }
        return "立即播放 · \(seasonPrefix)\(sr.episodes.first?.label ?? "第1集")"
    }

    private var seriesSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("相关系列 / 分季")
                .font(.system(size: 17, weight: .bold))
                .foregroundStyle(AppTheme.textPrimary)
                .padding(.horizontal, 16)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 12) {
                    ForEach(nonSeasonRelations) { rel in
                        let card = VStack(alignment: .leading, spacing: 6) {
                            RemotePosterView(rawUrl: rel.cover, cornerRadius: 10)
                                .frame(width: 96)
                            Text(rel.title)
                                .font(.system(size: 12, weight: .semibold))
                                .foregroundStyle(AppTheme.textPrimary)
                                .lineLimit(1)
                                .frame(width: 96, alignment: .leading)
                            Text(rel.isCurrent ? "当前作品" : (!rel.relation.isEmpty ? rel.relation : rel.seasonLabel))
                                .font(.system(size: 10))
                                .foregroundStyle(rel.isCurrent ? AppTheme.accent : AppTheme.textMuted)
                                .lineLimit(1)
                        }
                        .padding(6)
                        .background(
                            RoundedRectangle(cornerRadius: 12)
                                .fill(AppTheme.surface)
                                .overlay(RoundedRectangle(cornerRadius: 12).stroke(rel.isCurrent ? AppTheme.accent : .clear, lineWidth: 1.5))
                        )

                        if rel.isCurrent {
                            card
                        } else {
                            NavigationLink(value: rel.toMediaItem()) { card }
                                .buttonStyle(.plain)
                        }
                    }
                }
                .padding(.horizontal, 16)
            }
        }
    }

    private var seasonSelectorBar: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("选择季数")
                    .font(.system(size: 17, weight: .bold))
                    .foregroundStyle(AppTheme.textPrimary)
                Text("共 \(seasonItems.count) 季")
                    .font(.system(size: 12))
                    .foregroundStyle(AppTheme.textMuted)
                Spacer()
            }
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 10) {
                    ForEach(seasonItems) { s in
                        let isSelected = selectedSeasonNumber == s.seasonNumber
                        let label = PlaySearchKeywordHelper.seasonDisplayLabel(seasonNumber: s.seasonNumber, fallbackTitle: s.title)
                        Button {
                            guard selectedSeasonNumber != s.seasonNumber else { return }
                            Haptics.selection()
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
                            HStack(spacing: 5) {
                                Text(label).font(.system(size: 13, weight: .semibold))
                                if s.eps > 0 {
                                    Text("\(s.eps)集")
                                        .font(.system(size: 10))
                                        .foregroundStyle(isSelected ? Color.white.opacity(0.88) : AppTheme.textMuted)
                                }
                            }
                        }
                        .buttonStyle(MobilePillButtonStyle(selected: isSelected))
                    }
                }
            }
        }
    }

    private var sourcesAndEpisodesSection: some View {
        VStack(alignment: .leading, spacing: 14) {
            if seasonItems.count > 1 {
                seasonSelectorBar
            }
            HStack {
                Text("播放线路")
                    .font(.system(size: 17, weight: .bold))
                    .foregroundStyle(AppTheme.textPrimary)
                Text(searchStatusText)
                    .font(.system(size: 12))
                    .foregroundStyle(AppTheme.textMuted)
                if isSearchingSources { ProgressView().scaleEffect(0.8).tint(AppTheme.accent) }
                Spacer()
                if store.isLoggedIn {
                    Button {
                        manualKeywordInput = PlaySearchKeywordHelper.primaryKeyword(title: item.title, mediaType: item.mediaType)
                        showManualKeywordAlert = true
                    } label: {
                        Text("换词")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(AppTheme.accent)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 5)
                            .background(Capsule().fill(AppTheme.surfaceSoft))
                    }
                    Button {
                        let kw = activeSeason.map {
                            PlaySearchKeywordHelper.seasonSearchKeyword(baseTitle: item.title, seasonNumber: $0.seasonNumber, seasonTitle: $0.title)
                        }
                        startStreamSearch(refresh: true, customKeyword: kw)
                    } label: {
                        Image(systemName: "arrow.clockwise")
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(AppTheme.accent)
                    }
                }
            }

            if !store.isLoggedIn {
                mobileEmptyView(icon: "lock.fill", message: "登录后可使用多源 SSE 流式搜源与高清去广告播放") {
                    store.selectedTab = .settings
                }
            } else if !sources.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 10) {
                    ForEach(Array(sources.enumerated()), id: \.element.id) { idx, sr in
                            let dupCount = sources.filter { $0.displayName == sr.displayName }.count
                            let sNum = dupCount > 1 ? PlaySearchKeywordHelper.extractSeasonNumber(from: sr.title) : 0
                            let probe = sourceProbeMap[sr.uniqueKey]
                            let q = probe?.qualityLabel ?? ""
                            let lat = (probe?.reachable == true && (probe?.latencyMs ?? 0) > 0)
                                ? (probe?.formattedLatency ?? "")
                                : sr.formattedLatency
                            let meta = [sNum > 0 ? "第\(sNum)季" : "", "\(sr.episodes.count)集", !q.isEmpty ? q : (sr.globalCdn ? "CDN" : ""), lat]
                                .filter { !$0.isEmpty }.joined(separator: "·")

                            Button {
                                Haptics.selection()
                                selectedSourceIdx = idx
                                userLockedSource = true
                                lockedSourceKey = sr.uniqueKey
                                syncEpisodeChunkToResume()
                            } label: {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(sr.displayName).font(.system(size: 13, weight: .semibold))
                                    Text(meta).font(.system(size: 10)).foregroundStyle(idx == selectedSourceIdx ? .white.opacity(0.9) : AppTheme.textMuted)
                                }
                            }
                            .buttonStyle(MobilePillButtonStyle(selected: idx == selectedSourceIdx))
                        }
                    }
                }

                if let sr = activeSource {
                    let chunks = sr.episodes.count > 48
                        ? PlaySourceResult.buildEpisodeChunks(total: sr.episodes.count, chunkSize: 50)
                        : []
                    let safeChunkIdx = chunks.isEmpty ? 0 : max(0, min(selectedEpisodeChunk, chunks.count - 1))
                    let start = chunks.isEmpty ? 0 : chunks[safeChunkIdx].startIndex
                    let end = chunks.isEmpty ? sr.episodes.count : chunks[safeChunkIdx].endIndex
                    let basePairs = (start..<end).map { ($0, sr.episodes[$0]) }
                    let visiblePairs = reverseEpisodes ? Array(basePairs.reversed()) : basePairs
                    let watchedSet = store.watchedEpisodes(for: item.progressKey).union(Set(resumeProgress?.watchedEps ?? []))

                    HStack(spacing: 10) {
                        Text("选集（共 \(sr.episodes.count) 集）")
                            .font(.system(size: 16, weight: .bold))
                            .foregroundStyle(AppTheme.textPrimary)
                        Spacer()
                        if !episodeMetaMap.isEmpty {
                            Button(showDetailedEpisodes ? "网格" : "详细") {
                                showDetailedEpisodes.toggle()
                                Haptics.selection()
                            }
                            .buttonStyle(MobilePillButtonStyle(selected: showDetailedEpisodes))
                        }
                        Button(reverseEpisodes ? "倒序" : "正序") {
                            reverseEpisodes.toggle()
                            Haptics.selection()
                        }
                        .buttonStyle(MobilePillButtonStyle(selected: reverseEpisodes))
                    }

                    if !chunks.isEmpty {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(chunks) { chunk in
                                    Button(chunk.label) {
                                        selectedEpisodeChunk = chunk.id
                                        Haptics.selection()
                                    }
                                    .buttonStyle(MobilePillButtonStyle(selected: chunk.id == safeChunkIdx))
                                }
                            }
                        }
                    }

                    if showDetailedEpisodes && !episodeMetaMap.isEmpty {
                        VStack(spacing: 8) {
                            ForEach(visiblePairs, id: \.0) { epIdx, ep in
                                let num = PlaySourceResult.extractEpisodeNumber(ep.label)
                                let epNum = num > 0 ? num : (epIdx + 1)
                                let isWatched = watchedSet.contains(epNum)
                                let isResumeEp = resumeProgress.map {
                                    ($0.source == sr.source || userLockedSource) &&
                                    PlaySourceResult.findMatchingEpisodeIndex(eps: sr.episodes, targetLabel: $0.epLabel, fallbackIdx: $0.epIndex) == epIdx
                                } ?? false
                                let meta = episodeMetaMap[epNum]
                                Button {
                                    let startPos = (resumeProgress?.source == sr.source && isResumeEp) ? (resumeProgress?.position ?? 0) : 0
                                    launchVodPlayer(sourceIndex: selectedSourceIdx, episodeIndex: epIdx, startPosition: startPos)
                                } label: {
                                    HStack {
                                        VStack(alignment: .leading, spacing: 3) {
                                            HStack(spacing: 6) {
                                                Text(ep.label).font(.system(size: 13, weight: .bold)).foregroundStyle(isResumeEp ? .white : AppTheme.accent)
                                                if isWatched {
                                                    Image(systemName: "checkmark.circle.fill").font(.system(size: 12)).foregroundStyle(AppTheme.accent)
                                                }
                                            }
                                            Text(meta?.displayTitle ?? ep.label)
                                                .font(.system(size: 13))
                                                .foregroundStyle(AppTheme.textPrimary)
                                                .lineLimit(1)
                                        }
                                        Spacer()
                                        if let ad = meta?.airDate, !ad.isEmpty {
                                            Text(ad).font(.system(size: 11)).foregroundStyle(AppTheme.textMuted)
                                        }
                                    }
                                    .padding(12)
                                    .background(RoundedRectangle(cornerRadius: 12).fill(isResumeEp ? AppTheme.accent.opacity(0.24) : AppTheme.surface))
                                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(isResumeEp ? AppTheme.accent : AppTheme.border, lineWidth: 1))
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    } else {
                        LazyVGrid(columns: episodeColumns, spacing: 10) {
                            ForEach(visiblePairs, id: \.0) { epIdx, ep in
                                let num = PlaySourceResult.extractEpisodeNumber(ep.label)
                                let epNum = num > 0 ? num : (epIdx + 1)
                                let isWatched = watchedSet.contains(epNum)
                                let isResumeEp = resumeProgress.map {
                                    ($0.source == sr.source || userLockedSource) &&
                                    PlaySourceResult.findMatchingEpisodeIndex(eps: sr.episodes, targetLabel: $0.epLabel, fallbackIdx: $0.epIndex) == epIdx
                                } ?? false
                                Button {
                                    Haptics.selection()
                                    let startPos = (resumeProgress?.source == sr.source && isResumeEp) ? (resumeProgress?.position ?? 0) : 0
                                    launchVodPlayer(sourceIndex: selectedSourceIdx, episodeIndex: epIdx, startPosition: startPos)
                                } label: {
                                    HStack(spacing: 4) {
                                        Text(ep.label).lineLimit(1)
                                        if isWatched {
                                            Image(systemName: "checkmark.circle.fill")
                                                .font(.system(size: 10))
                                                .foregroundStyle(isResumeEp ? .white : AppTheme.accent)
                                        }
                                    }
                                    .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(MobilePillButtonStyle(selected: isResumeEp))
                            }
                        }
                    }
                }
            } else if !isSearchingSources {
                VStack(spacing: 12) {
                    mobileEmptyView(icon: "play.slash", message: "暂未搜到可用播放线路") {
                        startStreamSearch(refresh: true)
                    }
                    Button("换关键词重试") {
                        manualKeywordInput = PlaySearchKeywordHelper.primaryKeyword(title: item.title, mediaType: item.mediaType)
                        showManualKeywordAlert = true
                    }
                    .buttonStyle(MobilePillButtonStyle())
                }
            }
        }
    }

    // MARK: - Actions

    private func loadAll(refreshSources: Bool) async {
        if store.isLoggedIn { startStreamSearch(refresh: refreshSources) }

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
        let loaded = await progressTask
        resumeProgress = loaded
        if seasonItems.count > 1 && selectedSeasonNumber == nil {
            let resSeason = PlaySearchKeywordHelper.extractSeasonNumber(from: loaded?.sourceTitle ?? "")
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
                resumeSource: loaded?.source,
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
            let epIdx = PlaySourceResult.findMatchingEpisodeIndex(eps: sr.episodes, targetLabel: rp.epLabel, fallbackIdx: rp.epIndex)
            selectedEpisodeChunk = PlaySourceResult.chunkIndex(forEpisodeIndex: epIdx, total: sr.episodes.count, chunkSize: 50)
        } else {
            let chunkCount = max(1, (sr.episodes.count + 49) / 50)
            selectedEpisodeChunk = max(0, min(selectedEpisodeChunk, chunkCount - 1))
        }
    }

    private func startStreamSearch(refresh: Bool, customKeyword: String? = nil) {
        guard store.isLoggedIn else { return }
        streamTask?.cancel()
        sources = []
        isSearchingSources = true
        searchStatusText = "流式搜源中..."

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
                searchStatusText = idx == 0 ? "流式搜源中..." : "换词重试「\(cand)」..."
                var lastErr: String? = nil

                for await ev in ApiClient.shared.streamPlaySources(kw: cand, mediaType: mt, refresh: refresh) {
                    if Task.isCancelled { return }
                    switch ev {
                    case .start(let total, let cached):
                        searchStatusText = cached ? "已命中缓存" : (idx == 0 ? "搜源中 (0/\(total))" : "「\(cand)」搜源中 (0/\(total))")
                    case .batch(let batch, let completed, let total):
                        mergeSources(batch)
                        searchStatusText = "\(sources.count) 路 (\(completed)/\(max(total, completed)))"
                    case .progress(let completed, let total):
                        searchStatusText = "\(sources.count) 路 (\(completed)/\(max(total, completed)))"
                    case .complete:
                        break
                    case .error(let msg):
                        lastErr = msg
                        if msg.contains("登录") || msg.contains("401") { authFailed = true }
                    }
                }

                if Task.isCancelled { return }
                if authFailed {
                    searchStatusText = lastErr ?? "请先登录账号后再搜索播放源"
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
                    searchStatusText = "共 \(sources.count) 路"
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
                if sr.episodes.count >= old.episodes.count { map[sr.uniqueKey] = sr }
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
        let candidates = Array(sources.prefix(3)).filter { !probedSourceKeys.contains($0.uniqueKey) && !$0.episodes.isEmpty }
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
            guard let urlStr = sr.episodes.first?.url, !urlStr.isEmpty else { continue }
            let key = sr.uniqueKey
            let task = Task {
                let info = await ApiClient.shared.probeStreamQuality(urlString: urlStr)
                guard !Task.isCancelled else { return }
                coalescer.submit([key: info])
            }
            probeTasks.append(task)
        }
    }

    private func prepareForPlaybackLaunch() {
        streamTask?.cancel()
        probeTasks.forEach { $0.cancel() }
        probeTasks.removeAll()
    }

    private func launchVodPlayer(sourceIndex: Int, episodeIndex: Int, startPosition: Double) {
        prepareForPlaybackLaunch()
        let currentItem = item
        let currentSources = sources
        PlayerPresentationManager.shared.present(initialLandscape: true, store: store) { closePlayer in
            VodPlayerView(
                mediaItem: currentItem,
                sources: currentSources,
                initialSourceIndex: sourceIndex,
                initialEpisodeIndex: episodeIndex,
                initialPosition: startPosition,
                onClose: closePlayer
            ) { finalSourceIdx, finalEpIdx, finalPos, finalDur in
                selectedSourceIdx = finalSourceIdx
                if sources.indices.contains(finalSourceIdx) {
                    userLockedSource = true
                    lockedSourceKey = sources[finalSourceIdx].uniqueKey
                    let sr = sources[finalSourceIdx]
                    let epLabel = sr.episodes.indices.contains(finalEpIdx) ? sr.episodes[finalEpIdx].label : ""
                    resumeProgress = PlayProgress(
                        key: item.progressKey,
                        title: item.title,
                        mediaType: item.mediaType,
                        cover: item.cover,
                        source: sr.source,
                        sourceName: sr.displayName,
                        sourceTitle: sr.title,
                        sourceId: item.sourceId,
                        bgmId: item.bgmId,
                        tmdbId: item.tmdbId,
                        tmdbType: item.tmdbType,
                        total: item.total,
                        epIndex: finalEpIdx,
                        epLabel: epLabel,
                        position: finalPos,
                        duration: finalDur,
                        watchedEps: Array(store.watchedEpisodes(for: item.progressKey)).sorted()
                    )
                    syncEpisodeChunkToResume()
                }
            }
        }
    }

    private func startPrimaryPlayback() {
        guard let sr = activeSource, !sr.episodes.isEmpty else { return }
        var epIdx = 0
        var startPos: Double = 0
        if let rp = resumeProgress {
            epIdx = PlaySourceResult.findMatchingEpisodeIndex(eps: sr.episodes, targetLabel: rp.epLabel, fallbackIdx: rp.epIndex)
            if rp.source == sr.source && rp.position > 5 { startPos = rp.position }
        }
        launchVodPlayer(sourceIndex: selectedSourceIdx, episodeIndex: epIdx, startPosition: startPos)
    }

    private func cycleCollectOrStatus() async {
        guard store.isLoggedIn else {
            showTransientStatus("请先到「我的」页登录账号")
            return
        }
        do {
            if !item.isSaved {
                item = try await ApiClient.shared.collectItem(item, status: "在追")
                Haptics.success()
                showTransientStatus("已加入片单（在追）")
            } else {
                let curIdx = collectStatuses.firstIndex(of: item.status) ?? 0
                let nextStatus = collectStatuses[(curIdx + 1) % collectStatuses.count]
                item = try await ApiClient.shared.updateSavedItem(id: item.id, patch: ["status": nextStatus])
                Haptics.selection()
                showTransientStatus("状态已更新：\(nextStatus)")
            }
        } catch {
            showTransientStatus("操作失败：\(error.localizedDescription)")
        }
    }

    private func incrementWatched() async {
        guard item.isSaved else { return }
        let nextWatched = item.total > 0 ? min(item.total, item.watched + 1) : (item.watched + 1)
        var patch: [String: Any] = ["watched": nextWatched]
        if item.total > 0 && nextWatched >= item.total { patch["status"] = "已看完" }
        do {
            item = try await ApiClient.shared.updateSavedItem(id: item.id, patch: patch)
            Haptics.success()
            showTransientStatus("进度已更新至 \(item.watched)/\(item.total)")
        } catch {
            showTransientStatus("更新失败：\(error.localizedDescription)")
        }
    }

    private func pushToTv() async {
        // 1. Try direct zero-latency LAN push to discovered/configured Apple TV first
        let lanOk = await LanCastClient.shared.pushMedia(item, manualHost: store.lanTvManualHost)
        if lanOk {
            Haptics.success()
            AppToastPresenter.shared.success("局域网秒推成功：《\(item.title)》")
            return
        }
        // 2. Seamlessly fall back to cloud relay push when logged in
        guard store.isLoggedIn else {
            AppToastPresenter.shared.warning("未发现局域网电视，请先登录账号使用云端推送")
            return
        }
        do {
            try await ApiClient.shared.pushMediaToTv(item)
            Haptics.success()
            AppToastPresenter.shared.success("已云端推送到电视：《\(item.title)》")
        } catch {
            AppToastPresenter.shared.error("推送失败：\(error.localizedDescription)")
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
