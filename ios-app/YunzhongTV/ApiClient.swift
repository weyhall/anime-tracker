import Foundation
import SwiftUI
import UIKit

extension Notification.Name {
    static let yunzhongAuthSessionExpired = Notification.Name("yunzhongAuthSessionExpired")
    static let yunzhongPlaybackProgressUpdated = Notification.Name("yunzhongPlaybackProgressUpdated")
}

private struct PersistedCookie: Codable {
    let name: String
    let value: String
    let domain: String
    let path: String
    let expiresTimestamp: TimeInterval?
    let isSecure: Bool
    let isHTTPOnly: Bool
}

enum ApiError: LocalizedError {
    case invalidURL
    case http(Int, String)
    case message(String)

    var errorDescription: String? {
        switch self {
        case .invalidURL: return "无效的服务器地址"
        case .http(let code, let msg): return msg.isEmpty ? "请求失败 (\(code))" : msg
        case .message(let msg): return msg
        }
    }
}

enum StreamSearchEvent {
    case start(totalSources: Int, cached: Bool)
    case batch(results: [PlaySourceResult], completed: Int, total: Int)
    case progress(completed: Int, total: Int)
    case complete(total: Int)
    case error(String)
}

final class ApiClient {
    static let shared = ApiClient()
    static let defaultBaseURL = "https://tv.1007.us.ci"

    private let prefs = UserDefaults.standard
    private let baseUrlKey = "server_url"
    private let usernameKey = "ios_api_username"
    private let cookiesKey = "ios_api_cookies_v2"
    private let progressCoverCacheKey = "yunzhong_progress_cover_cache_v1"
    private let session: URLSession
    private let cacheLock = NSLock()
    private var myItemsCache: [MediaItem]? = nil
    private var myItemsCachedAt: Date = .distantPast
    private var progressCoverCache: [String: String] = [:]

    private init() {
        let cfg = URLSessionConfiguration.default
        cfg.timeoutIntervalForRequest = 25
        cfg.timeoutIntervalForResource = 60
        cfg.httpCookieStorage = HTTPCookieStorage.shared
        cfg.httpCookieAcceptPolicy = .always
        cfg.httpShouldSetCookies = true
        self.session = URLSession(configuration: cfg)
        if let saved = prefs.dictionary(forKey: progressCoverCacheKey) as? [String: String] {
            self.progressCoverCache = saved
        }
        restoreCookies()
    }

    func invalidateLibraryCache() {
        cacheLock.lock()
        myItemsCache = nil
        myItemsCachedAt = .distantPast
        cacheLock.unlock()
    }

    private func coverCacheKeys(for prog: PlayProgress) -> [String] {
        var keys: [String] = []
        if !prog.key.isEmpty { keys.append("k:\(prog.key)") }
        let norm = PlaySearchKeywordHelper.normalizeTitleKey(prog.title.isEmpty ? prog.sourceTitle : prog.title)
        if !norm.isEmpty { keys.append("t:\(norm)") }
        return keys
    }

    func cachedProgressCover(for prog: PlayProgress) -> String {
        cacheLock.lock()
        defer { cacheLock.unlock() }
        for k in coverCacheKeys(for: prog) {
            if let hit = progressCoverCache[k], !hit.isEmpty { return hit }
        }
        return ""
    }

    func storeProgressCover(_ cover: String, for prog: PlayProgress) {
        let trimmed = cover.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        cacheLock.lock()
        for k in coverCacheKeys(for: prog) {
            progressCoverCache[k] = trimmed
        }
        if progressCoverCache.count > 400 {
            let keepKeys = Array(progressCoverCache.keys.prefix(300))
            var next: [String: String] = [:]
            for k in keepKeys { next[k] = progressCoverCache[k] }
            progressCoverCache = next
        }
        let snapshot = progressCoverCache
        cacheLock.unlock()
        prefs.set(snapshot, forKey: progressCoverCacheKey)
    }

    var baseUrl: String {
        get {
            var u = (prefs.string(forKey: baseUrlKey) ?? Self.defaultBaseURL).trimmingCharacters(in: .whitespacesAndNewlines)
            if u.isEmpty { u = Self.defaultBaseURL }
            if !u.lowercased().hasPrefix("http://") && !u.lowercased().hasPrefix("https://") {
                u = "https://" + u
            }
            while u.hasSuffix("/") { u.removeLast() }
            return u
        }
        set {
            var u = newValue.trimmingCharacters(in: .whitespacesAndNewlines)
            while u.hasSuffix("/") { u.removeLast() }
            if !u.isEmpty {
                if !u.lowercased().hasPrefix("http://") && !u.lowercased().hasPrefix("https://") {
                    u = "https://" + u
                }
                prefs.set(u, forKey: baseUrlKey)
            }
        }
    }

    var savedUsername: String {
        get { prefs.string(forKey: usernameKey) ?? "" }
        set {
            if newValue.isEmpty {
                prefs.removeObject(forKey: usernameKey)
            } else {
                prefs.set(newValue, forKey: usernameKey)
            }
        }
    }

    var isLoggedInHint: Bool { !savedUsername.isEmpty }

    func clearSession(notify: Bool = false) {
        savedUsername = ""
        invalidateLibraryCache()
        if let cookies = HTTPCookieStorage.shared.cookies {
            for c in cookies { HTTPCookieStorage.shared.deleteCookie(c) }
        }
        prefs.removeObject(forKey: cookiesKey)
        if notify {
            DispatchQueue.main.async {
                NotificationCenter.default.post(name: .yunzhongAuthSessionExpired, object: nil)
            }
        }
    }

    func exportCurrentCookiesData() -> Data? {
        guard let cookies = HTTPCookieStorage.shared.cookies else { return nil }
        let items = cookies.map { c in
            PersistedCookie(
                name: c.name,
                value: c.value,
                domain: c.domain,
                path: c.path,
                expiresTimestamp: c.expiresDate?.timeIntervalSince1970,
                isSecure: c.isSecure,
                isHTTPOnly: c.isHTTPOnly
            )
        }
        return try? JSONEncoder().encode(items)
    }

