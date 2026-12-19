import SwiftUI

// MARK: - Shared Channel Definitions

enum DiscoverChannel: String, CaseIterable {
    case anime
    case movie
    case tv
    case short

    var title: String {
        switch self {
        case .anime: return "热门番剧"
        case .movie: return "热门电影"
        case .tv: return "热门剧集"
        case .short: return "热门短剧"
        }
    }

    var subCollections: [(key: String, label: String)] {
        switch self {
        case .anime:
            return [
                ("anime_hot", "年度热门"),
                ("anime_season", "当季新番"),
                ("anime_rank", "高分口碑"),
                ("anime_comedy", "喜剧推荐"),
                ("anime_movie", "剧场版")
            ]
        case .movie:
            return [
                ("movie_latest", "最新热映"),
                ("movie_recent", "近期热门"),
                ("movie_score", "高分佳作"),
                ("movie_us", "欧美大片"),
                ("movie_jp", "日本电影")
            ]
        case .tv:
            return [
                ("tv_hot", "综合热播"),
                ("tv_domestic", "国产剧"),
                ("tv_us", "欧美剧"),
                ("tv_jp", "日剧"),
                ("tv_kr", "韩剧")
            ]
        case .short:
            return [
                ("short_live", "真人剧"),
                ("short_comic", "漫剧"),
                ("short_ai", "AI剧")
            ]
        }
    }
}

// MARK: - Shared Poster Card

struct PosterCardView: View {
    let item: MediaItem

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ZStack(alignment: .top) {
                RemotePosterView(rawUrl: item.cover, cornerRadius: 16)

                HStack {
                    if let badge = item.cardBadgeText, !badge.isEmpty {
                        Text(badge)
                            .font(.system(size: 18, weight: .bold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 5)
                            .background(Capsule().fill(AppTheme.accent.opacity(0.9)))
                    }
                    Spacer()
                    if let sc = item.displayScore {
                        Text(String(format: "★ %.1f", sc))
                            .font(.system(size: 18, weight: .bold))
                            .foregroundStyle(AppTheme.gold)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 5)
                            .background(Capsule().fill(Color.black.opacity(0.72)))
                    }
                }
                .padding(12)
            }

            Text(item.title.isEmpty ? "未命名作品" : item.title)
                .font(.system(size: 24, weight: .semibold))
                .foregroundStyle(AppTheme.textPrimary)
                .lineLimit(2)
                .frame(maxWidth: .infinity, minHeight: 60, alignment: .topLeading)

            Text(item.cardMetaText)
                .font(.system(size: 20))
                .foregroundStyle(AppTheme.textMuted)
                .lineLimit(1)
        }
        .padding(12)
        .background(
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .fill(AppTheme.surface)
        )
    }
}

// MARK: - Discover View

struct DiscoverView: View {
    let channel: DiscoverChannel

