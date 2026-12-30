import Foundation
import Combine

@MainActor
final class AppStore: ObservableObject {
    @Published var baseUrl: String
    @Published var username: String
    @Published var isLoggedIn: Bool
    @Published var skipIntroSeconds: Int
    @Published var skipOutroSeconds: Int
    @Published var smartSkipEnabled: Bool
    @Published var lanCastEnabled: Bool
    @Published var enableAdFilter: Bool
    @Published var autoScrobble: Bool
    @Published var danmakuEnabled: Bool
    @Published var danmakuOpacity: Double
    @Published var iptvSources: [IptvSource] = []
    @Published var activeIptvSourceId: String = ""
    @Published var iptvEpgUrl: String = ""
    @Published var iptvRules: IptvChannelRules = IptvChannelRules()
    @Published var subtitleStylePreset: String = "standard"
    @Published var minimalLiveMode: Bool = false
    @Published var tvFontScaleLevel: Int = 0
    @Published var iptvFavorites: Set<String> = []
    let lineHealth = IptvLineHealthTracker()
    @Published var recentIptvKeys: [String] = []
    @Published var searchHistory: [String] = []
    @Published var selectedMyCategory: String = "anime"
    @Published var savedAccounts: [SavedAccountProfile] = []
    @Published var epgCache: [String: [EpgProgram]] = [:]
    @Published var watchStats: WatchStatsSummary = WatchStatsSummary()

    private let prefs = UserDefaults.standard
    private let keySkipIntro = "tvos_skip_intro_global"
    private let keySkipOutro = "tvos_skip_outro_global"
    private let keySmartSkip = "tvos_smart_skip_v1"
    private let keyLanCast = "tvos_lan_cast_v1"
    private let keyAdFilter = "tvos_enable_ad_filter_v1"
    private let keyAutoScrobble = "tvos_auto_scrobble_v1"
    private let keyDanmakuEnabled = "tvos_danmaku_enabled_v1"
    private let keyDanmakuOpacity = "tvos_danmaku_opacity_v1"
    private let keyIptvSources = "tvos_iptv_sources_v1"
    private let keyIptvActive = "tvos_iptv_active_v1"
    private let keyIptvEpg = "tvos_iptv_epg_v1"
    private let keyIptvRules = "tvos_iptv_rules_v1"
    private let keySubStyle = "tvos_sub_style_v1"
    private let keyMinimalLive = "tvos_minimal_live_v1"
    private let keyTvFontScale = "tvos_font_scale_v1"
    private let keyIptvFavs = "tvos_iptv_favs_v1"
    private let keyIptvRecent = "tvos_iptv_recent_v1"
    private let keySearchHistory = "tvos_search_history_v1"
    private let keySavedAccounts = "tvos_saved_accounts_v1"
    private let keySkipOverrides = "tvos_skip_overrides_v1"
    private let keyWatchedEps = "tvos_watched_eps_v1"
    private let keyWatchBuckets = "tvos_watch_buckets_v1"
    private var skipOverrides: [String: ShowSkipConfig] = [:]
    private var watchedEpisodesMap: [String: Set<Int>] = [:]
    private var watchBuckets: [String: DailyWatchBucket] = [:]
    private var playlistCache: [String: [IptvChannel]] = [:]
    private var epgLoadedAt: Date = .distantPast
    private var authObserver: NSObjectProtocol? = nil

