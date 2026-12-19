import Foundation
import Combine

@MainActor
final class AppStore: ObservableObject {
    @Published var baseUrl: String
    @Published var username: String
    @Published var isLoggedIn: Bool
    @Published var skipIntroSeconds: Int
    @Published var skipOutroSeconds: Int
    @Published var iptvSources: [IptvSource] = []
    @Published var activeIptvSourceId: String = ""
    @Published var iptvFavorites: Set<String> = []
    @Published var searchHistory: [String] = []
    @Published var selectedMyCategory: String = "anime"

    private let prefs = UserDefaults.standard
    private let keySkipIntro = "tvos_skip_intro_global"
    private let keySkipOutro = "tvos_skip_outro_global"
    private let keyIptvSources = "tvos_iptv_sources_v1"
    private let keyIptvActive = "tvos_iptv_active_v1"
    private let keyIptvFavs = "tvos_iptv_favs_v1"
    private let keySearchHistory = "tvos_search_history_v1"
    private var playlistCache: [String: [IptvChannel]] = [:]
    private var authObserver: NSObjectProtocol? = nil

    init() {
        self.baseUrl = ApiClient.shared.baseUrl
        self.username = ApiClient.shared.savedUsername
        self.isLoggedIn = ApiClient.shared.isLoggedInHint
        self.skipIntroSeconds = prefs.integer(forKey: keySkipIntro)
        self.skipOutroSeconds = prefs.integer(forKey: keySkipOutro)
        self.activeIptvSourceId = prefs.string(forKey: keyIptvActive) ?? ""
        self.iptvFavorites = Set(prefs.stringArray(forKey: keyIptvFavs) ?? [])
        self.searchHistory = prefs.stringArray(forKey: keySearchHistory) ?? []
        if let data = prefs.data(forKey: keyIptvSources),
           let decoded = try? JSONDecoder().decode([IptvSource].self, from: data) {
            self.iptvSources = decoded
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

    func applyIptvSources(_ sources: [IptvSource], activeId: String) {
        iptvSources = sources
        if !activeId.isEmpty && sources.contains(where: { $0.id == activeId }) {
            activeIptvSourceId = activeId
        } else {
            activeIptvSourceId = sources.first?.id ?? ""
        }
        persistIptvLocal()
    }

    func activeIptvSource() -> IptvSource? {
        if let found = iptvSources.first(where: { $0.id == activeIptvSourceId }) {
            return found
        }
        return iptvSources.first
    }

    func addOrUpdateLocalIptv(id: String?, name: String, url: String) {
        let trimmedName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedUrl = url.trimmingCharacters(in: .whitespacesAndNewlines)
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        if let id = id, let idx = iptvSources.firstIndex(where: { $0.id == id }) {
            iptvSources[idx].name = trimmedName.isEmpty ? "未命名直播源" : trimmedName
            iptvSources[idx].url = trimmedUrl
            iptvSources[idx].updatedAt = now
            activeIptvSourceId = id
        } else {
            let newId = String(UUID().uuidString.prefix(8)).lowercased()
            let src = IptvSource(id: newId, name: trimmedName.isEmpty ? "自定义直播源" : trimmedName, url: trimmedUrl, updatedAt: now)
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

    func syncIptvFromCloud() async {
        guard isLoggedIn else { return }
        do {
            let cloud = try await ApiClient.shared.fetchIptvSources()
            let merged = IptvParser.mergeLocalWithCloud(cloud: cloud.sources, local: iptvSources)
            if merged.count > cloud.sources.count {
                let wantActive = !cloud.activeId.isEmpty ? cloud.activeId : activeIptvSourceId
                if let synced = try? await ApiClient.shared.syncIptvSources(sources: merged, activeId: wantActive, merge: false) {
                    applyIptvSources(synced.sources, activeId: synced.activeId)
                    return
                }
            }
            applyIptvSources(merged, activeId: cloud.activeId)
        } catch {
            // Keep local list on transient failure
        }
    }

    func loadPlaylist(for source: IptvSource, forceRefresh: Bool) async throws -> [IptvChannel] {
        if !forceRefresh, let cached = playlistCache[source.url], !cached.isEmpty {
            return cached
        }
        let text = try await ApiClient.shared.fetchIptvPlaylistText(url: source.url)
        let channels = IptvParser.parse(text)
        playlistCache[source.url] = channels
        return channels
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
