import SwiftUI

enum DiscoverChannel: String, CaseIterable, Identifiable {
    case anime, movie, tv, short, calendar
    var id: String { rawValue }

    var title: String {
        switch self {
        case .anime: return "番剧"
        case .movie: return "电影"
        case .tv: return "剧集"
        case .short: return "短剧"
        case .calendar: return "日历"
        }
    }

    var subCollections: [(key: String, label: String)] {
        switch self {
        case .anime: return [("anime_hot", "年度热门"), ("anime_season", "当季新番"), ("anime_rank", "高分口碑"), ("anime_comedy", "喜剧"), ("anime_movie", "剧场版")]
        case .movie: return [("movie_latest", "最新热映"), ("movie_recent", "近期热门"), ("movie_score", "高分佳作"), ("movie_us", "欧美"), ("movie_jp", "日本")]
        case .tv: return [("tv_hot", "热播"), ("tv_domestic", "国产"), ("tv_us", "欧美"), ("tv_jp", "日剧"), ("tv_kr", "韩剧")]
        case .short: return [("short_live", "真人剧"), ("short_comic", "漫剧"), ("short_ai", "AI剧")]
        case .calendar: return []
        }
    }
}

struct PosterCardView: View {
    let item: MediaItem

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            ZStack(alignment: .top) {
                RemotePosterView(rawUrl: item.cover, cornerRadius: 12)
                HStack(spacing: 4) {
                    if let badge = item.cardBadgeText, !badge.isEmpty {
                        Text(badge)
                            .font(.system(size: 10, weight: .bold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2.5)
                            .background(Capsule().fill(AppTheme.accent.opacity(0.92)))
                    }
                    Spacer()
                    if let sc = item.displayScore {
                        Text(String(format: "%.1f", sc))
                            .font(.system(size: 10, weight: .bold))
                            .foregroundStyle(AppTheme.gold)
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2.5)
                            .background(Capsule().fill(Color.black.opacity(0.72)))
                    }
                }
                .padding(6)
            }

            Text(item.title.isEmpty ? "未命名" : item.title)
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(AppTheme.textPrimary)
                .lineLimit(1)

            Text(item.cardMetaText)
                .font(.system(size: 11))
                .foregroundStyle(AppTheme.textMuted)
                .lineLimit(1)
        }
    }
}

struct DiscoverHubView: View {
    @EnvironmentObject private var store: AppStore
    @State private var channel: DiscoverChannel = .anime
    @State private var activeCollection: String = "anime_hot"
    @State private var items: [MediaItem] = []
    @State private var nextStart: Int = 0
    @State private var totalCount: Int = 0
    @State private var isLoading: Bool = false
    @State private var hasMore: Bool = false
    @State private var errorMessage: String? = nil
    @State private var loadTask: Task<Void, Never>? = nil
    @State private var loadGeneration: Int = 0

    private let columns = [GridItem(.adaptive(minimum: 104, maximum: 150), spacing: 12)]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Picker("频道", selection: $channel) {
                        ForEach(DiscoverChannel.allCases) { ch in
                            Text(ch.title).tag(ch)
                        }
                    }
                    .pickerStyle(.segmented)
                    .padding(.horizontal, 16)
                    .onChange(of: channel) { next in
                        Haptics.selection()
                        if next != .calendar {
                            activeCollection = next.subCollections.first?.key ?? ""
                            triggerInitialLoad(refresh: false)
                        }
                    }