    init() {
        self.baseUrl = ApiClient.shared.baseUrl
        self.username = ApiClient.shared.savedUsername
        self.isLoggedIn = ApiClient.shared.isLoggedInHint
        self.skipIntroSeconds = prefs.integer(forKey: keySkipIntro)
        self.skipOutroSeconds = prefs.integer(forKey: keySkipOutro)
        self.smartSkipEnabled = prefs.object(forKey: keySmartSkip) == nil ? true : prefs.bool(forKey: keySmartSkip)
        self.lanCastEnabled = prefs.object(forKey: keyLanCast) == nil ? true : prefs.bool(forKey: keyLanCast)
        self.enableAdFilter = prefs.object(forKey: keyAdFilter) == nil ? true : prefs.bool(forKey: keyAdFilter)
        self.autoScrobble = prefs.object(forKey: keyAutoScrobble) == nil ? true : prefs.bool(forKey: keyAutoScrobble)
        self.danmakuEnabled = prefs.bool(forKey: keyDanmakuEnabled)
        let savedOp = prefs.double(forKey: keyDanmakuOpacity)
        self.danmakuOpacity = savedOp > 0.1 ? savedOp : 0.85
        self.activeIptvSourceId = prefs.string(forKey: keyIptvActive) ?? ""
        self.iptvEpgUrl = prefs.string(forKey: keyIptvEpg) ?? ""
        self.subtitleStylePreset = prefs.string(forKey: keySubStyle) ?? "standard"
        self.minimalLiveMode = prefs.bool(forKey: keyMinimalLive)
        self.tvFontScaleLevel = prefs.integer(forKey: keyTvFontScale)
        if let data = prefs.data(forKey: keyIptvRules),
           let decoded = try? JSONDecoder().decode(IptvChannelRules.self, from: data) {
            self.iptvRules = decoded
        }
        self.iptvFavorites = Set(prefs.stringArray(forKey: keyIptvFavs) ?? [])
        self.recentIptvKeys = prefs.stringArray(forKey: keyIptvRecent) ?? []
        self.searchHistory = prefs.stringArray(forKey: keySearchHistory) ?? []
        if let data = prefs.data(forKey: keyIptvSources),
           let decoded = try? JSONDecoder().decode([IptvSource].self, from: data) {
            self.iptvSources = decoded
        }
        if let data = prefs.data(forKey: keySavedAccounts),
           let decoded = try? JSONDecoder().decode([SavedAccountProfile].self, from: data) {
            self.savedAccounts = decoded
        }
        if let data = prefs.data(forKey: keySkipOverrides),
           let decoded = try? JSONDecoder().decode([String: ShowSkipConfig].self, from: data) {
            self.skipOverrides = decoded
        }
        if let data = prefs.data(forKey: keyWatchedEps),
           let decoded = try? JSONDecoder().decode([String: [Int]].self, from: data) {
            self.watchedEpisodesMap = decoded.mapValues { Set($0) }
        }
        if let data = prefs.data(forKey: keyWatchBuckets),
           let decoded = try? JSONDecoder().decode([String: DailyWatchBucket].self, from: data) {
            self.watchBuckets = decoded
            self.watchStats = WatchStatsHelper.summarize(buckets: decoded)
        } else {
            self.watchStats = WatchStatsHelper.summarize(buckets: [:])
        }
        authObserver = NotificationCenter.default.addObserver(
            forName: .yunzhongAuthSessionExpired,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor [weak self] in
                self?.refreshAuthState()
            }
        }
    }

    deinit {
        if let obs = authObserver {
            NotificationCenter.default.removeObserver(obs)
        }
    }

    func refreshAuthState() {
        baseUrl = ApiClient.shared.baseUrl
        username = ApiClient.shared.savedUsername
        isLoggedIn = ApiClient.shared.isLoggedInHint
    }

    func setSkipIntro(_ seconds: Int) {
        skipIntroSeconds = max(0, seconds)
        prefs.set(skipIntroSeconds, forKey: keySkipIntro)
    }

    func setSkipOutro(_ seconds: Int) {
        skipOutroSeconds = max(0, seconds)
        prefs.set(skipOutroSeconds, forKey: keySkipOutro)
    }

    func setSmartSkipEnabled(_ enabled: Bool) {
        smartSkipEnabled = enabled
        prefs.set(enabled, forKey: keySmartSkip)
    }

    func setLanCastEnabled(_ enabled: Bool) {
        lanCastEnabled = enabled
        prefs.set(enabled, forKey: keyLanCast)
        if enabled {
            LanCastServer.shared.start()
        } else {
            LanCastServer.shared.stop()
        }
    }

    func recordWatchDuration(seconds: Int, mediaType: String) {
        let clamped = max(0, min(600, seconds))
        guard clamped >= 5 else { return }
        let today = WatchStatsHelper.todayKey()
        var bucket = watchBuckets[today] ?? DailyWatchBucket(date: today)
        bucket.add(seconds: clamped, mediaType: mediaType)
        watchBuckets[today] = bucket
        watchStats = WatchStatsHelper.summarize(buckets: watchBuckets, today: today)
        if let data = try? JSONEncoder().encode(watchBuckets) {
            prefs.set(data, forKey: keyWatchBuckets)
        }
        if isLoggedIn {
            Task {
                if let remote = await ApiClient.shared.pingWatchStats(deltaSec: clamped, mediaType: mediaType) {
                    await MainActor.run {
                        self.watchStats = remote
                    }
                }
            }
        }
    }

    func refreshWatchStatsFromCloud() async {
        guard isLoggedIn else { return }
        if let remote = await ApiClient.shared.fetchWatchStats() {
            watchStats = remote
        }
    }

    func performSmartImport(input: String, customName: String = "") async -> (Bool, String) {
        let raw = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !raw.isEmpty else {
            return (false, "请输入链接或 JSON 内容")
        }
        let isHttpUrl = (raw.lowercased().hasPrefix("http://") || raw.lowercased().hasPrefix("https://")) && !raw.contains("\n")
        var content = raw
        let sourceUrl = isHttpUrl ? raw : ""
        if isHttpUrl {
            let urlKind = SmartImportHelper.detectKind(content: "", sourceUrl: raw)
            if urlKind == .epgXml {
                setIptvEpgUrl(raw)
                if isLoggedIn {
                    _ = try? await ApiClient.shared.syncIptvSources(sources: iptvSources, activeId: activeIptvSourceId, merge: true, epgUrl: raw)
                }
                return (true, "已智能配置 EPG 节目单")
            }
            if let fetched = try? await ApiClient.shared.fetchRawText(from: raw), !fetched.isEmpty {
                content = fetched
            }
        }
        let kind = SmartImportHelper.detectKind(content: content, sourceUrl: sourceUrl)
        switch kind {
        case .epgXml:
            if isHttpUrl {
                setIptvEpgUrl(raw)
                if isLoggedIn {
                    _ = try? await ApiClient.shared.syncIptvSources(sources: iptvSources, activeId: activeIptvSourceId, merge: true, epgUrl: raw)
                }
                return (true, "已智能配置 EPG 节目单")
            }
            return (false, "EPG 请提供可访问的 XML/GZ 链接")
        case .backupJson:
            guard let data = content.data(using: .utf8),
                  let parsed = SmartImportHelper.parseBackupConfig(data) else {
                return (false, "备份 JSON 中未找到有效直播源或 EPG 配置")
            }
            for src in parsed.iptvSources {
                addOrUpdateLocalIptv(id: nil, name: src.name, url: src.url, userAgent: src.userAgent, referer: src.referer)
            }
            if let epg = parsed.epgUrl, !epg.isEmpty {
                setIptvEpgUrl(epg)
            }
            if isLoggedIn {
                _ = try? await ApiClient.shared.syncIptvSources(sources: iptvSources, activeId: activeIptvSourceId, merge: true, epgUrl: iptvEpgUrl)
            }
            return (true, "已恢复 \(parsed.iptvSources.count) 个直播源配置")
        case .iptvPlaylist:
            guard isHttpUrl else {
                return (false, "请粘贴 M3U/TXT 订阅链接以便保存与同步")
            }
            let srcName = customName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                ? "智能导入直播源"
                : customName.trimmingCharacters(in: .whitespacesAndNewlines)
            addOrUpdateLocalIptv(id: nil, name: srcName, url: raw)
            if isLoggedIn {
                _ = try? await ApiClient.shared.syncIptvSources(sources: iptvSources, activeId: activeIptvSourceId, merge: true, epgUrl: iptvEpgUrl)
            }
            return (true, "已智能导入直播源「\(srcName)」")
        case .unknown:
            return (false, "未能识别内容类型，请检查链接或 JSON 格式")
        }
    }

    func setEnableAdFilter(_ value: Bool) {
        enableAdFilter = value
        prefs.set(value, forKey: keyAdFilter)
    }

    func setAutoScrobble(_ value: Bool) {
        autoScrobble = value
        prefs.set(value, forKey: keyAutoScrobble)
    }

    func setDanmakuEnabled(_ value: Bool) {
        danmakuEnabled = value
        prefs.set(value, forKey: keyDanmakuEnabled)
    }

    func setDanmakuOpacity(_ value: Double) {
        danmakuOpacity = max(0.3, min(1.0, value))
        prefs.set(danmakuOpacity, forKey: keyDanmakuOpacity)
    }

    func setIptvEpgUrl(_ url: String) {
        let trimmed = url.trimmingCharacters(in: .whitespacesAndNewlines)
        iptvEpgUrl = trimmed
        prefs.set(trimmed, forKey: keyIptvEpg)
        epgLoadedAt = .distantPast
    }

    func effectiveSkipConfig(for key: String) -> ShowSkipConfig {
        if let ov = skipOverrides[key] {
            return ov
        }
        return ShowSkipConfig(skipIntro: skipIntroSeconds, skipOutro: skipOutroSeconds)
    }

    func hasSkipOverride(for key: String) -> Bool {
        return skipOverrides[key] != nil
    }

    func setShowSkipOverride(for key: String, intro: Int? = nil, outro: Int? = nil) {
        guard !key.isEmpty else { return }
        var cur = skipOverrides[key] ?? ShowSkipConfig(skipIntro: skipIntroSeconds, skipOutro: skipOutroSeconds)
        if let i = intro { cur.skipIntro = max(0, min(600, i)) }
        if let o = outro { cur.skipOutro = max(0, min(600, o)) }
        skipOverrides[key] = cur
        if let data = try? JSONEncoder().encode(skipOverrides) {
            prefs.set(data, forKey: keySkipOverrides)
        }
    }

    func clearShowSkipOverride(for key: String) {
        skipOverrides.removeValue(forKey: key)
        if let data = try? JSONEncoder().encode(skipOverrides) {
            prefs.set(data, forKey: keySkipOverrides)
        }
    }

    func watchedEpisodes(for key: String) -> Set<Int> {
        return watchedEpisodesMap[key] ?? []
    }

    func markEpisodeWatched(key: String, epNumber: Int) {
        guard !key.isEmpty, epNumber > 0 else { return }
        var set = watchedEpisodesMap[key] ?? []
        set.insert(epNumber)
        watchedEpisodesMap[key] = set
        let encodable = watchedEpisodesMap.mapValues { Array($0).sorted() }
        if let data = try? JSONEncoder().encode(encodable) {
            prefs.set(data, forKey: keyWatchedEps)
        }
    }

    func recordRecentIptvChannel(_ channel: IptvChannel) {
        let key = channel.favKey
        var next = [key]
        for k in recentIptvKeys where k != key {
            if next.count >= 24 { break }
            next.append(k)
        }
        recentIptvKeys = next
        prefs.set(next, forKey: keyIptvRecent)
    }

    func saveCurrentAccountProfile() {
        guard isLoggedIn, !username.isEmpty, let cookieData = ApiClient.shared.exportCurrentCookiesData() else { return }
        let profile = SavedAccountProfile(
            baseUrl: baseUrl,
            username: username,
            cookiesData: cookieData,
            updatedAt: Int64(Date().timeIntervalSince1970 * 1000)
        )
        savedAccounts.removeAll { $0.id == profile.id }
        savedAccounts.insert(profile, at: 0)
        if savedAccounts.count > 6 { savedAccounts = Array(savedAccounts.prefix(6)) }
        persistAccounts()
    }

    func switchToAccountProfile(_ profile: SavedAccountProfile) {
        ApiClient.shared.importAccountSession(baseUrl: profile.baseUrl, username: profile.username, cookiesData: profile.cookiesData)
        refreshAuthState()
    }

    func removeAccountProfile(id: String) {
        savedAccounts.removeAll { $0.id == id }
        persistAccounts()
    }

    private func persistAccounts() {
        if let data = try? JSONEncoder().encode(savedAccounts) {
            prefs.set(data, forKey: keySavedAccounts)
        }
    }

    func loadEpg(forceRefresh: Bool) async -> [String: [EpgProgram]] {
        guard isLoggedIn, !iptvEpgUrl.isEmpty else { return epgCache }
        if !forceRefresh && !epgCache.isEmpty && Date().timeIntervalSince(epgLoadedAt) < 900 {
            return epgCache
        }
        let fetched = await ApiClient.shared.fetchIptvEpg(epgUrl: iptvEpgUrl)
        if !fetched.isEmpty {
            epgCache = fetched
            epgLoadedAt = Date()
        }
        return epgCache
    }

    func currentAndNextProgram(for channelName: String) -> (current: EpgProgram?, next: EpgProgram?) {
        let key = EpgHelper.normalizeChannelKey(channelName)
        guard let list = epgCache[key], !list.isEmpty else { return (nil, nil) }
        let now = Date().timeIntervalSince1970
        for (i, prog) in list.enumerated() {
            if prog.isCurrent(at: now) {
                let nxt = (i + 1 < list.count) ? list[i + 1] : nil
                return (prog, nxt)
            }
        }
        let upcoming = list.first { $0.start > now }
        return (nil, upcoming)
    }

    func recordSearchHistory(_ query: String) {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard q.count >= 2 else { return }
        var next = [q]
        for item in searchHistory where item.caseInsensitiveCompare(q) != .orderedSame {
            if next.count >= 10 { break }
            next.append(item)
        }
        searchHistory = next
        prefs.set(next, forKey: keySearchHistory)
    }

    func clearSearchHistory() {
        searchHistory = []
        prefs.removeObject(forKey: keySearchHistory)
    }

    func toggleIptvFavorite(_ channel: IptvChannel) -> Bool {
        let key = channel.favKey
        let added: Bool
        if iptvFavorites.contains(key) {
            iptvFavorites.remove(key)
            added = false
        } else {
            iptvFavorites.insert(key)
            added = true
        }
        prefs.set(Array(iptvFavorites), forKey: keyIptvFavs)
        return added
    }

    static let mergedIptvSourceId = "__all__"

    func applyIptvSources(_ sources: [IptvSource], activeId: String, epgUrl: String? = nil) {
        iptvSources = sources
        if activeId == Self.mergedIptvSourceId && sources.count >= 2 {
            activeIptvSourceId = Self.mergedIptvSourceId
        } else if !activeId.isEmpty && sources.contains(where: { $0.id == activeId }) {
            activeIptvSourceId = activeId
        } else {
            activeIptvSourceId = sources.first?.id ?? ""
        }
        if let epg = epgUrl, !epg.isEmpty {
            iptvEpgUrl = epg
            prefs.set(epg, forKey: keyIptvEpg)
        }
        persistIptvLocal()
    }

    func activeIptvSource() -> IptvSource? {
        if activeIptvSourceId == Self.mergedIptvSourceId { return nil }
        if let found = iptvSources.first(where: { $0.id == activeIptvSourceId }) {
            return found
        }
        return iptvSources.first
    }

    func addOrUpdateLocalIptv(id: String?, name: String, url: String, userAgent: String = "", referer: String = "") {
        let trimmedName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedUrl = url.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedUa = userAgent
            .replacingOccurrences(of: "\r", with: " ")
            .replacingOccurrences(of: "\n", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedRef = referer
            .replacingOccurrences(of: "\r", with: "")
            .replacingOccurrences(of: "\n", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        if let id = id, let idx = iptvSources.firstIndex(where: { $0.id == id }) {
            iptvSources[idx].name = trimmedName.isEmpty ? "未命名直播源" : trimmedName
            iptvSources[idx].url = trimmedUrl
            iptvSources[idx].userAgent = trimmedUa
            iptvSources[idx].referer = trimmedRef
            iptvSources[idx].updatedAt = now
            activeIptvSourceId = id
        } else {
            let newId = String(UUID().uuidString.prefix(8)).lowercased()
            let src = IptvSource(
                id: newId,
                name: trimmedName.isEmpty ? "自定义直播源" : trimmedName,
                url: trimmedUrl,
                userAgent: trimmedUa,
                referer: trimmedRef,
                updatedAt: now
            )
            iptvSources.append(src)
            activeIptvSourceId = newId
        }
        persistIptvLocal()
    }

    func deleteLocalIptv(id: String) {
        iptvSources.removeAll { $0.id == id }
        if activeIptvSourceId == id {
            activeIptvSourceId = iptvSources.first?.id ?? ""
        }
        persistIptvLocal()
    }

    var tvFontScale: CGFloat {
        switch tvFontScaleLevel {
        case 1: return 1.12
        case 2: return 1.24
        default: return 1.0
        }
    }

    func setSubtitleStylePreset(_ preset: String) {
        subtitleStylePreset = preset
        prefs.set(preset, forKey: keySubStyle)
    }

    func setMinimalLiveMode(_ enabled: Bool) {
        minimalLiveMode = enabled
        prefs.set(enabled, forKey: keyMinimalLive)
    }

    func setTvFontScaleLevel(_ level: Int) {
        tvFontScaleLevel = max(0, min(2, level))
        prefs.set(tvFontScaleLevel, forKey: keyTvFontScale)
    }

    func saveIptvRules(_ rules: IptvChannelRules) async {
        iptvRules = rules
        if let data = try? JSONEncoder().encode(rules) {
            prefs.set(data, forKey: keyIptvRules)
        }
        if isLoggedIn {
            _ = try? await ApiClient.shared.syncIptvSources(
                sources: iptvSources,
                activeId: activeIptvSourceId,
                merge: true,
                epgUrl: iptvEpgUrl,
                rules: rules
            )
        }
    }

    func syncIptvFromCloud() async {
        guard isLoggedIn else { return }
        do {
            let cloud = try await ApiClient.shared.fetchIptvSources()
            if !cloud.rules.isEmpty {
                iptvRules = cloud.rules
                if let data = try? JSONEncoder().encode(cloud.rules) {
                    prefs.set(data, forKey: keyIptvRules)
                }
            }
            let merged = IptvParser.mergeLocalWithCloud(cloud: cloud.sources, local: iptvSources)
            if merged.count > cloud.sources.count {
                let wantActive = !cloud.activeId.isEmpty ? cloud.activeId : activeIptvSourceId
                if let synced = try? await ApiClient.shared.syncIptvSources(sources: merged, activeId: wantActive, merge: false, epgUrl: cloud.epgUrl.isEmpty ? iptvEpgUrl : cloud.epgUrl, rules: iptvRules) {
                    applyIptvSources(synced.sources, activeId: synced.activeId, epgUrl: synced.epgUrl)
                    return
                }
            }
            applyIptvSources(merged, activeId: cloud.activeId, epgUrl: cloud.epgUrl)
        } catch {
            // Keep local list on transient failure
        }
    }

    func loadPlaylist(for source: IptvSource, forceRefresh: Bool) async throws -> [IptvChannel] {
        let cacheKey = "\(source.url)|\(source.userAgent)|\(source.referer)|\(source.name)"
        if !forceRefresh, let cached = playlistCache[cacheKey], !cached.isEmpty {
            return cached
        }
        let text = try await ApiClient.shared.fetchIptvPlaylistText(
            url: source.url,
            userAgent: source.userAgent,
            referer: source.referer
        )
        let channels = IptvParser.parse(text, defaultUserAgent: source.userAgent, defaultReferer: source.referer, sourceName: source.name)
        playlistCache[cacheKey] = channels
        return channels
    }

    func loadMergedPlaylists(forceRefresh: Bool) async throws -> [IptvChannel] {
        let sources = iptvSources
        guard !sources.isEmpty else { return [] }
        var lists: [[IptvChannel]] = []
        await withTaskGroup(of: [IptvChannel].self) { group in
            for src in sources {
                group.addTask { [weak self] in
                    guard let self = self else { return [] }
                    return (try? await self.loadPlaylist(for: src, forceRefresh: forceRefresh)) ?? []
                }
            }
            for await parsed in group where !parsed.isEmpty {
                lists.append(parsed)
            }
        }
        return IptvParser.mergePlaylists(lists)
    }

    func pastPrograms(for channelName: String, days: Int = 7) -> [EpgProgram] {
        let key = EpgHelper.normalizeChannelKey(channelName)
        guard let list = epgCache[key], !list.isEmpty else { return [] }
        let now = Date().timeIntervalSince1970
        let minStart = now - Double(max(1, days)) * 86400
        return list.filter { $0.start >= minStart && $0.start < now }.sorted { $0.start > $1.start }
    }

    func clearCaches() {
        ImageLoader.shared.clearCache()
        playlistCache.removeAll()
    }

    private func persistIptvLocal() {
        if let data = try? JSONEncoder().encode(iptvSources) {
            prefs.set(data, forKey: keyIptvSources)
        }
        prefs.set(activeIptvSourceId, forKey: keyIptvActive)
    }
}
