import SwiftUI

struct HomeView: View {
    @EnvironmentObject private var store: AppStore

    @State private var heroItems: [MediaItem] = []
    @State private var heroIndex: Int = 0
    @State private var continueItems: [PlayProgress] = []
    @State private var allMyItems: [MediaItem] = []
    @State private var watchingItems: [MediaItem] = []
    @State private var todayItems: [MediaItem] = []
    @State private var hotMovies: [MediaItem] = []
    @State private var isLoading: Bool = false
    @State private var hasLoadedOnce: Bool = false
    @State private var coverResolveTask: Task<Void, Never>? = nil

    private var activeHero: MediaItem? {
        guard !heroItems.isEmpty else { return nil }
        return heroItems[heroIndex % heroItems.count]
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 38) {
                if let hero = activeHero {
                    heroBanner(hero)
                } else if isLoading {
                    loadingView("正在加载精选首页...")
                }

                if !continueItems.isEmpty {
                    continueWatchingShelf
                }

                if store.isLoggedIn && !watchingItems.isEmpty {
                    horizontalShelf(title: "我的在追", subtitle: "\(watchingItems.count) 部正在追", items: watchingItems)
                }

                if !todayItems.isEmpty {
                    horizontalShelf(title: "今日放送", subtitle: "当季新番更新", items: todayItems)
                }

                if !heroItems.isEmpty {
                    horizontalShelf(title: "热门番剧", subtitle: "年度高热度精选", items: Array(heroItems.prefix(16)))
                }

                if !hotMovies.isEmpty {
                    horizontalShelf(title: "热映电影", subtitle: "院线与高分佳作", items: Array(hotMovies.prefix(16)))
                }
            }
            .padding(.horizontal, 52)
            .padding(.vertical, 36)
        }
        .background(AppTheme.bgGradient.ignoresSafeArea())
        .navigationDestination(for: MediaItem.self) { item in
            MediaDetailView(initialItem: item)
        }
        .task {
            await loadHome(showSpinner: !hasLoadedOnce)
            hasLoadedOnce = true
        }
        .onChange(of: store.isLoggedIn) { _, _ in
            Task { await loadHome(showSpinner: false) }
        }
        .onReceive(NotificationCenter.default.publisher(for: .yunzhongPlaybackProgressUpdated)) { _ in
            Task { await refreshContinueAndWatching() }
        }
        .onDisappear {
            coverResolveTask?.cancel()
        }
    }

    // MARK: - Hero Spotlight

    private func heroBanner(_ item: MediaItem) -> some View {
        HStack(alignment: .center, spacing: 42) {
            RemotePosterView(rawUrl: item.cover, cornerRadius: 22)
                .frame(width: 240)
                .shadow(color: .black.opacity(0.5), radius: 26, y: 12)

            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 12) {
                    Text("精选推荐")
                        .font(.system(size: 18, weight: .bold))
                        .foregroundStyle(.black)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 5)
                        .background(Capsule().fill(AppTheme.accent))
                    if let sc = item.displayScore {
                        Text(String(format: "★ %.1f", sc))
                            .font(.system(size: 20, weight: .bold))
                            .foregroundStyle(AppTheme.gold)
                    }
                    if !item.airDate.isEmpty {
                        Text(item.airDate)
                            .font(.system(size: 20))
                            .foregroundStyle(AppTheme.textMuted)
                    }
                }

                Text(item.title.isEmpty ? "未命名作品" : item.title)
                    .font(.system(size: 46, weight: .bold))
                    .foregroundStyle(AppTheme.textPrimary)
                    .lineLimit(2)

                Text(item.summary.isEmpty ? "点击查看播放线路与详细简介，支持多源 SSE 实时搜源与云端续播。" : item.summary)
                    .font(.system(size: 22))
                    .foregroundStyle(AppTheme.textPrimary.opacity(0.84))
                    .lineLimit(3)
                    .lineSpacing(6)

                HStack(spacing: 18) {
                    NavigationLink(value: item) {
                        Label("立即查看", systemImage: "play.fill")
                    }
                    .buttonStyle(GlassActionButtonStyle(prominent: true))

                    if heroItems.count > 1 {
                        Button {
                            withAnimation(.easeInOut(duration: 0.25)) {
                                heroIndex = (heroIndex + 1) % min(heroItems.count, 8)
                            }
                        } label: {
                            Label("换一部", systemImage: "shuffle")
                        }
                        .buttonStyle(GlassActionButtonStyle())
                    }

                    Button {
                        Task { await loadHome(showSpinner: false) }
                    } label: {
                        Label("刷新", systemImage: "arrow.clockwise")
                    }
                    .buttonStyle(GlassActionButtonStyle())
                }
                .padding(.top, 6)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(36)
        .tvGlassSurface(cornerRadius: 28)
    }

    // MARK: - Continue Watching Shelf

    private var continueWatchingShelf: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text("继续观看")
                    .font(.system(size: 32, weight: .bold))
                    .foregroundStyle(AppTheme.textPrimary)
                Text("云端跨设备续播")
                    .font(.system(size: 20))
                    .foregroundStyle(AppTheme.textMuted)
            }

            let catalog = allMyItems + heroItems + hotMovies + todayItems
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 26) {
                    ForEach(continueItems.prefix(15)) { prog in
                        NavigationLink(value: prog.matchedMediaItem(from: catalog)) {
                            VStack(alignment: .leading, spacing: 10) {
                                ZStack(alignment: .bottom) {
                                    RemotePosterView(rawUrl: prog.cover, cornerRadius: 16)
                                        .frame(width: 220)

                                    VStack(spacing: 0) {
                                        Spacer()
                                        LinearGradient(
                                            colors: [.clear, .black.opacity(0.82)],
                                            startPoint: .top,
                                            endPoint: .bottom
                                        )
                                        .frame(height: 76)
                                        .overlay(alignment: .bottomLeading) {
                                            VStack(alignment: .leading, spacing: 6) {
                                                Text("\(prog.epLabel.isEmpty ? "第\(prog.epIndex + 1)集" : prog.epLabel) · \(prog.formattedPosition)")
                                                    .font(.system(size: 17, weight: .semibold))
                                                    .foregroundStyle(.white)
                                                    .lineLimit(1)
                                                GeometryReader { geo in
                                                    ZStack(alignment: .leading) {
                                                        Capsule().fill(Color.white.opacity(0.28))
                                                        Capsule()
                                                            .fill(AppTheme.accent)
                                                            .frame(width: geo.size.width * prog.progressRatio)
                                                    }
                                                }
                                                .frame(height: 6)
                                            }
                                            .padding(.horizontal, 12)
                                            .padding(.bottom, 10)
                                        }
                                    }
                                    .frame(width: 220)
                                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                                }

                                Text(prog.title.isEmpty ? prog.sourceTitle : prog.title)
                                    .font(.system(size: 21, weight: .semibold))
                                    .foregroundStyle(AppTheme.textPrimary)
                                    .lineLimit(1)
                                    .frame(width: 220, alignment: .leading)
                            }
                            .padding(12)
                            .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(AppTheme.surface))
                        }
                        .buttonStyle(.card)
                        .contextMenu {
                            Button(role: .destructive) {
                                let targetKey = prog.key
                                Task {
                                    let ok = await ApiClient.shared.deletePlayProgress(key: targetKey)
                                    if ok {
                                        withAnimation {
                                            continueItems.removeAll { $0.key == targetKey }
                                        }
                                    }
                                }
                            } label: {
                                Label("移除继续观看", systemImage: "trash")
                            }
                        }
                    }
                }
                .padding(.vertical, 8)
            }
        }
    }

    // MARK: - Generic Poster Shelf

    private func horizontalShelf(title: String, subtitle: String, items: [MediaItem]) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(title)
                    .font(.system(size: 32, weight: .bold))
                    .foregroundStyle(AppTheme.textPrimary)
                Text(subtitle)
                    .font(.system(size: 20))
                    .foregroundStyle(AppTheme.textMuted)
            }

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 26) {
                    ForEach(items) { item in
                        NavigationLink(value: item) {
                            PosterCardView(item: item)
                                .frame(width: 230)
                        }
                        .buttonStyle(.card)
                    }
                }
                .padding(.vertical, 8)
            }
        }
    }

    // MARK: - Data Loading

    private func loadHome(showSpinner: Bool) async {
        if showSpinner && heroItems.isEmpty { isLoading = true }
        defer { isLoading = false }

        async let animeTask = try? ApiClient.shared.fetchDiscoverList(collection: "anime_hot", start: 0, count: 20, refresh: false)
        async let movieTask = try? ApiClient.shared.fetchDiscoverList(collection: "movie_latest", start: 0, count: 18, refresh: false)
        async let calTask = try? ApiClient.shared.fetchCalendar()
        async let progTask = ApiClient.shared.fetchAllPlayProgress()
        async let myTask: [MediaItem] = store.isLoggedIn ? ((try? await ApiClient.shared.fetchMyItems(mediaType: "")) ?? []) : []

        if let animePage = await animeTask, !animePage.items.isEmpty {
            heroItems = animePage.items
        }
        if let moviePage = await movieTask, !moviePage.items.isEmpty {
            hotMovies = moviePage.items
        }
        if let cal = await calTask,
           let today = cal.weekdays.first(where: { $0.weekday == cal.todayWeekday }) {
            todayItems = Array(today.items.prefix(16))
        }
        let mine = await myTask
        allMyItems = mine
        watchingItems = mine.filter { $0.status == "在追" }
        let rawProgs = (await progTask).filter { $0.position > 5 || !$0.epLabel.isEmpty }
        applyAndResolveContinueItems(rawProgs)
    }

    private func refreshContinueAndWatching() async {
        guard store.isLoggedIn else {
            allMyItems = []
            watchingItems = []
            continueItems = []
            return
        }
        async let progTask = ApiClient.shared.fetchAllPlayProgress()
        async let myTask = ApiClient.shared.fetchMyItemsCached(forceRefresh: true)
        let mine = await myTask
        allMyItems = mine
        watchingItems = mine.filter { $0.status == "在追" }
        let rawProgs = (await progTask).filter { $0.position > 5 || !$0.epLabel.isEmpty }
        applyAndResolveContinueItems(rawProgs)
    }

    private func applyAndResolveContinueItems(_ rawProgs: [PlayProgress]) {
        let catalog = allMyItems + heroItems + hotMovies + todayItems
        let enriched = rawProgs.map { prog -> PlayProgress in
            var copy = prog.enriched(from: catalog)
            if copy.cover.isEmpty {
                let cached = ApiClient.shared.cachedProgressCover(for: copy)
                if !cached.isEmpty { copy.cover = cached }
            }
            return copy
        }
        continueItems = enriched
        coverResolveTask?.cancel()
        let missing = Array(enriched.prefix(10)).filter { $0.cover.isEmpty }
        guard !missing.isEmpty else { return }
        coverResolveTask = Task {
            for target in missing {
                if Task.isCancelled { break }
                if let resolved = await ApiClient.shared.resolveProgressCover(for: target), !resolved.cover.isEmpty {
                    if let idx = continueItems.firstIndex(where: { $0.key == target.key }) {
                        var updated = continueItems[idx]
                        if updated.cover.isEmpty { updated.cover = resolved.cover }
                        if updated.bgmId == 0 && resolved.bgmId > 0 { updated.bgmId = resolved.bgmId }
                        if updated.tmdbId == 0 && resolved.tmdbId > 0 { updated.tmdbId = resolved.tmdbId }
                        if updated.sourceId.isEmpty && !resolved.sourceId.isEmpty { updated.sourceId = resolved.sourceId }
                        continueItems[idx] = updated
                        if store.isLoggedIn && !updated.cover.isEmpty {
                            await ApiClient.shared.savePlayProgress(updated)
                        }
                    }
                }
            }
        }
    }
}