                    if channel == .calendar {
                        CalendarSectionView()
                    } else {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(channel.subCollections, id: \.key) { sub in
                                    Button(sub.label) {
                                        guard activeCollection != sub.key else { return }
                                        Haptics.selection()
                                        activeCollection = sub.key
                                        triggerInitialLoad(refresh: false)
                                    }
                                    .buttonStyle(MobilePillButtonStyle(selected: activeCollection == sub.key))
                                }
                            }
                            .padding(.horizontal, 16)
                        }

                        if let err = errorMessage, items.isEmpty {
                            mobileEmptyView(icon: "wifi.exclamationmark", message: "加载失败：\(err)") {
                                triggerInitialLoad(refresh: true)
                            }
                        } else if isLoading && items.isEmpty {
                            ProgressView("正在加载...")
                                .tint(AppTheme.accent)
                                .frame(maxWidth: .infinity, minHeight: 220)
                        } else {
                            LazyVGrid(columns: columns, spacing: 16) {
                                ForEach(Array(items.enumerated()), id: \.element.id) { idx, item in
                                    NavigationLink(value: item) {
                                        PosterCardView(item: item)
                                    }
                                    .buttonStyle(.plain)
                                    .onAppear {
                                        if idx >= items.count - 9 && hasMore && !isLoading {
                                            let gen = loadGeneration
                                            Task { await loadMore(refresh: false, generation: gen) }
                                        }
                                    }
                                }
                            }
                            .padding(.horizontal, 16)

                            if hasMore {
                                ProgressView()
                                    .tint(AppTheme.accent)
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 16)
                            }
                        }
                    }
                }
                .padding(.top, 10)
                .padding(.bottom, 24)
            }
            .refreshable {
                if channel != .calendar {
                    triggerInitialLoad(refresh: true)
                }
            }
            .background(AppTheme.bgGradient.ignoresSafeArea())
            .navigationTitle("发现")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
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
            if items.isEmpty && channel != .calendar {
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
        defer { if generation == loadGeneration { isLoading = false } }
        do {
            let page = try await ApiClient.shared.fetchDiscoverList(collection: col, start: start, count: 30, refresh: refresh)
            guard !Task.isCancelled, generation == loadGeneration, col == activeCollection else { return }
            var seen = Set(items.map { $0.discoverKey })
            for m in page.items {
                let k = m.discoverKey
                if !k.isEmpty && seen.contains(k) { continue }
                if !k.isEmpty { seen.insert(k) }
                items.append(m)
            }
            nextStart = start + page.items.count
            totalCount = page.total > 0 ? min(page.total, 300) : 300
            hasMore = !page.items.isEmpty && nextStart < totalCount && items.count < 300
            if autoChain && hasMore && items.count < 36 {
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

struct CalendarSectionView: View {
    @EnvironmentObject private var store: AppStore
    @State private var payload: CalendarPayload? = nil
    @State private var selectedWeekday: Int = 0
    @State private var onlyMine: Bool = false
    @State private var isLoading: Bool = false

    private let columns = [GridItem(.adaptive(minimum: 104, maximum: 150), spacing: 12)]

    private var filteredItems: [MediaItem] {
        guard let p = payload else { return [] }
        if selectedWeekday == -1 { return p.upcomingTmdb }
        guard let day = p.weekdays.first(where: { $0.weekday == selectedWeekday }) else { return [] }
        return onlyMine ? day.items.filter { $0.inMyList } : day.items
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let p = payload {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        if store.isLoggedIn {
                            Button(onlyMine ? "仅在追" : "全部") {
                                onlyMine.toggle()
                                Haptics.selection()
                            }
                            .buttonStyle(MobilePillButtonStyle(selected: onlyMine))
                        }
                        ForEach(p.weekdays) { day in
                            let cnt = onlyMine ? day.items.filter { $0.inMyList }.count : day.items.count
                            Button("\(day.label)(\(cnt))") {
                                selectedWeekday = day.weekday
                                Haptics.selection()
                            }
                            .buttonStyle(MobilePillButtonStyle(selected: selectedWeekday == day.weekday))
                        }
                        if !p.upcomingTmdb.isEmpty {
                            Button("待播(\(p.upcomingTmdb.count))") {
                                selectedWeekday = -1
                            }
                            .buttonStyle(MobilePillButtonStyle(selected: selectedWeekday == -1))
                        }
                    }
                    .padding(.horizontal, 16)
                }
            }

            if isLoading && payload == nil {
                ProgressView("加载放送日历...")
                    .tint(AppTheme.accent)
                    .frame(maxWidth: .infinity, minHeight: 200)
            } else if filteredItems.isEmpty {
                mobileEmptyView(icon: "calendar", message: "暂无放送内容", retry: nil)
            } else {
                LazyVGrid(columns: columns, spacing: 16) {
                    ForEach(filteredItems) { item in
                        NavigationLink(value: item) {
                            PosterCardView(item: item)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 16)
            }
        }
        .task {
            guard payload == nil else { return }
            isLoading = true
            defer { isLoading = false }
            if let p = try? await ApiClient.shared.fetchCalendar() {
                payload = p
                if selectedWeekday == 0 { selectedWeekday = p.todayWeekday }
            }
        }
    }
}

struct MyLibraryView: View {
    @EnvironmentObject private var store: AppStore
    @State private var mediaType: String = "anime"
    @State private var statusFilter: String = "全部"
    @State private var allItems: [MediaItem] = []
    @State private var isLoading: Bool = false
    @State private var hasLoadedOnce: Bool = false
    @State private var errorMessage: String? = nil

    private let categories: [(key: String, label: String)] = [("anime", "追番"), ("movie", "电影"), ("tv", "剧集"), ("short", "短剧")]
    private let statuses = ["全部", "在追", "想看", "已看完", "搁置"]
    private let columns = [GridItem(.adaptive(minimum: 104, maximum: 150), spacing: 12)]

    private var filteredItems: [MediaItem] {
        statusFilter == "全部" ? allItems : allItems.filter { $0.status == statusFilter }
    }

    var body: some View {
        NavigationStack {
            Group {
                if !store.isLoggedIn {
                    mobileEmptyView(icon: "person.crop.circle", message: "登录后即可同步个人云端片单") {
                        store.selectedTab = .settings
                    }
                } else {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 14) {
                            Picker("分类", selection: $mediaType) {
                                ForEach(categories, id: \.key) { cat in
                                    Text(cat.label).tag(cat.key)
                                }
                            }
                            .pickerStyle(.segmented)
                            .padding(.horizontal, 16)
                            .onChange(of: mediaType) { _ in
                                Haptics.selection()
                                statusFilter = "全部"
                                allItems = []
                                Task { await load(showSpinner: true) }
                            }

                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 8) {
                                    ForEach(statuses, id: \.self) { st in
                                        let cnt = st == "全部" ? allItems.count : allItems.filter { $0.status == st }.count
                                        Button("\(st)(\(cnt))") {
                                            statusFilter = st
                                            Haptics.selection()
                                        }
                                        .buttonStyle(MobilePillButtonStyle(selected: statusFilter == st))
                                    }
                                }
                                .padding(.horizontal, 16)
                            }

                            if isLoading && allItems.isEmpty {
                                ProgressView("同步云端片单...")
                                    .tint(AppTheme.accent)
                                    .frame(maxWidth: .infinity, minHeight: 200)
                            } else if let err = errorMessage, allItems.isEmpty {
                                mobileEmptyView(icon: "exclamationmark.triangle", message: "加载失败：\(err)") {
                                    Task { await load(showSpinner: true) }
                                }
                            } else if filteredItems.isEmpty {
                                mobileEmptyView(icon: "bookmark", message: "当前分类暂无作品", retry: nil)
                            } else {
                                LazyVGrid(columns: columns, spacing: 16) {
                                    ForEach(filteredItems) { item in
                                        NavigationLink(value: item) {
                                            PosterCardView(item: item)
                                        }
                                        .buttonStyle(.plain)
                                    }
                                }
                                .padding(.horizontal, 16)
                            }
                        }
                        .padding(.top, 10)
                        .padding(.bottom, 24)
                    }
                    .refreshable {
                        await load(showSpinner: false)
                    }
                }
            }
            .background(AppTheme.bgGradient.ignoresSafeArea())
            .navigationTitle("我的片单")
            .navigationDestination(for: MediaItem.self) { item in
                MediaDetailView(initialItem: item)
            }
        }
        .task(id: store.isLoggedIn) {
            if store.isLoggedIn {
                await load(showSpinner: !hasLoadedOnce)
                hasLoadedOnce = true
            }
        }
    }

    private func load(showSpinner: Bool) async {
        let reqType = mediaType
        let show = showSpinner || allItems.isEmpty
        if show { isLoading = true }
        errorMessage = nil
        defer { if show { isLoading = false } }
        do {
            let fetched = try await ApiClient.shared.fetchMyItems(mediaType: reqType)
            guard !Task.isCancelled, reqType == mediaType else { return }
            allItems = fetched
        } catch {
            if error is CancellationError || (error as? URLError)?.code == .cancelled { return }
            if allItems.isEmpty { errorMessage = error.localizedDescription }
        }
    }
}