    func importAccountSession(baseUrl newBase: String, username: String, cookiesData: Data) {
        if !newBase.isEmpty { self.baseUrl = newBase }
        invalidateLibraryCache()
        if let cookies = HTTPCookieStorage.shared.cookies {
            for c in cookies { HTTPCookieStorage.shared.deleteCookie(c) }
        }
        prefs.set(cookiesData, forKey: cookiesKey)
        restoreCookies()
        savedUsername = username
    }

    private func persistCookies() {
        if let data = exportCurrentCookiesData() {
            prefs.set(data, forKey: cookiesKey)
        }
    }

    private func restoreCookies() {
        guard let data = prefs.data(forKey: cookiesKey),
              let items = try? JSONDecoder().decode([PersistedCookie].self, from: data) else {
            return
        }
        let now = Date()
        for item in items {
            if let exp = item.expiresTimestamp, Date(timeIntervalSince1970: exp) <= now {
                continue
            }
            var props: [HTTPCookiePropertyKey: Any] = [
                .name: item.name,
                .value: item.value,
                .domain: item.domain,
                .path: item.path
            ]
            if let exp = item.expiresTimestamp {
                props[.expires] = Date(timeIntervalSince1970: exp)
            }
            if item.isSecure {
                props[.secure] = "TRUE"
            }
            if item.isHTTPOnly {
                props[HTTPCookiePropertyKey("HttpOnly")] = "TRUE"
            }
            if let cookie = HTTPCookie(properties: props) {
                HTTPCookieStorage.shared.setCookie(cookie)
            }
        }
    }

    func resolveImageURL(_ raw: String) -> URL? {
        var u = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !u.isEmpty else { return nil }
        if u.hasPrefix("http://") { u = "https://" + u.dropFirst(7) }
        let base = baseUrl
        if u.hasPrefix("\(base)/api/img") { return URL(string: u) }
        if u.hasPrefix("/") { return URL(string: base + u) }
        let enc = urlEncode(u)
        return URL(string: "\(base)/api/img?u=\(enc)")
    }

    func cleanM3u8URL(for rawUrl: String) -> URL? {
        let trimmed = rawUrl.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              !trimmed.contains("/api/play/m3u8-clean"),
              trimmed.lowercased().contains(".m3u8") else {
            return URL(string: trimmed)
        }
        return URL(string: "\(baseUrl)/api/play/m3u8-clean?url=\(urlEncode(trimmed))")
    }

    private func urlEncode(_ value: String) -> String {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        return value.addingPercentEncoding(withAllowedCharacters: allowed) ?? value
    }

    private func executeJSON(method: String, path: String, body: [String: Any]? = nil, overrideBase: String? = nil) async throws -> [String: Any] {
        var base = (overrideBase ?? baseUrl).trimmingCharacters(in: .whitespacesAndNewlines)
        while base.hasSuffix("/") { base.removeLast() }
        guard let url = URL(string: base + path) else { throw ApiError.invalidURL }

        var req = URLRequest(url: url)
        req.httpMethod = method
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue("YunzhongTV-iOS/3.1", forHTTPHeaderField: "User-Agent")
        if let body = body {
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
            req.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        }

        let (data, response) = try await session.data(for: req)
        persistCookies()

        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]