    @State private var activeCollection: String = ""
    @State private var items: [MediaItem] = []
    @State private var nextStart: Int = 0
    @State private var totalCount: Int = 0
    @State private var isLoading: Bool = false
    @State private var hasMore: Bool = false
    @State private var errorMessage: String? = nil
    @State private var loadTask: Task<Void, Never>? = nil
    @State private var loadGeneration: Int = 0

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 30), count: 5)
    private let pageSize = 30
    private let maxItems = 300

    private var activeLabel: String {
        channel.subCollections.first(where: { $0.key == activeCollection })?.label
            ?? channel.subCollections.first?.label ?? ""
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                HStack(alignment: .center, spacing: 20) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("\(channel.title) · \(activeLabel)")
                            .font(.system(size: 40, weight: .bold))
                            .foregroundStyle(AppTheme.textPrimary)
                        if !items.isEmpty {
                            Text("已加载 \(items.count) 部 · 2:3 竖版海报")
                                .font(.system(size: 21))
                                .foregroundStyle(AppTheme.textMuted)
                        }
                    }
                    Spacer()
                    Button {
                        triggerInitialLoad(refresh: true)
                    } label: {
                        Label("刷新", systemImage: "arrow.clockwise")
                    }
                    .buttonStyle(GlassActionButtonStyle())
                }

                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 16) {
                        ForEach(channel.subCollections, id: \.key) { sub in
                            Button(sub.label) {
                                guard activeCollection != sub.key else { return }
                                activeCollection = sub.key
                                triggerInitialLoad(refresh: false)
                            }
                            .buttonStyle(FilterPillButtonStyle(selected: activeCollection == sub.key))
                        }
                    }
                    .padding(.vertical, 6)
                }

                if let err = errorMessage, items.isEmpty {
                    emptyStateView(icon: "wifi.exclamationmark", message: "加载失败：\(err)") {
                        triggerInitialLoad(refresh: true)
                    }
                } else if isLoading && items.isEmpty {
                    loadingView("正在加载 \(activeLabel)...")
                } else if items.isEmpty {
                    emptyStateView(icon: "tray", message: "暂无内容") {
                        triggerInitialLoad(refresh: true)
                    }
                } else {
                    LazyVGrid(columns: columns, spacing: 34) {
                        ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                            NavigationLink(value: item) {
                                PosterCardView(item: item)
                            }
                            .buttonStyle(.card)
                            .onAppear {
                                if index >= items.count - 10 && hasMore && !isLoading {
                                    let gen = loadGeneration
                                    Task { await loadMore(refresh: false, generation: gen) }
                                }
                            }
                        }
                    }

                    if hasMore {
                        HStack {
                            Spacer()
                            Button {
                                let gen = loadGeneration
                                Task { await loadMore(refresh: false, generation: gen) }
                            } label: {
                                Text(isLoading ? "加载中..." : "加载更多")
                            }
                            .buttonStyle(GlassActionButtonStyle())
                            .disabled(isLoading)
                            Spacer()
                        }
                        .padding(.top, 16)
                    }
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
            if activeCollection.isEmpty {
                activeCollection = channel.subCollections.first?.key ?? ""
                triggerInitialLoad(refresh: false)
            }
        }
    }

    private func triggerInitialLoad(refresh: Bool) {
        loadTask?.cancel()
        loadGeneration += 1
        let gen = loadGeneration
        items = []
        nextStart = 0
        totalCount = 0
        hasMore = true
        isLoading = false
        errorMessage = nil
        loadTask = Task {
            await loadMore(refresh: refresh, autoChain: true, generation: gen)
        }
    }

    private func loadMore(refresh: Bool, autoChain: Bool = false, generation: Int) async {
        guard generation == loadGeneration, !isLoading, hasMore else { return }
        isLoading = true
        let col = activeCollection
        let start = nextStart
        defer {
            if generation == loadGeneration {
                isLoading = false
            }
        }

        do {
            let page = try await ApiClient.shared.fetchDiscoverList(
                collection: col,
                start: start,
                count: pageSize,
                refresh: refresh
            )
            guard !Task.isCancelled, generation == loadGeneration, col == activeCollection else { return }
            var seen = Set(items.map { $0.discoverKey })
            for m in page.items {
                let k = m.discoverKey
                if !k.isEmpty && seen.contains(k) { continue }
                if !k.isEmpty { seen.insert(k) }
                items.append(m)
            }
            nextStart = start + page.items.count
            totalCount = page.total > 0 ? min(page.total, maxItems) : maxItems
            hasMore = !page.items.isEmpty && nextStart < totalCount && items.count < maxItems

            if autoChain && hasMore && items.count < 60 {
                isLoading = false
                await loadMore(refresh: false, autoChain: false, generation: generation)
            }
        } catch {
            if error is CancellationError || (error as? URLError)?.code == .cancelled { return }
            if generation == loadGeneration && items.isEmpty {
                errorMessage = error.localizedDescription
            }
        }
    }
}

// MARK: - Calendar View