struct SearchSheetView: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: AppStore

    @State private var query: String = ""
    @State private var channel: String = "anime"
    @State private var results: [MediaItem] = []
    @State private var isLoading: Bool = false
    @State private var hasSearched: Bool = false
    @State private var errorMessage: String? = nil
    @State private var searchTask: Task<Void, Never>? = nil
    @State private var searchGeneration: Int = 0

    private let channels: [(key: String, label: String)] = [("anime", "动漫"), ("movie", "电影"), ("tv", "剧集"), ("short", "短剧")]
    private let columns = [GridItem(.adaptive(minimum: 104, maximum: 150), spacing: 12)]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Picker("类型", selection: $channel) {
                        ForEach(channels, id: \.key) { ch in Text(ch.label).tag(ch.key) }
                    }
                    .pickerStyle(.segmented)
                    .padding(.horizontal, 16)
                    .onChange(of: channel) { _ in
                        if !query.trimmingCharacters(in: .whitespaces).isEmpty { triggerSearch() }
                    }

                    if !store.searchHistory.isEmpty && !hasSearched {
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                Text("最近搜索")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(AppTheme.textMuted)
                                Spacer()
                                Button("清空") { store.clearSearchHistory() }
                                    .font(.caption)
                                    .foregroundStyle(AppTheme.accent)
                            }
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 8) {
                                    ForEach(store.searchHistory, id: \.self) { hist in
                                        Button(hist) {
                                            query = hist
                                            triggerSearch()
                                        }
                                        .buttonStyle(MobilePillButtonStyle())
                                    }
                                }
                            }
                        }
                        .padding(.horizontal, 16)
                    }

                    if isLoading {
                        ProgressView("搜索中...")
                            .tint(AppTheme.accent)
                            .frame(maxWidth: .infinity, minHeight: 160)
                    } else if let err = errorMessage {
                        mobileEmptyView(icon: "exclamationmark.triangle", message: "搜索失败：\(err)", retry: nil)
                    } else if hasSearched && results.isEmpty {
                        mobileEmptyView(icon: "magnifyingglass", message: "未找到相关影视条目", retry: nil)
                    } else if !results.isEmpty {
                        LazyVGrid(columns: columns, spacing: 16) {
                            ForEach(results) { item in
                                NavigationLink(value: item) {
                                    PosterCardView(item: item)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.horizontal, 16)
                    }
                }
                .padding(.vertical, 10)
            }
            .background(AppTheme.bgGradient.ignoresSafeArea())
            .navigationTitle("搜索影视")
            .navigationBarTitleDisplayMode(.inline)
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "输入番剧 / 电影 / 剧集名称")
            .onSubmit(of: .search) { triggerSearch() }
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("关闭") { dismiss() }
                }
            }
            .navigationDestination(for: MediaItem.self) { item in
                MediaDetailView(initialItem: item)
            }
        }
    }

    private func triggerSearch() {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return }
        searchTask?.cancel()
        searchGeneration += 1
        let gen = searchGeneration
        let ch = channel
        store.recordSearchHistory(q)
        isLoading = true
        hasSearched = true
        errorMessage = nil
        searchTask = Task {
            defer { if gen == searchGeneration { isLoading = false } }
            do {
                let fetched = try await ApiClient.shared.searchMedia(keyword: q, mediaType: ch)
                guard !Task.isCancelled, gen == searchGeneration else { return }
                results = fetched
            } catch {
                if error is CancellationError || (error as? URLError)?.code == .cancelled { return }
                if gen == searchGeneration {
                    results = []
                    errorMessage = error.localizedDescription
                }
            }
        }
    }
}

@ViewBuilder
func mobileEmptyView(icon: String, message: String, retry: (() -> Void)?) -> some View {
    VStack(spacing: 14) {
        Image(systemName: icon)
            .font(.system(size: 40))
            .foregroundStyle(AppTheme.textMuted)
        Text(message)
            .font(.subheadline)
            .foregroundStyle(AppTheme.textMuted)
            .multilineTextAlignment(.center)
            .padding(.horizontal, 28)
        if let retry = retry {
            Button("重试 / 前往", action: retry)
                .buttonStyle(MobileActionButtonStyle(prominent: true))
        }
    }
    .frame(maxWidth: .infinity, minHeight: 220)
}