        if status == 401 && path != "/api/login" && path != "/api/register" {
            clearSession(notify: true)
        }
        guard (200..<300).contains(status) else {
            let errText = jsonString(obj, "error", fallback: "请求失败 (\(status))")
            throw ApiError.http(status, errText)
        }
        return obj
    }

    // MARK: - Health & Account

    func checkHealth(serverUrl: String) async throws -> String {
        var base = serverUrl.trimmingCharacters(in: .whitespacesAndNewlines)
        if base.isEmpty { base = baseUrl }
        while base.hasSuffix("/") { base.removeLast() }
        let start = Date()
        let json = try await executeJSON(method: "GET", path: "/api/health", overrideBase: base)
        let ms = Int(Date().timeIntervalSince(start) * 1000)
        let storage = jsonString(json, "storage", fallback: "d1").uppercased()
        let r2 = jsonBool(json, "posterR2Bound")
        return "连接正常 · \(ms)ms · 存储 \(storage) · \(r2 ? "R2已挂载" : "R2未挂载")"
    }

    func login(serverUrl: String, username: String, password: String) async throws -> UserInfo {
        let trimmedBase = serverUrl.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmedBase.isEmpty { self.baseUrl = trimmedBase }
        let body: [String: Any] = [
            "username": username.trimmingCharacters(in: .whitespacesAndNewlines),
            "password": password
        ]
        let res = try await executeJSON(method: "POST", path: "/api/login", body: body)
        guard let user = UserInfo.fromDict(res["user"] as? [String: Any]) else {
            throw ApiError.message("登录响应缺少用户信息")
        }
        savedUsername = user.username
        persistCookies()
        return user
    }

    func register(serverUrl: String, username: String, password: String, inviteCode: String) async throws -> UserInfo {
        let trimmedBase = serverUrl.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmedBase.isEmpty { self.baseUrl = trimmedBase }
        var body: [String: Any] = [
            "username": username.trimmingCharacters(in: .whitespacesAndNewlines),
            "password": password
        ]
        let inv = inviteCode.trimmingCharacters(in: .whitespacesAndNewlines)
        if !inv.isEmpty { body["inviteCode"] = inv }
        let res = try await executeJSON(method: "POST", path: "/api/register", body: body)
        guard let user = UserInfo.fromDict(res["user"] as? [String: Any]) else {
            throw ApiError.message("注册响应缺少用户信息")
        }
        savedUsername = user.username
        persistCookies()
        return user
    }

    func logout() async {
        _ = try? await executeJSON(method: "POST", path: "/api/logout", body: [:])
        clearSession()
    }

    func changePassword(currentPassword: String, newPassword: String) async throws {
        let body: [String: Any] = [
            "currentPassword": currentPassword,
            "newPassword": newPassword
        ]
        _ = try await executeJSON(method: "POST", path: "/api/account/password", body: body)
    }

    // MARK: - Library / Discover / Calendar / Rankings / Search

    func fetchMyItems(mediaType: String) async throws -> [MediaItem] {
        let res = try await executeJSON(method: "GET", path: "/api/anime")
        guard let arr = res["items"] as? [[String: Any]] else { return [] }
        let all = arr.map { MediaItem.fromSavedDict($0) }
        cacheLock.lock()
        myItemsCache = all
        myItemsCachedAt = Date()
        cacheLock.unlock()
        return all.filter { mediaType.isEmpty || $0.mediaType == mediaType }
    }

    func fetchMyItemsCached(forceRefresh: Bool = false) async -> [MediaItem] {
        guard isLoggedInHint else { return [] }
        if !forceRefresh {
            cacheLock.lock()
            let hit = myItemsCache
            let age = Date().timeIntervalSince(myItemsCachedAt)
            cacheLock.unlock()
            if let hit = hit, age < 60 {
                return hit
            }
        }
        return (try? await fetchMyItems(mediaType: "")) ?? []
    }

    func resolveProgressCover(for prog: PlayProgress) async -> (cover: String, bgmId: Int64, tmdbId: Int64, sourceId: String)? {
        let cached = cachedProgressCover(for: prog)
        if !cached.isEmpty {
            return (cached, prog.bgmId, prog.tmdbId, prog.sourceId)
        }
        let detailKey: String = {
            if !prog.sourceId.isEmpty { return prog.sourceId }
            if prog.tmdbId > 0 {
                let k = (prog.tmdbType == "movie" || prog.mediaType == "movie") ? "movie" : "tv"
                return "tmdb:\(k):\(prog.tmdbId)"
            }
            if prog.bgmId > 0 { return String(prog.bgmId) }
            return ""
        }()
        if !detailKey.isEmpty,
           let detail = try? await fetchDiscoverDetail(kind: prog.mediaType.isEmpty ? "anime" : prog.mediaType, id: detailKey),
           !detail.cover.isEmpty {
            storeProgressCover(detail.cover, for: prog)
            return (detail.cover, detail.bgmId > 0 ? detail.bgmId : prog.bgmId, detail.tmdbId > 0 ? detail.tmdbId : prog.tmdbId, detail.discoverKey.isEmpty ? prog.sourceId : detail.discoverKey)
        }
        let rawTitle = prog.title.isEmpty ? prog.sourceTitle : prog.title
        let primaryKw = PlaySearchKeywordHelper.primaryKeyword(title: rawTitle, mediaType: prog.mediaType)
        guard !primaryKw.isEmpty else { return nil }
        var searchTypes = [prog.mediaType.isEmpty ? "anime" : prog.mediaType]
        if searchTypes[0] != "anime" { searchTypes.append("anime") }
        else { searchTypes.append("tv") }
        let targetNorm = PlaySearchKeywordHelper.normalizeTitleKey(rawTitle)
        for mt in searchTypes {
            guard let results = try? await searchMedia(keyword: primaryKw, mediaType: mt), !results.isEmpty else { continue }
            let picked = results.first(where: { !$0.cover.isEmpty && PlaySearchKeywordHelper.normalizeTitleKey($0.title) == targetNorm })
                ?? results.first(where: { !$0.cover.isEmpty && PlaySearchKeywordHelper.normalizeTitleKey($0.title).contains(PlaySearchKeywordHelper.normalizeTitleKey(primaryKw)) })
                ?? results.first(where: { !$0.cover.isEmpty })
            if let hit = picked {
                storeProgressCover(hit.cover, for: prog)
                return (hit.cover, hit.bgmId > 0 ? hit.bgmId : prog.bgmId, hit.tmdbId > 0 ? hit.tmdbId : prog.tmdbId, hit.discoverKey.isEmpty ? prog.sourceId : hit.discoverKey)
            }
        }
        return nil
    }

    func collectItem(_ base: MediaItem, status: String) async throws -> MediaItem {
        var body: [String: Any] = [
            "mediaType": base.mediaType,
            "title": base.title,
            "originalTitle": base.originalTitle,
            "status": status,
            "watched": 0,
            "total": base.total > 0 ? base.total : (base.mediaType == "movie" ? 1 : 12),
            "cover": base.cover,
            "airDate": base.airDate,
            "studio": base.studio,
            "directors": base.directors,
            "actors": base.actors,
            "summary": base.summary
        ]
        if base.bgmId > 0 { body["bgmId"] = base.bgmId }
        if base.tmdbId > 0 {
            body["tmdbId"] = base.tmdbId
            body["tmdbType"] = base.tmdbType.isEmpty ? (base.mediaType == "movie" ? "movie" : "tv") : base.tmdbType
        }
        if let sc = base.score {
            body[base.source == "tmdb" ? "tmdbScore" : "bgmScore"] = sc
        }
        let res = try await executeJSON(method: "POST", path: "/api/anime", body: body)
        guard let itemDict = res["item"] as? [String: Any] else { throw ApiError.message("收藏返回数据异常") }
        invalidateLibraryCache()
        return MediaItem.fromSavedDict(itemDict)
    }

    func updateSavedItem(id: String, patch: [String: Any]) async throws -> MediaItem {
        let res = try await executeJSON(method: "PATCH", path: "/api/anime/\(urlEncode(id))", body: patch)
        guard let itemDict = res["item"] as? [String: Any] else { throw ApiError.message("更新返回数据异常") }
        invalidateLibraryCache()
        return MediaItem.fromSavedDict(itemDict)
    }

    func deleteSavedItem(id: String) async throws {
        _ = try await executeJSON(method: "DELETE", path: "/api/anime/\(urlEncode(id))")
        invalidateLibraryCache()
    }

    func fetchDiscoverList(collection: String, start: Int, count: Int, refresh: Bool) async throws -> DiscoverPage {
        let path = "/api/discover/list?collection=\(urlEncode(collection))&start=\(start)&count=\(count)\(refresh ? "&refresh=1" : "")"
        let res = try await executeJSON(method: "GET", path: path)
        let mt = jsonString(res, "mediaType", fallback: "anime")
        let arr = res["items"] as? [[String: Any]] ?? []
        let items = arr.map { MediaItem.fromDiscoverDict($0, fallbackMediaType: mt) }
        return DiscoverPage(
            items: items,
            total: jsonInt(res, "total", fallback: items.count),
            start: jsonInt(res, "start", fallback: start),
            count: jsonInt(res, "count", fallback: count)
        )
    }

    func fetchDiscoverDetail(kind: String, id: String) async throws -> MediaItem {
        let path = "/api/discover/detail?kind=\(urlEncode(kind))&id=\(urlEncode(id))"
        let res = try await executeJSON(method: "GET", path: path)
        return MediaItem.fromDiscoverDict(res, fallbackMediaType: kind)
    }

    func fetchSeries(for item: MediaItem) async throws -> [SeriesRelation] {
        let qs: String
        if item.bgmId > 0 {
            qs = "bgmId=\(item.bgmId)&title=\(urlEncode(item.title))"
        } else if item.tmdbId > 0 {
            let tt = !item.tmdbType.isEmpty ? item.tmdbType : (item.mediaType == "movie" ? "movie" : "tv")
            qs = "tmdbId=\(item.tmdbId)&tmdbType=\(urlEncode(tt))&title=\(urlEncode(item.title))"
        } else if (item.mediaType == "short" || item.source == "vod") && !item.title.isEmpty {
            let dk = item.discoverKey
            qs = "mediaType=short&title=\(urlEncode(item.title))" + (!dk.isEmpty ? "&sourceId=\(urlEncode(dk))" : "")
        } else {
            return []
        }
        let res = try await executeJSON(method: "GET", path: "/api/series?\(qs)")
        let arr = res["relations"] as? [[String: Any]] ?? []
        return arr.compactMap { SeriesRelation.fromDict($0) }
    }

    func fetchCalendar() async throws -> CalendarPayload {
        let res = try await executeJSON(method: "GET", path: "/api/calendar")
        var payload = CalendarPayload(todayWeekday: jsonInt(res, "todayWeekday", fallback: 1))
        if let days = res["weekdays"] as? [[String: Any]] {
            for (i, d) in days.enumerated() {
                let itemsArr = d["items"] as? [[String: Any]] ?? []
                payload.weekdays.append(
                    CalendarDay(
                        weekday: jsonInt(d, "weekday", fallback: i + 1),
                        label: jsonString(d, "label"),
                        items: itemsArr.map { MediaItem.fromDiscoverDict($0, fallbackMediaType: "anime") }
                    )
                )
            }
        }
        if let tmdbArr = res["upcomingTmdb"] as? [[String: Any]] {
            for t in tmdbArr {
                var m = MediaItem()
                m.isSaved = true
                m.id = jsonString(t, "itemId")
                m.myItemId = m.id
                m.inMyList = true
                m.source = "tmdb"
                m.tmdbId = jsonInt64(t, "tmdbId")
                m.tmdbType = "tv"
                m.mediaType = jsonString(t, "mediaType", fallback: "anime")
                m.title = jsonString(t, "title")
                m.cover = jsonString(t, "cover")
                m.watched = jsonInt(t, "watched")
                m.total = jsonInt(t, "total")
                m.airDate = jsonString(t, "nextAirDate")
                let ns = jsonInt(t, "nextSeason", fallback: 1)
                let ne = jsonInt(t, "nextEpisode", fallback: 1)
                let epTag = String(format: "S%02dE%02d", ns, ne)
                let epName = jsonString(t, "nextName")
                m.scheduleText = "\(m.airDate) · \(epTag)\(epName.isEmpty ? "" : " \(epName)")"
                m.myStatus = epTag
                m.status = epTag
                payload.upcomingTmdb.append(m)
            }
        }
        return payload
    }

    func fetchRankings() async throws -> [RankingItem] {
        let res = try await executeJSON(method: "GET", path: "/api/rankings")
        let arr = res["items"] as? [[String: Any]] ?? []
        return arr.compactMap { RankingItem.fromDict($0) }
    }

    func searchMedia(keyword: String, mediaType: String) async throws -> [MediaItem] {
        let path = "/api/bgm/search?q=\(urlEncode(keyword))&mediaType=\(urlEncode(mediaType))"
        let res = try await executeJSON(method: "GET", path: path)
        let arr = res["results"] as? [[String: Any]] ?? []
        return arr.map { MediaItem.fromDiscoverDict($0, fallbackMediaType: mediaType) }
    }

    // MARK: - SSE Stream Search & Progress

    func streamPlaySources(kw: String, mediaType: String, refresh: Bool) -> AsyncStream<StreamSearchEvent> {
        AsyncStream { continuation in
            let task = Task {
                var path = "/api/play/search-stream?kw=\(self.urlEncode(kw))"
                if !mediaType.isEmpty { path += "&mediaType=\(self.urlEncode(mediaType))" }
                if refresh { path += "&refresh=1" }
                guard let url = URL(string: self.baseUrl + path) else {
                    continuation.yield(.error("无效的搜源地址"))
                    continuation.finish()
                    return
                }
                var req = URLRequest(url: url)
                req.cachePolicy = .reloadIgnoringLocalCacheData
                req.timeoutInterval = 35
                req.setValue("text/event-stream", forHTTPHeaderField: "Accept")
                req.setValue("YunzhongTV-iOS/3.0", forHTTPHeaderField: "User-Agent")

                var sentComplete = false
                var lastTotal = 0
                do {
                    let (bytes, response) = try await self.session.bytes(for: req)
                    guard let http = response as? HTTPURLResponse else {
                        continuation.yield(.error("搜源响应异常"))
                        continuation.finish()
                        return
                    }
                    if !(200..<300).contains(http.statusCode) {
                        if http.statusCode == 401 { self.clearSession(notify: true) }
                        continuation.yield(.error(http.statusCode == 401 ? "请先登录账号后再搜索播放源" : "搜源失败 (\(http.statusCode))"))
                        continuation.finish()
                        return
                    }
                    let ct = (http.value(forHTTPHeaderField: "Content-Type") ?? "").lowercased()
                    if !ct.contains("text/event-stream") {
                        var data = Data()
                        for try await byte in bytes { data.append(byte) }
                        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
                        let arr = json["results"] as? [[String: Any]] ?? []
                        let parsed = arr.map { PlaySourceResult.fromDict($0) }.filter { !$0.episodes.isEmpty }
                        continuation.yield(.start(totalSources: 1, cached: false))
                        if !parsed.isEmpty { continuation.yield(.batch(results: parsed, completed: 1, total: 1)) }
                        continuation.yield(.complete(total: 1))
                        continuation.finish()
                        return
                    }

                    for try await line in bytes.lines {
                        if Task.isCancelled { break }
                        guard line.hasPrefix("data:") else { continue }
                        let raw = line.dropFirst(5).trimmingCharacters(in: .whitespacesAndNewlines)
                        guard !raw.isEmpty,
                              let rawData = raw.data(using: .utf8),
                              let msg = (try? JSONSerialization.jsonObject(with: rawData)) as? [String: Any] else { continue }

                        let type = jsonString(msg, "type")
                        switch type {
                        case "start":
                            let total = jsonInt(msg, "totalSources")
                            let cached = jsonBool(msg, "cached")
                            lastTotal = total
                            continuation.yield(.start(totalSources: total, cached: cached))
                        case "batch", "bns":
                            let completed = jsonInt(msg, "completedSources")
                            let total = jsonInt(msg, "totalSources", fallback: lastTotal)
                            let evLatency = jsonInt(msg, "latency")
                            if total > 0 { lastTotal = total }
                            let arr = msg["results"] as? [[String: Any]] ?? []
                            let batch = arr.map { PlaySourceResult.fromDict($0, fallbackLatency: evLatency) }.filter { !$0.episodes.isEmpty }
                            continuation.yield(.batch(results: batch, completed: completed, total: total))
                        case "progress":
                            let completed = jsonInt(msg, "completedSources")
                            let total = jsonInt(msg, "totalSources", fallback: lastTotal)
                            if total > 0 { lastTotal = total }
                            continuation.yield(.progress(completed: completed, total: total))
                        case "complete":
                            sentComplete = true
                            continuation.yield(.complete(total: jsonInt(msg, "totalSources", fallback: lastTotal)))
                            continuation.finish()
                            return
                        case "error":
                            sentComplete = true
                            continuation.yield(.error(jsonString(msg, "message", fallback: "流式搜源失败")))
                            continuation.finish()
                            return
                        default:
                            break
                        }
                    }
                    if !sentComplete && !Task.isCancelled {
                        continuation.yield(.complete(total: lastTotal))
                    }
                } catch {
                    if !Task.isCancelled {
                        continuation.yield(.error(error.localizedDescription))
                    }
                }
                continuation.finish()
            }
            continuation.onTermination = { _ in task.cancel() }
        }
    }

    func searchPlaySourcesFallback(kw: String, mediaType: String, refresh: Bool) async -> [PlaySourceResult] {
        var path = "/api/play/search?kw=\(urlEncode(kw))"
        if !mediaType.isEmpty { path += "&mediaType=\(urlEncode(mediaType))" }
        if refresh { path += "&refresh=1" }
        guard let res = try? await executeJSON(method: "GET", path: path),
              let arr = res["results"] as? [[String: Any]] else { return [] }
        return arr.map { PlaySourceResult.fromDict($0) }.filter { !$0.episodes.isEmpty }
    }

    func fetchAllPlayProgress() async -> [PlayProgress] {
        guard isLoggedInHint,
              let res = try? await executeJSON(method: "GET", path: "/api/play/progress"),
              let map = res["items"] as? [String: Any] else { return [] }
        var list: [PlayProgress] = []
        for (_, val) in map {
            if let dict = val as? [String: Any], let p = PlayProgress.fromDict(dict), !p.key.isEmpty {
                list.append(p)
            }
        }
        return list.sorted { $0.updatedAt > $1.updatedAt }
    }

    func fetchPlayProgress(key: String) async -> PlayProgress? {
        guard !key.isEmpty, isLoggedInHint else { return nil }
        guard let res = try? await executeJSON(method: "GET", path: "/api/play/progress"),
              let map = res["items"] as? [String: Any],
              let hit = map[key] as? [String: Any] else { return nil }
        return PlayProgress.fromDict(hit)
    }

    func savePlayProgress(_ progress: PlayProgress) async {
        guard !progress.key.isEmpty, isLoggedInHint else { return }
        var body: [String: Any] = [
            "key": progress.key,
            "title": !progress.title.isEmpty ? progress.title : (progress.sourceTitle.isEmpty ? progress.key : progress.sourceTitle),
            "mediaType": progress.mediaType.isEmpty ? "anime" : progress.mediaType,
            "cover": progress.cover,
            "source": progress.source,
            "sourceName": progress.sourceName,
            "sourceTitle": progress.sourceTitle,
            "sourceId": progress.sourceId,
            "total": progress.total,
            "epIndex": progress.epIndex,
            "epLabel": progress.epLabel,
            "position": progress.position,
            "duration": progress.duration,
            "watchedEps": progress.watchedEps,
            "skipIntro": progress.skipIntro,
            "skipOutro": progress.skipOutro
        ]
        if progress.bgmId > 0 { body["bgmId"] = progress.bgmId }
        if progress.tmdbId > 0 {
            body["tmdbId"] = progress.tmdbId
            body["tmdbType"] = progress.tmdbType
        }
        _ = try? await executeJSON(method: "PUT", path: "/api/play/progress", body: body)
    }

    @discardableResult
    func deletePlayProgress(key: String) async -> Bool {
        let k = key.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !k.isEmpty, isLoggedInHint else { return false }
        let ok = (try? await executeJSON(method: "DELETE", path: "/api/play/progress?key=\(urlEncode(k))")) != nil
        return ok
    }

    // MARK: - Danmaku / Episodes / Stream Probe / TV Pairing & Push

    func fetchDanmaku(title: String, epNumber: Int, epLabel: String) async -> [DanmakuComment] {
        guard isLoggedInHint, !title.isEmpty else { return [] }
        let path = "/api/danmaku?kw=\(urlEncode(title))&ep=\(max(1, epNumber))&epLabel=\(urlEncode(epLabel))"
        guard let res = try? await executeJSON(method: "GET", path: path),
              let arr = res["comments"] as? [[String: Any]] else { return [] }
        return arr.enumerated().compactMap { idx, o in
            let text = jsonString(o, "s")
            guard !text.isEmpty else { return nil }
            return DanmakuComment(
                id: idx,
                time: jsonDouble(o, "t") ?? 0,
                mode: jsonInt(o, "m", fallback: 1),
                colorHex: jsonString(o, "c", fallback: "#FFFFFF"),
                text: text
            )
        }
    }

    func fetchEpisodeMetadata(bgmId: Int64) async -> [Int: EpisodeMeta] {
        guard bgmId > 0,
              let res = try? await executeJSON(method: "GET", path: "/api/episodes?bgmId=\(bgmId)"),
              let arr = res["episodes"] as? [[String: Any]] else { return [:] }
        var map: [Int: EpisodeMeta] = [:]
        for d in arr {
            if let meta = EpisodeMeta.fromDict(d) { map[meta.sort] = meta }
        }
        return map
    }

    func probeStreamQuality(urlString: String) async -> StreamProbeInfo {
        guard let url = URL(string: urlString.trimmingCharacters(in: .whitespacesAndNewlines)) else {
            return StreamProbeInfo(latencyMs: 0, qualityLabel: "", reachable: false)
        }
        var req = URLRequest(url: url)
        req.timeoutInterval = 5.0
        req.setValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) YunzhongTV-iOS/3.0", forHTTPHeaderField: "User-Agent")
        let start = Date()
        do {
            let (data, response) = try await session.data(for: req)
            let ms = Int(Date().timeIntervalSince(start) * 1000)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            guard (200..<300).contains(status) else {
                return StreamProbeInfo(latencyMs: ms, qualityLabel: "", reachable: false)
            }
            let text = String(data: data.prefix(64 * 1024), encoding: .utf8) ?? ""
            let q = PlaySourceResult.parseM3u8QualityLabel(from: text)
            return StreamProbeInfo(latencyMs: ms, qualityLabel: q, reachable: true)
        } catch {
            return StreamProbeInfo(latencyMs: 0, qualityLabel: "", reachable: false)
        }
    }

    func confirmDevicePairCode(code: String) async throws {
        let body: [String: Any] = ["code": code.trimmingCharacters(in: .whitespacesAndNewlines)]
        _ = try await executeJSON(method: "POST", path: "/api/auth/device-confirm", body: body)
    }

    func pushMediaToTv(_ item: MediaItem) async throws {
        var body: [String: Any] = [
            "type": "media",
            "title": item.title,
            "mediaType": item.mediaType,
            "sourceId": item.sourceId,
            "cover": item.cover
        ]
        if item.bgmId > 0 { body["bgmId"] = item.bgmId }
        if item.tmdbId > 0 {
            body["tmdbId"] = item.tmdbId
            body["tmdbType"] = item.tmdbType
        }
        _ = try await executeJSON(method: "POST", path: "/api/tv/push", body: body)
    }

    func pushIptvToTv(_ src: IptvSource) async throws {
        let body: [String: Any] = [
            "type": "iptv",
            "iptvName": src.name,
            "iptvUrl": src.url
        ]
        _ = try await executeJSON(method: "POST", path: "/api/tv/push", body: body)
    }

    // MARK: - IPTV Cloud Sync & Proxy & EPG

    private func parseIptvPayload(_ res: [String: Any]) -> CloudIptvPayload {
        let arr = res["sources"] as? [[String: Any]] ?? []
        let hides = (res["hideKeywords"] as? [String]) ?? []
        let epgKws = (res["epgKeywords"] as? [String]) ?? []
        var cGroups: [IptvCustomGroupRule] = []
        if let rawCG = res["customGroups"] as? [[String: Any]] {
            for r in rawCG {
                let g = jsonString(r, "group").trimmingCharacters(in: .whitespacesAndNewlines)
                let kws = (r["keywords"] as? [String]) ?? []
                if !g.isEmpty && !kws.isEmpty {
                    cGroups.append(IptvCustomGroupRule(group: g, keywords: kws))
                }
            }
        }
        return CloudIptvPayload(
            sources: arr.compactMap { IptvSource.fromDict($0) },
            activeId: jsonString(res, "activeId"),
            epgUrl: jsonString(res, "epgUrl"),
            rules: IptvChannelRules(hideKeywords: hides, customGroups: cGroups, epgKeywords: epgKws)
        )
    }

    func fetchIptvSources() async throws -> CloudIptvPayload {
        let res = try await executeJSON(method: "GET", path: "/api/iptv/sources")
        return parseIptvPayload(res)
    }

    func saveIptvSource(
        id: String?,
        name: String,
        url: String,
        userAgent: String = "",
        referer: String = "",
        epgUrl: String? = nil
    ) async throws -> CloudIptvPayload {
        var body: [String: Any] = [
            "name": name,
            "url": url,
            "userAgent": userAgent,
            "referer": referer
        ]
        if let id = id, !id.isEmpty { body["id"] = id }
        if let epg = epgUrl { body["epgUrl"] = epg }
        let res = try await executeJSON(method: "POST", path: "/api/iptv/sources", body: body)
        return parseIptvPayload(res)
    }

    func syncIptvSources(sources: [IptvSource], activeId: String, merge: Bool, epgUrl: String? = nil, rules: IptvChannelRules? = nil) async throws -> CloudIptvPayload {
        var body: [String: Any] = [
            "sources": sources.map { $0.toDict() },
            "activeId": activeId,
            "merge": merge
        ]
        if let epg = epgUrl { body["epgUrl"] = epg }
        if let r = rules {
            body["hideKeywords"] = r.hideKeywords
            body["epgKeywords"] = r.epgKeywords
            body["customGroups"] = r.customGroups.map { ["group": $0.group, "keywords": $0.keywords] }
        }
        let res = try await executeJSON(method: "PUT", path: "/api/iptv/sources", body: body)
        return parseIptvPayload(res)
    }

    func translateSubtitle(text: String, targetLang: String = "zh") async -> String? {
        guard isLoggedInHint else { return nil }
        let clean = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return nil }
        let body: [String: Any] = ["text": String(clean.prefix(500)), "targetLang": targetLang]
        guard let res = try? await executeJSON(method: "POST", path: "/api/ai/translate-subtitle", body: body),
              (res["ok"] as? Bool) == true else { return nil }
        return (res["translatedText"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    func deleteIptvSource(id: String) async throws -> CloudIptvPayload {
        let res = try await executeJSON(method: "DELETE", path: "/api/iptv/sources/\(urlEncode(id))")
        return parseIptvPayload(res)
    }

    func fetchIptvPlaylistText(url rawUrl: String, userAgent: String = "", referer: String = "") async throws -> String {
        guard let target = URL(string: rawUrl) else { throw ApiError.invalidURL }
        let cleanUa = userAgent
            .replacingOccurrences(of: "\r", with: " ")
            .replacingOccurrences(of: "\n", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanRef = referer
            .replacingOccurrences(of: "\r", with: "")
            .replacingOccurrences(of: "\n", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let defaultSafariUa = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
        do {
            var req = URLRequest(url: target)
            req.timeoutInterval = 15
            req.setValue(cleanUa.isEmpty ? defaultSafariUa : cleanUa, forHTTPHeaderField: "User-Agent")
            if !cleanRef.isEmpty {
                req.setValue(cleanRef, forHTTPHeaderField: "Referer")
            }
            let (data, response) = try await session.data(for: req)
            if let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode),
               let text = String(data: data, encoding: .utf8), !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                return text
            }
        } catch {
            // Fall through to proxy
        }
        var proxyPath = "\(baseUrl)/api/iptv/proxy?url=\(urlEncode(rawUrl))"
        if !cleanUa.isEmpty { proxyPath += "&ua=\(urlEncode(cleanUa))" }
        if !cleanRef.isEmpty { proxyPath += "&referer=\(urlEncode(cleanRef))" }
        if isLoggedInHint, let proxyUrl = URL(string: proxyPath) {
            var req = URLRequest(url: proxyUrl)
            req.timeoutInterval = 18
            let (data, response) = try await session.data(for: req)
            if let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode),
               let text = String(data: data, encoding: .utf8), !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                return text
            }
        }
        throw ApiError.message("无法下载或读取该直播源列表")
    }

    func fetchSkipTimes(
        tmdbId: Int64,
        title: String = "",
        originalTitle: String = "",
        mediaType: String,
        season: Int,
        episode: Int
    ) async -> (source: String, segments: [SkipSegment]) {
        let cleanTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanOrig = originalTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        guard isLoggedInHint, (tmdbId > 0 || !cleanTitle.isEmpty || !cleanOrig.isEmpty) else {
            return ("", [])
        }
        let isMovie = mediaType.lowercased() == "movie"
        var path = "/api/skip-times?tmdbId=\(max(0, tmdbId))&tmdbType=\(isMovie ? "movie" : "tv")&season=\(max(0, season))&episode=\(max(0, episode))"
        if !cleanTitle.isEmpty {
            path += "&title=\(urlEncode(cleanTitle))"
        }
        if !cleanOrig.isEmpty {
            path += "&originalTitle=\(urlEncode(cleanOrig))"
        }
        guard let res = try? await executeJSON(method: "GET", path: path),
              let arr = res["segments"] as? [[String: Any]] else {
            return ("", [])
        }
        let src = (res["source"] as? String) ?? ""
        return (src, arr.compactMap { SkipSegment.fromDict($0) })
    }

    func fetchWatchStats() async -> WatchStatsSummary? {
        guard isLoggedInHint else { return nil }
        let df = WatchStatsHelper.todayKey()
        guard let res = try? await executeJSON(method: "GET", path: "/api/watch-stats?date=\(urlEncode(df))") else {
            return nil
        }
        return WatchStatsSummary.fromDict(res)
    }

    func pingWatchStats(deltaSec: Int, mediaType: String) async -> WatchStatsSummary? {
        guard isLoggedInHint, deltaSec >= 5 else { return nil }
        let body: [String: Any] = [
            "deltaSec": min(600, deltaSec),
            "mediaType": mediaType,
            "date": WatchStatsHelper.todayKey()
        ]
        guard let res = try? await executeJSON(method: "POST", path: "/api/watch-stats/ping", body: body) else {
            return nil
        }
        return WatchStatsSummary.fromDict(res)
    }

    func fetchRawText(from urlString: String) async throws -> String {
        guard let url = URL(string: urlString.trimmingCharacters(in: .whitespacesAndNewlines)) else {
            throw ApiError.message("链接格式无效")
        }
        var req = URLRequest(url: url)
        req.timeoutInterval = 12
        req.cachePolicy = .reloadIgnoringLocalCacheData
        let (data, resp) = try await URLSession.shared.data(for: req)
        guard let http = resp as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw ApiError.message("下载失败，请检查链接是否可访问")
        }
        return String(data: data, encoding: .utf8) ?? String(data: data, encoding: .isoLatin1) ?? ""
    }

    func fetchIptvEpg(epgUrl: String) async -> [String: [EpgProgram]] {
        guard isLoggedInHint else { return [:] }
        let qs = epgUrl.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "" : "?url=\(urlEncode(epgUrl))"
        guard let res = try? await executeJSON(method: "GET", path: "/api/iptv/epg\(qs)"),
              let chMap = res["channels"] as? [String: Any] else { return [:] }
        var out: [String: [EpgProgram]] = [:]
        for (k, rawVal) in chMap {
            guard let arr = rawVal as? [[String: Any]] else { continue }
            let progs = arr.compactMap { EpgProgram.fromDict($0) }
            if !progs.isEmpty { out[k] = progs }
        }
        return out
    }
}