struct CalendarView: View {
    @EnvironmentObject private var store: AppStore
    @State private var payload: CalendarPayload? = nil
    @State private var selectedWeekday: Int = 0
    @State private var onlyMine: Bool = false
    @State private var isLoading: Bool = false
    @State private var errorMessage: String? = nil

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 30), count: 5)

    private var filteredItems: [MediaItem] {
        guard let payload = payload else { return [] }
        if selectedWeekday == -1 { return payload.upcomingTmdb }
        guard let day = payload.weekdays.first(where: { $0.weekday == selectedWeekday }) else { return [] }
        return onlyMine ? day.items.filter { $0.inMyList } : day.items
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                HStack {
                    Text("放送日历")
                        .font(.system(size: 40, weight: .bold))
                        .foregroundStyle(AppTheme.textPrimary)
                    Spacer()
                    if store.isLoggedIn {
                        Button(onlyMine ? "显示全部" : "仅看我在追") {
                            onlyMine.toggle()
                        }
                        .buttonStyle(FilterPillButtonStyle(selected: onlyMine))
                    }
                    Button {
                        Task { await load() }
                    } label: {
                        Label("刷新", systemImage: "arrow.clockwise")
                    }
                    .buttonStyle(GlassActionButtonStyle())
                }

                if let payload = payload {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 14) {
                            ForEach(payload.weekdays) { day in
                                let cnt = onlyMine ? day.items.filter { $0.inMyList }.count : day.items.count
                                Button("\(day.label) (\(cnt))") {
                                    selectedWeekday = day.weekday
                                }
                                .buttonStyle(FilterPillButtonStyle(selected: selectedWeekday == day.weekday))
                            }
                            if !payload.upcomingTmdb.isEmpty {
                                Button("TMDB 待播 (\(payload.upcomingTmdb.count))") {
                                    selectedWeekday = -1
                                }
                                .buttonStyle(FilterPillButtonStyle(selected: selectedWeekday == -1))
                            }
                        }
                        .padding(.vertical, 6)
                    }
                }

                if isLoading && payload == nil {
                    loadingView("正在加载放送日历...")
                } else if let err = errorMessage, payload == nil {
                    emptyStateView(icon: "calendar.badge.exclamationmark", message: "加载失败：\(err)") {
                        Task { await load() }
                    }
                } else if filteredItems.isEmpty {
                    emptyStateView(icon: "calendar", message: onlyMine ? "这天暂无我在追的番剧" : "这天暂无放送数据", retry: nil)
                } else {
                    LazyVGrid(columns: columns, spacing: 34) {
                        ForEach(filteredItems) { item in
                            NavigationLink(value: item) {
                                PosterCardView(item: item)
                            }
                            .buttonStyle(.card)
                        }
                    }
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
            if payload == nil { await load() }
        }
    }

    private func load() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            let p = try await ApiClient.shared.fetchCalendar()
            payload = p
            if selectedWeekday == 0 {
                selectedWeekday = p.todayWeekday
            }
        } catch {
            if error is CancellationError || (error as? URLError)?.code == .cancelled { return }
            errorMessage = error.localizedDescription
        }
    }
}

// MARK: - Search View

