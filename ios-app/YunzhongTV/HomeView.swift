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
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    if let hero = activeHero {
                        heroCard(hero)
                            .padding(.horizontal, 16)
                    } else if isLoading {
                        ProgressView("正在加载首页...")
                            .tint(AppTheme.accent)
                            .frame(maxWidth: .infinity, minHeight: 180)
                    }

                    if !continueItems.isEmpty {
                        continueShelf
                    }

                    if store.isLoggedIn && !watchingItems.isEmpty {
                        posterShelf(title: "我的在追", items: watchingItems)
                    }

                    if !todayItems.isEmpty {
                        posterShelf(title: "今日放送", items: todayItems)
                    }

                    if !heroItems.isEmpty {
                        posterShelf(title: "热门番剧", items: Array(heroItems.prefix(16)))
                    }

                    if !hotMovies.isEmpty {
                        posterShelf(title: "热映电影", items: Array(hotMovies.prefix(16)))
                    }
                }
                .padding(.top, 12)
                .padding(.bottom, 24)
            }
            .refreshable {
                await loadHome(showSpinner: false)
            }
            .background(AppTheme.bgGradient.ignoresSafeArea())
            .navigationTitle("云中TV")
            .toolbar {
                ToolbarItemGroup(placement: .navigationBarTrailing) {
                    Button {
                        Haptics.selection()
                        store.showQrScannerSheet = true
                    } label: {
                        Image(systemName: "qrcode.viewfinder")
                    }
                    Button {
                        Haptics.selection()
                        store.showSearchSheet = true
                    } label: {
                        Image(systemName: "magnifyingglass")
                    }
                }
            }
            .navigationDestination(for: MediaItem.self) { item in
                MediaDetailView(initialItem: item)
            }
        }
        .task {
            await loadHome(showSpinner: !hasLoadedOnce)
            hasLoadedOnce = true
        }
        .onChange(of: store.isLoggedIn) { _ in
            Task { await loadHome(showSpinner: false) }
        }
        .onReceive(NotificationCenter.default.publisher(for: .yunzhongPlaybackProgressUpdated)) { _ in
            Task { await refreshContinueAndWatching() }
        }
        .onDisappear {
            coverResolveTask?.cancel()
        }
    }

    private func heroCard(_ item: MediaItem) -> some View {
        HStack(spacing: 16) {
            RemotePosterView(rawUrl: item.cover, cornerRadius: 14)
                .frame(width: 108)
                .shadow(color: .black.opacity(0.4), radius: 12, y: 6)

            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    Text("精选")
                        .font(.system(size: 11, weight: .bold))
                        .foregroundStyle(.black)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(Capsule().fill(AppTheme.accent))
                    if let sc = item.displayScore {
                        Text(String(format: "★ %.1f", sc))
                            .font(.system(size: 12, weight: .bold))
                            .foregroundStyle(AppTheme.gold)
                    }
                }

                Text(item.title)
                    .font(.system(size: 19, weight: .bold))
                    .foregroundStyle(AppTheme.textPrimary)
                    .lineLimit(2)

                Text(item.summary.isEmpty ? "多源 SSE 极速搜源 · M3U8 智能去广告 · 云端跨端续播" : item.summary)
                    .font(.system(size: 12))
                    .foregroundStyle(AppTheme.textMuted)
                    .lineLimit(2)

                HStack(spacing: 10) {
                    NavigationLink(value: item) {
                        Label("立即观看", systemImage: "play.fill")
                            .font(.system(size: 13, weight: .bold))
                            .foregroundStyle(.black)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 7)
                            .background(Capsule().fill(AppTheme.accentGradient))
                    }
                    if heroItems.count > 1 {
                        Button {
                            Haptics.selection()
                            withAnimation { heroIndex = (heroIndex + 1) % min(heroItems.count, 8) }
                        } label: {
                            Image(systemName: "shuffle")
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(.white)
                                .padding(8)
                                .background(Circle().fill(AppTheme.surfaceSoft))
                        }
                    }
                }
            }
            Spacer(minLength: 0)
        }
        .padding(14)
        .iosGlassSurface(cornerRadius: 20)
    }

    private var continueShelf: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("继续观看")
                .font(.system(size: 19, weight: .bold))
                .foregroundStyle(AppTheme.textPrimary)
                .padding(.horizontal, 16)

            let catalog = allMyItems + heroItems + hotMovies + todayItems
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 12) {
                    ForEach(continueItems.prefix(15)) { prog in
                        NavigationLink(value: prog.matchedMediaItem(from: catalog)) {
                            VStack(alignment: .leading, spacing: 6) {
                                ZStack(alignment: .bottom) {
                                    RemotePosterView(rawUrl: prog.cover, cornerRadius: 12)
                                        .frame(width: 118)
                                    LinearGradient(colors: [.clear, .black.opacity(0.84)], startPoint: .top, endPoint: .bottom)
                                        .frame(height: 44)
                                        .overlay(alignment: .bottomLeading) {
                                            VStack(alignment: .leading, spacing: 4) {
                                                Text("\(prog.epLabel.isEmpty ? "第\(prog.epIndex + 1)集" : prog.epLabel)")
                                                    .font(.system(size: 10, weight: .semibold))
                                                    .foregroundStyle(.white)
                                                    .lineLimit(1)
                                                GeometryReader { geo in
                                                    ZStack(alignment: .leading) {
                                                        Capsule().fill(Color.white.opacity(0.3))
                                                        Capsule().fill(AppTheme.accent)
                                                            .frame(width: geo.size.width * prog.progressRatio)
                                                    }
                                                }
                                                .frame(height: 3.5)
                                            }
                                            .padding(.horizontal, 7)
                                            .padding(.bottom, 6)
                                        }
                                        .frame(width: 118)
                                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                }
                                Text(prog.title.isEmpty ? prog.sourceTitle : prog.title)
                                    .font(.system(size: 12, weight: .medium))
                                    .foregroundStyle(AppTheme.textPrimary)
                                    .lineLimit(1)
                                    .frame(width: 118, alignment: .leading)
                            }
                        }
                        .buttonStyle(.plain)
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
                .padding(.horizontal, 16)
            }
        }
    }

    private func posterShelf(title: String, items: [MediaItem]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title)
                .font(.system(size: 19, weight: .bold))
                .foregroundStyle(AppTheme.textPrimary)
                .padding(.horizontal, 16)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 12) {
                    ForEach(items) { item in
                        NavigationLink(value: item) {
                            PosterCardView(item: item)
                                .frame(width: 118)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 16)
            }
        }
    }

    private func loadHome(showSpinner: Bool) async {
        if showSpinner && heroItems.isEmpty { isLoading = true }
        defer { isLoading = false }

        async let animeTask = try? ApiClient.shared.fetchDiscoverList(collection: "anime_hot", start: 0, count: 20, refresh: false)
        async let movieTask = try? ApiClient.shared.fetchDiscoverList(collection: "movie_latest", start: 0, count: 16, refresh: false)
        async let calTask = try? ApiClient.shared.fetchCalendar()
        async let progTask = ApiClient.shared.fetchAllPlayProgress()
        async let myTask: [MediaItem] = store.isLoggedIn ? ((try? await ApiClient.shared.fetchMyItems(mediaType: "")) ?? []) : []

        if let p = await animeTask, !p.items.isEmpty { heroItems = p.items }
        if let p = await movieTask, !p.items.isEmpty { hotMovies = p.items }
        if let cal = await calTask, let today = cal.weekdays.first(where: { $0.weekday == cal.todayWeekday }) {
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