// MARK: - Image Loader & Shared Image Views

final class ImageLoader {
    static let shared = ImageLoader()
    private let cache = NSCache<NSString, UIImage>()
    private let imageSession: URLSession
    private let permitGate = AsyncPermitGate(maxConcurrent: 8)
    private let lock = NSLock()
    private var inFlight: [String: Task<UIImage?, Never>] = [:]

    private init() {
        cache.countLimit = 360
        cache.totalCostLimit = 64 * 1024 * 1024
        let cfg = URLSessionConfiguration.default
        cfg.urlCache = URLCache(memoryCapacity: 24 * 1024 * 1024, diskCapacity: 60 * 1024 * 1024)
        cfg.requestCachePolicy = .returnCacheDataElseLoad
        cfg.timeoutIntervalForRequest = 15
        cfg.timeoutIntervalForResource = 30
        self.imageSession = URLSession(configuration: cfg)
    }

    func clearCache() {
        cache.removeAllObjects()
        DiskImageLRUCache.shared.clear()
        imageSession.configuration.urlCache?.removeAllCachedResponses()
    }

    func cachedImage(rawUrl: String) -> UIImage? {
        guard let url = ApiClient.shared.resolveImageURL(rawUrl) else { return nil }
        return cache.object(forKey: url.absoluteString as NSString)
    }