struct SearchView: View {
    @EnvironmentObject private var store: AppStore
    @State private var query: String = ""
    @State private var channel: String = "anime"
    @State private var results: [MediaItem] = []
    @State private var isLoading: Bool = false
    @State private var hasSearched: Bool = false
    @State private var errorMessage: String? = nil
    @State private var searchTask: Task<Void, Never>? = nil
    @State private var searchGeneration: Int = 0

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 30), count: 5)
    private let channels: [(key: String, label: String)] = [
        ("anime", "动漫"),
        ("movie", "电影"),
        ("tv", "剧集"),
        ("short", "短剧")
    ]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                Text("搜索影视")
                    .font(.system(size: 40, weight: .bold))
                    .foregroundStyle(AppTheme.textPrimary)

                HStack(spacing: 18) {
                    TextField("输入番剧 / 电影 / 剧集 / 短剧名称", text: $query)
                        .submitLabel(.search)
                        .onSubmit {
                            triggerSearch()
                        }
                        .frame(maxWidth: 780)

                    Button {
                        triggerSearch()
                    } label: {
                        Label("搜索", systemImage: "magnifyingglass")
                    }
                    .buttonStyle(GlassActionButtonStyle(prominent: true))
                }

                HStack(spacing: 14) {
                    ForEach(channels, id: \.key) { ch in
                        Button(ch.label) {
                            channel = ch.key
                            if !query.trimmingCharacters(in: .whitespaces).isEmpty {
                                triggerSearch()
                            }
                        }
                        .buttonStyle(FilterPillButtonStyle(selected: channel == ch.key))
                    }
                }

                if !store.searchHistory.isEmpty {
                    VStack(alignment: .leading, spacing: 12) {
                        HStack {
                            Text("最近搜索")
                                .font(.system(size: 22, weight: .medium))
                                .foregroundStyle(AppTheme.textMuted)
                            Spacer()
                            Button("清空历史") {
                                store.clearSearchHistory()
                            }
                            .buttonStyle(FilterPillButtonStyle(selected: false))
                        }
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 14) {
                                ForEach(store.searchHistory, id: \.self) { hist in
                                    Button(hist) {
                                        query = hist
                                        triggerSearch()
                                    }
                                    .buttonStyle(FilterPillButtonStyle(selected: false))
                                }
                            }
                            .padding(.vertical, 4)
                        }
                    }
                }

                if isLoading {
                    loadingView("正在搜索「\(query)」...")
                } else if let err = errorMessage {
                    emptyStateView(icon: "exclamationmark.triangle", message: "搜索失败：\(err)", retry: nil)
                } else if hasSearched && results.isEmpty {
                    emptyStateView(icon: "magnifyingglass", message: "未找到相关影视条目", retry: nil)
                } else if !results.isEmpty {
                    LazyVGrid(columns: columns, spacing: 34) {
                        ForEach(results) { item in
                            NavigationLink(value: item) {
                                PosterCardView(item: item)
                            }
                            .buttonStyle(.card)
                        }
                    }
                }
            }
            .padding(.horizontal, 52)
            .padding(.vertical, 36)
        }
        .background(AppTheme.bgGradient.ignoresSafeArea())
        .navigationDestination(for: MediaItem.self) { item in
            MediaDetailView(initialItem: item)
        }
    }

    private func triggerSearch() {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return }
        searchTask?.cancel()
        searchGeneration += 1
        let gen = searchGeneration
        let targetChannel = channel
        store.recordSearchHistory(q)
        isLoading = true
        hasSearched = true
        errorMessage = nil
        searchTask = Task {
            await performSearch(keyword: q, mediaType: targetChannel, generation: gen)
        }
    }

    private func performSearch(keyword q: String, mediaType: String, generation: Int) async {
        defer {
            if generation == searchGeneration {
                isLoading = false
            }
        }
        do {
            let fetched = try await ApiClient.shared.searchMedia(keyword: q, mediaType: mediaType)
            guard !Task.isCancelled, generation == searchGeneration else { return }
            results = fetched
        } catch {
            if error is CancellationError || (error as? URLError)?.code == .cancelled { return }
            if generation == searchGeneration {
                results = []
                errorMessage = error.localizedDescription
            }
        }
    }
}

// MARK: - My Library View (Navigated from Settings)

struct MyLibraryView: View {
    @EnvironmentObject private var store: AppStore
    let initialMediaType: String
    @State private var mediaType: String
    @State private var hasLoadedOnce: Bool = false
    @State private var allItems: [MediaItem] = []
    @State private var statusFilter: String = "全部"
    @State private var isLoading: Bool = false
    @State private var errorMessage: String? = nil