    func loadImage(rawUrl: String, maxPixelSize: CGFloat = 480) async -> UIImage? {
        guard let url = ApiClient.shared.resolveImageURL(rawUrl) else { return nil }
        let keyStr = url.absoluteString
        let key = keyStr as NSString
        if let hit = cache.object(forKey: key) { return hit }

        let task: Task<UIImage?, Never>
        lock.lock()
        if let existing = inFlight[keyStr] {
            task = existing
            lock.unlock()
        } else {
            let newTask = Task<UIImage?, Never> { [weak self] in
                defer {
                    self?.lock.lock()
                    self?.inFlight.removeValue(forKey: keyStr)
                    self?.lock.unlock()
                }
                guard let self = self else { return nil }

                // 1. Fast disk LRU hit (ImageIO downsampled, zero network)
                if let diskData = DiskImageLRUCache.shared.getData(forKey: keyStr),
                   let downsampled = ImageIODownsampler.downsample(data: diskData, maxPixelSize: maxPixelSize) {
                    let cost = Int(downsampled.size.width * downsampled.size.height * 4)
                    self.cache.setObject(downsampled, forKey: key, cost: cost)
                    return downsampled
                }

                // 2. Permit-gated network fetch (prevents burst decoder/socket storms)
                guard let permit = await self.permitGate.acquire() else { return nil }
                defer {
                    Task { await permit.release() }
                }

                for _ in 0..<2 {
                    if Task.isCancelled { return nil }
                    do {
                        var req = URLRequest(url: url)
                        req.timeoutInterval = 15
                        req.cachePolicy = .returnCacheDataElseLoad
                        req.setValue("image/jpeg, image/png, image/webp;q=0.8, */*;q=0.5", forHTTPHeaderField: "Accept")
                        let (data, response) = try await self.imageSession.data(for: req)
                        if let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode),
                           !data.isEmpty,
                           let decoded = ImageIODownsampler.downsample(data: data, maxPixelSize: maxPixelSize) {
                            DiskImageLRUCache.shared.setData(data, forKey: keyStr)
                            let cost = Int(decoded.size.width * decoded.size.height * 4)
                            self.cache.setObject(decoded, forKey: key, cost: cost)
                            return decoded
                        }
                    } catch {
                        if error is CancellationError || (error as? URLError)?.code == .cancelled { return nil }
                        continue
                    }
                }
                return nil
            }
            inFlight[keyStr] = newTask
            task = newTask
            lock.unlock()
        }
        return await task.value
    }
}