    init(initialMediaType: String) {
        self.initialMediaType = initialMediaType
        _mediaType = State(initialValue: initialMediaType)
    }

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 30), count: 5)
    private let categories: [(key: String, label: String)] = [
        ("anime", "我的追番"),
        ("movie", "我的电影"),
        ("tv", "我的剧集"),
        ("short", "我的短剧")
    ]
    private let statuses = ["全部", "在追", "想看", "已看完", "搁置"]

    private var filteredItems: [MediaItem] {
        if statusFilter == "全部" { return allItems }
        return allItems.filter { $0.status == statusFilter }
    }

    private var pageTitle: String {
        categories.first(where: { $0.key == mediaType })?.label ?? "我的片单"
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                HStack {
                    Text(pageTitle)
                        .font(.system(size: 40, weight: .bold))
                        .foregroundStyle(AppTheme.textPrimary)
                    Spacer()
                    Button {
                        Task { await load(showSpinner: allItems.isEmpty) }
                    } label: {
                        Label("刷新", systemImage: "arrow.clockwise")
                    }
                    .buttonStyle(GlassActionButtonStyle())
                }

                // Category switcher
                HStack(spacing: 14) {
                    ForEach(categories, id: \.key) { cat in
                        Button(cat.label) {
                            guard mediaType != cat.key else { return }
                            mediaType = cat.key
                            statusFilter = "全部"
                            allItems = []
                            Task { await load(showSpinner: true) }
                        }
                        .buttonStyle(FilterPillButtonStyle(selected: mediaType == cat.key))
                    }
                }

                // Status switcher
                HStack(spacing: 14) {
                    ForEach(statuses, id: \.self) { st in
                        let cnt = st == "全部" ? allItems.count : allItems.filter { $0.status == st }.count
                        Button("\(st) (\(cnt))") {
                            statusFilter = st
                        }
                        .buttonStyle(FilterPillButtonStyle(selected: statusFilter == st))
                    }
                }

                if isLoading && allItems.isEmpty {
                    loadingView("正在同步云端片单...")
                } else if let err = errorMessage {
                    emptyStateView(icon: "exclamationmark.triangle", message: "加载失败：\(err)") {
                        Task { await load(showSpinner: true) }
                    }
                } else if filteredItems.isEmpty {
                    emptyStateView(icon: "bookmark", message: "当前分类暂无作品，可在发现或搜索中添加", retry: nil)
                } else {
                    LazyVGrid(columns: columns, spacing: 34) {
                        ForEach(filteredItems) { item in
                            NavigationLink(value: item) {
                                PosterCardView(item: item)
                            }
                            .buttonStyle(.card)
                        }
                    }
                }
            }
            .padding(.horizontal, 52)
            .padding(.vertical, 36)
        }
        .background(AppTheme.bgGradient.ignoresSafeArea())
        .task {
            await load(showSpinner: !hasLoadedOnce)
            hasLoadedOnce = true
        }
    }

    private func load(showSpinner: Bool) async {
        let requestedType = mediaType
        let shouldShowSpinner = showSpinner || allItems.isEmpty
        if shouldShowSpinner {
            isLoading = true
        }
        errorMessage = nil
        defer {
            if shouldShowSpinner {
                isLoading = false
            }
        }
        do {
            let fetched = try await ApiClient.shared.fetchMyItems(mediaType: requestedType)
            guard !Task.isCancelled, requestedType == mediaType else { return }
            allItems = fetched
        } catch {
            if error is CancellationError || (error as? URLError)?.code == .cancelled { return }
            if allItems.isEmpty {
                errorMessage = error.localizedDescription
            }
        }
    }
}

// MARK: - Shared Helpers

@ViewBuilder
func loadingView(_ text: String) -> some View {
    HStack(spacing: 18) {
        ProgressView()
            .tint(AppTheme.accent)
        Text(text)
            .font(.system(size: 26))
            .foregroundStyle(AppTheme.textMuted)
    }
    .frame(maxWidth: .infinity, minHeight: 260)
}

@ViewBuilder
func emptyStateView(icon: String, message: String, retry: (() -> Void)?) -> some View {
    VStack(spacing: 20) {
        Image(systemName: icon)
            .font(.system(size: 54))
            .foregroundStyle(AppTheme.textMuted)
        Text(message)
            .font(.system(size: 26))
            .foregroundStyle(AppTheme.textMuted)
            .multilineTextAlignment(.center)
        if let retry = retry {
            Button("重试", action: retry)
                .buttonStyle(GlassActionButtonStyle())
        }
    }
    .frame(maxWidth: .infinity, minHeight: 300)
}