struct RemotePosterView: View {
    let rawUrl: String
    var cornerRadius: CGFloat = 12
    @State private var image: UIImage? = nil

    var body: some View {
        let displayed = image ?? ImageLoader.shared.cachedImage(rawUrl: rawUrl)

        Color.clear
            .aspectRatio(2.0 / 3.0, contentMode: .fit)
            .overlay {
                ZStack {
                    RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                        .fill(AppTheme.surface)
                    if let img = displayed {
                        Image(uiImage: img)
                            .resizable()
                            .aspectRatio(contentMode: .fill)
                    } else {
                        Image(systemName: "film")
                            .font(.system(size: 24))
                            .foregroundStyle(AppTheme.textMuted.opacity(0.45))
                    }
                }
            }
            .clipped()
            .clipShape(RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
            .task(id: rawUrl) {
                if let cached = ImageLoader.shared.cachedImage(rawUrl: rawUrl) {
                    image = cached
                    return
                }
                image = await ImageLoader.shared.loadImage(rawUrl: rawUrl)
            }
    }
}

struct IptvLogoView: View {
    let logoUrl: String
    @State private var image: UIImage? = nil

    var body: some View {
        let displayed = image ?? (logoUrl.isEmpty ? nil : ImageLoader.shared.cachedImage(rawUrl: logoUrl))
        ZStack {
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .fill(AppTheme.surfaceSoft)
            if let img = displayed {
                Image(uiImage: img)
                    .resizable()
                    .scaledToFit()
                    .padding(3)
            } else {
                Image(systemName: "tv")
                    .font(.system(size: 16))
                    .foregroundStyle(AppTheme.textMuted)
            }
        }
        .frame(width: 44, height: 32)
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        .task(id: logoUrl) {
            guard !logoUrl.isEmpty else { return }
            if let hit = ImageLoader.shared.cachedImage(rawUrl: logoUrl) {
                image = hit
                return
            }
            image = await ImageLoader.shared.loadImage(rawUrl: logoUrl)
        }
    }
}
