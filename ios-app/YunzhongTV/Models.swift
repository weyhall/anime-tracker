import Foundation

// MARK: - Flexible JSON Helpers

func jsonString(_ dict: [String: Any], _ key: String, fallback: String = "") -> String {
    guard let raw = dict[key], !(raw is NSNull) else { return fallback }
    if let s = raw as? String { return s }
    if let n = raw as? NSNumber { return n.stringValue }
    return fallback
}

func jsonInt(_ dict: [String: Any], _ key: String, fallback: Int = 0) -> Int {
    guard let raw = dict[key], !(raw is NSNull) else { return fallback }
    if let i = raw as? Int { return i }
    if let n = raw as? NSNumber { return n.intValue }
    if let s = raw as? String, let v = Int(s.trimmingCharacters(in: .whitespacesAndNewlines)) { return v }
    return fallback
}

func jsonInt64(_ dict: [String: Any], _ key: String, fallback: Int64 = 0) -> Int64 {
    guard let raw = dict[key], !(raw is NSNull) else { return fallback }
    if let i = raw as? Int64 { return i }
    if let i = raw as? Int { return Int64(i) }
    if let n = raw as? NSNumber { return n.int64Value }
    if let s = raw as? String, let v = Int64(s.trimmingCharacters(in: .whitespacesAndNewlines)) { return v }
    return fallback
}

func jsonDouble(_ dict: [String: Any], _ key: String) -> Double? {
    guard let raw = dict[key], !(raw is NSNull) else { return nil }
    if let d = raw as? Double { return d }
    if let n = raw as? NSNumber { return n.doubleValue }
    if let s = raw as? String, let v = Double(s.trimmingCharacters(in: .whitespacesAndNewlines)) { return v }
    return nil
}

func jsonBool(_ dict: [String: Any], _ key: String, fallback: Bool = false) -> Bool {
    guard let raw = dict[key], !(raw is NSNull) else { return fallback }
    if let b = raw as? Bool { return b }
    if let n = raw as? NSNumber { return n.boolValue }
    if let s = raw as? String {
        let lower = s.lowercased()
        if lower == "true" || lower == "1" { return true }
        if lower == "false" || lower == "0" { return false }
    }
    return fallback
}

// MARK: - User

struct UserInfo: Codable, Hashable {
    var uid: String = ""
    var username: String = ""
    var role: String = ""

    static func fromDict(_ o: [String: Any]?) -> UserInfo? {
        guard let o = o else { return nil }
        let u = UserInfo(
            uid: jsonString(o, "uid"),
            username: jsonString(o, "username"),
            role: jsonString(o, "role")
        )
        return u.username.isEmpty ? nil : u
    }
}

// MARK: - MediaItem

struct MediaItem: Identifiable, Hashable {
    var id: String = ""
    var isSaved: Bool = false
    var source: String = "bgm"
    var sourceId: String = ""
    var mediaType: String = "anime"
    var title: String = ""
    var originalTitle: String = ""
    var cover: String = ""
    var status: String = "想看"
    var watched: Int = 0
    var total: Int = 0
    var rating: Double? = nil
    var score: Double? = nil
    var airDate: String = ""
    var studio: String = ""
    var directors: String = ""
    var actors: String = ""
    var summary: String = ""
    var bgmId: Int64 = 0
    var tmdbId: Int64 = 0
    var tmdbType: String = ""
    var subjectType: Int = 0
    var volumes: Int = 0
    var platform: String = ""
    var author: String = ""
    var scheduleText: String = ""
    var inMyList: Bool = false
    var myItemId: String = ""
    var myStatus: String = ""
    var myWatched: Int = 0
    var myTotal: Int = 0

    var discoverKey: String {
        if !sourceId.isEmpty { return sourceId }
        if tmdbId > 0 {
            let k = (tmdbType == "movie" || mediaType == "movie") ? "movie" : "tv"
            return "tmdb:\(k):\(tmdbId)"
        }
        if bgmId > 0 { return String(bgmId) }
        return id
    }

    var progressKey: String {
        if isSaved && !id.isEmpty { return id }
        let dk = discoverKey
        return !dk.isEmpty ? dk : title
    }

    var displayScore: Double? {
        let val = rating ?? score
        guard let v = val, v > 0 else { return nil }
        return v
    }

    var cardBadgeText: String? {
        if isSaved { return status }
        if inMyList { return myStatus.isEmpty ? "在库" : myStatus }
        return nil
    }

    var cardMetaText: String {
        if isSaved {
            let prog = total > 0 ? "\(watched)/\(total)" : "\(watched)集"
            return mediaType == "movie" ? status : "\(status) · \(prog)"
        }
        if !scheduleText.isEmpty { return scheduleText }
        if !airDate.isEmpty { return airDate }
        switch mediaType {
        case "movie": return "电影"
        case "tv": return "剧集"
        case "short": return "短剧"
        default: return "番剧"
        }
    }

    static func fromSavedDict(_ o: [String: Any]) -> MediaItem {
        var m = MediaItem()
        m.isSaved = true
        m.id = jsonString(o, "id")
        m.mediaType = jsonString(o, "mediaType", fallback: "anime")
        m.title = jsonString(o, "title")
        m.originalTitle = jsonString(o, "originalTitle")
        m.cover = jsonString(o, "cover")
        m.status = jsonString(o, "status", fallback: "想看")
        m.watched = jsonInt(o, "watched")
        m.total = jsonInt(o, "total")
        m.rating = jsonDouble(o, "rating")
        let bScore = jsonDouble(o, "bgmScore") ?? 0
        let tScore = jsonDouble(o, "tmdbScore") ?? 0
        let dScore = jsonDouble(o, "doubanScore") ?? 0
        let best = max(bScore, max(tScore, dScore))
        if best > 0 { m.score = best }
        m.airDate = jsonString(o, "airDate")
        m.studio = jsonString(o, "studio")
        m.directors = jsonString(o, "directors")
        m.actors = jsonString(o, "actors")
        m.summary = jsonString(o, "summary")
        m.bgmId = jsonInt64(o, "bgmId")
        m.tmdbId = jsonInt64(o, "tmdbId")
        m.tmdbType = jsonString(o, "tmdbType")
        m.sourceId = jsonString(o, "sourceId")
        m.source = m.mediaType == "short" ? "vod" : (m.tmdbId > 0 ? "tmdb" : "bgm")
        return m
    }

    static func fromDiscoverDict(_ o: [String: Any], fallbackMediaType: String = "anime") -> MediaItem {
        var m = MediaItem()
        m.isSaved = false
        m.source = jsonString(o, "source", fallback: "bgm")
        m.sourceId = jsonString(o, "sourceId")
        m.mediaType = jsonString(o, "mediaType", fallback: fallbackMediaType)
        m.title = jsonString(o, "title")
        m.originalTitle = jsonString(o, "originalTitle")
        m.cover = jsonString(o, "cover")
        m.bgmId = jsonInt64(o, "bgmId")
        m.tmdbId = jsonInt64(o, "tmdbId")
        m.tmdbType = jsonString(o, "tmdbType")
        if m.sourceId.isEmpty && m.tmdbId > 0 {
            let k = (m.tmdbType == "movie" || m.mediaType == "movie") ? "movie" : "tv"
            m.sourceId = "tmdb:\(k):\(m.tmdbId)"
        } else if m.sourceId.isEmpty && m.bgmId > 0 {
            m.sourceId = String(m.bgmId)
        }
        m.id = !m.sourceId.isEmpty ? m.sourceId : "\(m.mediaType):\(m.title)"
        m.score = jsonDouble(o, "score") ?? jsonDouble(o, "bgmScore") ?? jsonDouble(o, "tmdbScore")
        m.airDate = jsonString(o, "airDate")
        let epCount = jsonInt(o, "episodesCount", fallback: -1)
        m.total = epCount >= 0 ? epCount : jsonInt(o, "eps")
        m.studio = jsonString(o, "studio")
        m.directors = jsonString(o, "directors")
        m.actors = jsonString(o, "actors")
        m.summary = jsonString(o, "summary")
        m.subjectType = jsonInt(o, "subjectType")
        m.volumes = jsonInt(o, "volumes")
        m.platform = jsonString(o, "platform")
        m.author = jsonString(o, "author")
        m.scheduleText = jsonString(o, "scheduleText")
        m.inMyList = jsonBool(o, "inMyList")
        m.myItemId = jsonString(o, "myItemId")
        m.myStatus = jsonString(o, "myStatus")
        m.myWatched = jsonInt(o, "myWatched")
        m.myTotal = jsonInt(o, "myTotal")
        return m
    }
}

// MARK: - Discover & Calendar

struct DiscoverPage {
    var items: [MediaItem] = []
    var total: Int = 0
    var start: Int = 0
    var count: Int = 0
}

struct CalendarDay: Identifiable {
    var id: Int { weekday }
    var weekday: Int = 1
    var label: String = ""
    var items: [MediaItem] = []
}

struct CalendarPayload {
    var todayWeekday: Int = 1
    var weekdays: [CalendarDay] = []
    var upcomingTmdb: [MediaItem] = []
}

// MARK: - Series Relation

struct SeriesRelation: Identifiable, Hashable {
    var id: String {
        if isSeason && tmdbId > 0 { return "tmdb:\(tmdbType):\(tmdbId):s\(seasonNumber)" }
        if !sourceId.isEmpty { return "\(source):\(sourceId)" }
        if tmdbId > 0 { return "tmdb:\(tmdbType):\(tmdbId)" }
        if bgmId > 0 { return "bgm:\(bgmId)" }
        return "\(source):\(title):\(seasonNumber)"
    }
    var isSeason: Bool = false
    var bgmId: Int64 = 0
    var tmdbId: Int64 = 0
    var tmdbType: String = ""
    var source: String = "bgm"
    var sourceId: String = ""
    var sourceName: String = ""
    var title: String = ""
    var originalTitle: String = ""
    var cover: String = ""
    var subjectType: Int = 0
    var relation: String = ""
    var score: Double? = nil
    var airDate: String = ""
    var eps: Int = 0
    var seasonNumber: Int = 0
    var seasonLabel: String = ""
    var isCurrent: Bool = false
    var remarks: String = ""
    var summary: String = ""
    var studio: String = ""
    var directors: String = ""
    var actors: String = ""

    static func fromDict(_ o: [String: Any]) -> SeriesRelation? {
        var sr = SeriesRelation()
        sr.isSeason = jsonBool(o, "isSeason")
        sr.bgmId = jsonInt64(o, "id")
        sr.tmdbId = jsonInt64(o, "tmdbId")
        sr.tmdbType = jsonString(o, "tmdbType")
        sr.source = jsonString(o, "source", fallback: "bgm")
        sr.sourceId = jsonString(o, "sourceId")
        sr.sourceName = jsonString(o, "sourceName")
        sr.title = jsonString(o, "title")
        sr.originalTitle = jsonString(o, "originalTitle")
        sr.cover = jsonString(o, "cover")
        sr.subjectType = jsonInt(o, "subjectType")
        sr.relation = jsonString(o, "relation")
        sr.score = jsonDouble(o, "score")
        sr.airDate = jsonString(o, "airDate")
        sr.eps = jsonInt(o, "eps")
        sr.seasonNumber = jsonInt(o, "seasonNumber")
        sr.seasonLabel = jsonString(o, "seasonLabel")
        sr.isCurrent = jsonBool(o, "isCurrent")
        sr.remarks = jsonString(o, "remarks")
        sr.summary = jsonString(o, "summary")
        sr.studio = jsonString(o, "studio")
        sr.directors = jsonString(o, "directors")
        sr.actors = jsonString(o, "actors")
        return sr
    }

    func toMediaItem() -> MediaItem {
        var m = MediaItem()
        if source == "vod" {
            m.source = "vod"
            m.sourceId = sourceId
            m.mediaType = "short"
            m.summary = summary
            m.studio = studio
            m.directors = directors
            m.actors = actors
        } else if source == "tmdb" {
            m.source = "tmdb"
            m.tmdbId = tmdbId
            m.tmdbType = tmdbType
            m.mediaType = tmdbType == "movie" ? "movie" : "tv"
            m.sourceId = "tmdb:\(tmdbType.isEmpty ? "tv" : tmdbType):\(tmdbId)"
        } else {
            m.source = "bgm"
            m.bgmId = bgmId
            m.sourceId = String(bgmId)
            m.mediaType = subjectType == 6 ? "movie" : "anime"
            m.subjectType = subjectType
        }
        m.id = m.sourceId
        m.title = title
        m.originalTitle = originalTitle
        m.cover = cover
        m.score = score
        m.airDate = airDate
        m.total = eps
        return m
    }
}

// MARK: - Playback Models

struct PlayEpisode: Identifiable, Hashable {
    var id: String { "\(label)|\(url)" }
    var label: String = ""
    var url: String = ""
}

struct EpisodeChunk: Identifiable, Hashable {
    let id: Int
    let startIndex: Int
    let endIndex: Int
    let label: String
}

enum PlaySearchKeywordHelper {
    static func normalizeTitleKey(_ raw: String) -> String {
        let lower = raw.lowercased()
        let stripSet = CharacterSet.whitespacesAndNewlines.union(
            CharacterSet(charactersIn: ":：·・,，.。!！?？'\"“”‘’《》()（）[]【】-—–_/\\|~～")
        )
        let scalars = lower.unicodeScalars.filter { !stripSet.contains($0) }
        return String(String.UnicodeScalarView(scalars))
    }

    private static func replacingRegex(_ text: String, pattern: String, with template: String) -> String {
        guard let regex = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive]) else {
            return text
        }
        let range = NSRange(text.startIndex..., in: text)
        return regex.stringByReplacingMatches(in: text, options: [], range: range, withTemplate: template)
    }

    private static func collapseSpaces(_ text: String) -> String {
        let parts = text.replacingOccurrences(of: "\u{3000}", with: " ")
            .components(separatedBy: .whitespacesAndNewlines)
            .filter { !$0.isEmpty }
        return parts.joined(separator: " ")
    }

    private static func trimEdgePunctuation(_ text: String) -> String {
        let edgeSet = CharacterSet.whitespacesAndNewlines.union(
            CharacterSet(charactersIn: "！!？?·・:：-—–_~～")
        )
        return text.trimmingCharacters(in: edgeSet)
    }

    static func primaryKeyword(title: String, mediaType: String = "anime") -> String {
        var s = title.replacingOccurrences(of: "\u{3000}", with: " ")
        s = replacingRegex(s, pattern: "[（(【\\[][^）)】\\]]*[）)】\\]]", with: " ")
        if mediaType == "short" {
            s = replacingRegex(s, pattern: "\\s*(?:AI漫剧|Ai漫剧|ai漫剧|AI短剧|Ai短剧|漫剧|爽文短剧|短剧|完整版|未删减|合全集|全集|合集)\\s*$", with: "")
        } else {
            s = replacingRegex(s, pattern: "\\s*第\\s*[0-9一二三四五六七八九十百两]+\\s*(?:部分|季度|季|期|部|篇|弹|章)\\s*", with: " ")
            s = replacingRegex(s, pattern: "\\s*(?:Part\\s*\\.?\\s*\\d+|Season\\s*\\d+|Cour\\s*\\d+|S\\d{1,2})\\s*", with: " ")
            s = replacingRegex(s, pattern: "\\s*(?:剧场版|电影版|TV版|特别篇|总集篇|OVA|OAD)\\s*", with: " ")
        }
        s = collapseSpaces(s)
        s = trimEdgePunctuation(s)
        if s.count > 55 {
            s = String(s.prefix(55)).trimmingCharacters(in: .whitespacesAndNewlines)
        }
        return s.isEmpty ? trimEdgePunctuation(String(title.prefix(55))) : s
    }

    static func searchCandidates(title: String, originalTitle: String = "", mediaType: String = "anime") -> [String] {
        var candidates: [String] = []
        var seen = Set<String>()

        func add(_ raw: String) {
            let trimmed = collapseSpaces(raw)
            let capped = trimmed.count > 55 ? String(trimmed.prefix(55)).trimmingCharacters(in: .whitespacesAndNewlines) : trimmed
            guard !capped.isEmpty else { return }
            let key = capped.lowercased()
            guard !seen.contains(key) else { return }
            seen.insert(key)
            candidates.append(capped)
        }

        let primary = primaryKeyword(title: title, mediaType: mediaType)
        add(primary)

        if primary.contains(" ") {
            add(primary.replacingOccurrences(of: " ", with: ""))
        }

        let splitSource = title.replacingOccurrences(of: "\u{3000}", with: " ").trimmingCharacters(in: .whitespacesAndNewlines)
        for sep in ["：", ":", "—", " - ", " "] {
            if let range = splitSource.range(of: sep) {
                let prefix = trimEdgePunctuation(replacingRegex(String(splitSource[..<range.lowerBound]), pattern: "[（(【\\[][^）)】\\]]*[）)】\\]]", with: ""))
                if prefix.count >= 2 {
                    add(prefix)
                    break
                }
            }
        }

        add(trimEdgePunctuation(title))

        let origTrimmed = originalTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        if !origTrimmed.isEmpty {
            add(primaryKeyword(title: origTrimmed, mediaType: mediaType))
        }

        return Array(candidates.prefix(4))
    }

    static func chineseNumeral(_ n: Int) -> String {
        guard n > 0 && n < 100 else { return "\(n)" }
        let chars = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"]
        if n < 10 { return chars[n] }
        if n == 10 { return "十" }
        if n < 20 { return "十" + chars[n % 10] }
        return chars[n / 10] + "十" + (n % 10 > 0 ? chars[n % 10] : "")
    }

    static func extractSeasonNumber(from title: String) -> Int {
        let s = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !s.isEmpty else { return 0 }
        if let regex = try? NSRegularExpression(pattern: "第\\s*([0-9]+|[零〇一二三四五六七八九十百两]+)\\s*(?:季|部|部分)", options: []),
           let match = regex.firstMatch(in: s, options: [], range: NSRange(s.startIndex..., in: s)),
           let r = Range(match.range(at: 1), in: s) {
            let tok = String(s[r])
            if let num = Int(tok) { return num }
            let map: [Character: Int] = ["零": 0, "〇": 0, "一": 1, "二": 2, "两": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9]
            var total = 0
            var cur = 0
            for ch in tok {
                if let d = map[ch] { cur = d }
                else if ch == "十" { total += (cur == 0 ? 1 : cur) * 10; cur = 0 }
                else if ch == "百" { total += (cur == 0 ? 1 : cur) * 100; cur = 0 }
                else { return 0 }
            }
            return total + cur
        }
        if let regex = try? NSRegularExpression(pattern: "(?:Season\\s*(\\d+)|S(\\d{1,2})\\b)", options: [.caseInsensitive]),
           let match = regex.firstMatch(in: s, options: [], range: NSRange(s.startIndex..., in: s)) {
            if match.range(at: 1).location != NSNotFound, let r = Range(match.range(at: 1), in: s), let n = Int(s[r]) {
                return n
            }
            if match.range(at: 2).location != NSNotFound, let r = Range(match.range(at: 2), in: s), let n = Int(s[r]) {
                return n
            }
        }
        return 0
    }

    static func seasonDisplayLabel(seasonNumber: Int, fallbackTitle: String = "") -> String {
        if seasonNumber == 0 {
            let trimmed = fallbackTitle.trimmingCharacters(in: .whitespacesAndNewlines)
            return trimmed.isEmpty ? "特别篇" : trimmed
        }
        return "第 \(seasonNumber) 季"
    }

    static func seasonSearchKeyword(baseTitle: String, seasonNumber: Int, seasonTitle: String = "") -> String {
        let base = primaryKeyword(title: baseTitle, mediaType: "tv")
        if seasonNumber == 0 {
            return "\(base) 特别篇"
        }
        return "\(base) 第\(chineseNumeral(seasonNumber))季"
    }
}

struct PlaySourceResult: Identifiable, Hashable {
    var id: String { uniqueKey }
    var source: String = ""
    var sourceName: String = ""
    var title: String = ""
    var remarks: String = ""
    var typeName: String = ""
    var latencyMs: Int = 0
    var globalCdn: Bool = false
    var score: Int = 0
    var episodes: [PlayEpisode] = []

    var uniqueKey: String { "\(source)|\(title)" }

    var formattedLatency: String {
        guard latencyMs > 0 else { return "" }
        if latencyMs < 1000 { return "\(latencyMs)ms" }
        return String(format: "%.1fs", Double(latencyMs) / 1000.0)
    }

    var displayName: String {
        let base = !sourceName.isEmpty ? sourceName : source
        return base.isEmpty ? "未知线路" : base
    }

    static func fromDict(_ o: [String: Any], fallbackLatency: Int = 0) -> PlaySourceResult {
        var r = PlaySourceResult()
        r.source = jsonString(o, "source")
        r.sourceName = jsonString(o, "sourceName")
        r.title = jsonString(o, "title")
        r.remarks = jsonString(o, "remarks")
        r.typeName = jsonString(o, "typeName")
        let lat = jsonInt(o, "latency")
        r.latencyMs = lat > 0 ? lat : fallbackLatency
        r.globalCdn = jsonBool(o, "globalCdn")
        r.score = jsonInt(o, "score")

        var best: [PlayEpisode] = []
        var bestHasM3u8 = false
        if let groups = o["groups"] as? [[Any]] {
            for arr in groups {
                guard !arr.isEmpty else { continue }
                var parsed: [PlayEpisode] = []
                var hasM3u8 = false
                for (j, raw) in arr.enumerated() {
                    guard let epObj = raw as? [String: Any] else { continue }
                    let url = jsonString(epObj, "url")
                    guard !url.isEmpty else { continue }
                    let label = jsonString(epObj, "label", fallback: "第\(j + 1)集")
                    if url.lowercased().contains(".m3u8") { hasM3u8 = true }
                    parsed.append(PlayEpisode(label: label, url: url))
                }
                guard !parsed.isEmpty else { continue }
                let isBetter: Bool
                if best.isEmpty {
                    isBetter = true
                } else if hasM3u8 != bestHasM3u8 {
                    isBetter = hasM3u8
                } else {
                    isBetter = parsed.count > best.count
                }
                if isBetter {
                    best = parsed
                    bestHasM3u8 = hasM3u8
                }
            }
        }
        r.episodes = best
        return r
    }

    static func compare(_ a: PlaySourceResult, _ b: PlaySourceResult) -> Bool {
        let scoreDiff = b.score - a.score
        if abs(scoreDiff) > 5 { return scoreDiff < 0 }
        let cdnDiff = (b.globalCdn ? 1 : 0) - (a.globalCdn ? 1 : 0)
        if cdnDiff != 0 { return cdnDiff < 0 }
        if scoreDiff != 0 { return scoreDiff < 0 }
        let epDiff = b.episodes.count - a.episodes.count
        if epDiff != 0 { return epDiff < 0 }
        let la = a.latencyMs > 0 ? a.latencyMs : 99999
        let lb = b.latencyMs > 0 ? b.latencyMs : 99999
        return la < lb
    }

    static func resolveSelectedSourceIndex(
        sources: [PlaySourceResult],
        userLocked: Bool,
        lockedKey: String?,
        resumeSource: String?,
        currentIdx: Int
    ) -> Int {
        guard !sources.isEmpty else { return 0 }
        let maxIdx = sources.count - 1
        if userLocked {
            if let key = lockedKey, !key.isEmpty,
               let idx = sources.firstIndex(where: { $0.uniqueKey == key }) {
                return idx
            }
            return max(0, min(currentIdx, maxIdx))
        }
        if let rs = resumeSource, !rs.isEmpty,
           let idx = sources.firstIndex(where: { $0.source == rs }) {
            return idx
        }
        return max(0, min(currentIdx, maxIdx))
    }

    static func extractEpisodeNumber(_ label: String) -> Int {
        let scalars = Array(label.unicodeScalars)
        var i = 0
        while i < scalars.count {
            if scalars[i].value >= 48 && scalars[i].value <= 57 {
                var end = i + 1
                while end < scalars.count && scalars[end].value >= 48 && scalars[end].value <= 57 {
                    end += 1
                }
                let digits = String(String.UnicodeScalarView(scalars[i..<end]))
                if let val = Int(digits), val > 0 { return val }
                return -1
            }
            i += 1
        }
        return -1
    }

    static func findMatchingEpisodeIndex(eps: [PlayEpisode], targetLabel: String, fallbackIdx: Int) -> Int {
        guard !eps.isEmpty else { return 0 }
        let maxIdx = eps.count - 1
        let trimmed = targetLabel.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmed.isEmpty {
            if let exact = eps.firstIndex(where: { $0.label.trimmingCharacters(in: .whitespacesAndNewlines) == trimmed }) {
                return exact
            }
            let targetNum = extractEpisodeNumber(trimmed)
            if targetNum > 0, let byNum = eps.firstIndex(where: { extractEpisodeNumber($0.label) == targetNum }) {
                return byNum
            }
        }
        return max(0, min(fallbackIdx, maxIdx))
    }

    static func buildEpisodeChunks(total: Int, chunkSize: Int = 50) -> [EpisodeChunk] {
        guard total > 0 else { return [] }
        let size = max(1, chunkSize)
        var chunks: [EpisodeChunk] = []
        var start = 0
        var idx = 0
        while start < total {
            let end = min(total, start + size)
            chunks.append(EpisodeChunk(id: idx, startIndex: start, endIndex: end, label: "\(start + 1)-\(end)"))
            start = end
            idx += 1
        }
        return chunks
    }

    static func chunkIndex(forEpisodeIndex epIdx: Int, total: Int, chunkSize: Int = 50) -> Int {
        guard total > 0 else { return 0 }
        let size = max(1, chunkSize)
        let clamped = max(0, min(epIdx, total - 1))
        return clamped / size
    }

    static func parseM3u8QualityLabel(from manifestText: String) -> String {
        let lines = manifestText.components(separatedBy: .newlines)
        var maxHeight = 0
        for line in lines where line.contains("RESOLUTION=") {
            if let range = line.range(of: "RESOLUTION=") {
                let tail = String(line[range.upperBound...])
                let resPart = tail.components(separatedBy: ",").first ?? tail
                let dims = resPart.lowercased().components(separatedBy: "x")
                if dims.count == 2,
                   let w = Int(dims[0].trimmingCharacters(in: .whitespacesAndNewlines)),
                   let h = Int(dims[1].trimmingCharacters(in: .whitespacesAndNewlines)) {
                    let effH = max(h, w >= 3800 ? 2160 : (w >= 2500 ? 1440 : (w >= 1900 ? 1080 : (w >= 1200 ? 720 : h))))
                    if effH > maxHeight { maxHeight = effH }
                }
            }
        }
        if maxHeight >= 2000 { return "4K" }
        if maxHeight >= 1400 { return "2K" }
        if maxHeight >= 1000 { return "1080P" }
        if maxHeight >= 700 { return "720P" }
        if maxHeight > 0 { return "SD" }
        return ""
    }
}

struct PlayProgress: Codable, Hashable, Identifiable {
    var id: String { key }
    var key: String = ""
    var title: String = ""
    var mediaType: String = "anime"
    var cover: String = ""
    var source: String = ""
    var sourceName: String = ""
    var sourceTitle: String = ""
    var sourceId: String = ""
    var bgmId: Int64 = 0
    var tmdbId: Int64 = 0
    var tmdbType: String = ""
    var total: Int = 0
    var epIndex: Int = 0
    var epLabel: String = ""
    var position: Double = 0
    var duration: Double = 0
    var watchedEps: [Int] = []
    var skipIntro: Int = 0
    var skipOutro: Int = 0
    var updatedAt: String = ""

    var progressRatio: Double {
        guard duration > 0, position >= 0 else { return 0 }
        return min(1.0, max(0.0, position / duration))
    }

    var formattedPosition: String {
        let sec = max(0, Int(position))
        return String(format: "%02d:%02d", sec / 60, sec % 60)
    }

    func matches(_ item: MediaItem) -> Bool {
        if !key.isEmpty && (item.id == key || item.progressKey == key || item.discoverKey == key) {
            return true
        }
        if !sourceId.isEmpty && (item.sourceId == sourceId || item.discoverKey == sourceId) {
            return true
        }
        if bgmId > 0 && item.bgmId == bgmId {
            return true
        }
        if tmdbId > 0 && item.tmdbId == tmdbId {
            return true
        }
        let itemNorm = PlaySearchKeywordHelper.normalizeTitleKey(item.title)
        if !itemNorm.isEmpty {
            let titleNorm = PlaySearchKeywordHelper.normalizeTitleKey(title)
            if !titleNorm.isEmpty && titleNorm == itemNorm { return true }
            let sourceNorm = PlaySearchKeywordHelper.normalizeTitleKey(sourceTitle)
            if !sourceNorm.isEmpty && sourceNorm == itemNorm { return true }
        }
        return false
    }

    func enriched(from catalog: [MediaItem]) -> PlayProgress {
        guard cover.isEmpty || bgmId == 0 || tmdbId == 0 || sourceId.isEmpty else { return self }
        let matched = catalog.first(where: { matches($0) && !$0.cover.isEmpty }) ?? catalog.first(where: { matches($0) })
        guard let item = matched else { return self }
        var copy = self
        if copy.cover.isEmpty && !item.cover.isEmpty { copy.cover = item.cover }
        if copy.bgmId == 0 && item.bgmId > 0 { copy.bgmId = item.bgmId }
        if copy.tmdbId == 0 && item.tmdbId > 0 {
            copy.tmdbId = item.tmdbId
            if copy.tmdbType.isEmpty { copy.tmdbType = item.tmdbType }
        }
        if copy.sourceId.isEmpty && !item.discoverKey.isEmpty { copy.sourceId = item.discoverKey }
        if copy.total == 0 && item.total > 0 { copy.total = item.total }
        return copy
    }

    func matchedMediaItem(from catalog: [MediaItem]) -> MediaItem {
        if let saved = catalog.first(where: { $0.isSaved && matches($0) }) {
            var copy = saved
            if copy.cover.isEmpty && !cover.isEmpty { copy.cover = cover }
            return copy
        }
        if let found = catalog.first(where: { matches($0) }) {
            var copy = found
            if copy.cover.isEmpty && !cover.isEmpty { copy.cover = cover }
            return copy
        }
        return toMediaItem()
    }

    func toMediaItem() -> MediaItem {
        var m = MediaItem()
        m.id = !sourceId.isEmpty ? sourceId : key
        m.sourceId = !sourceId.isEmpty ? sourceId : (tmdbId > 0 ? "tmdb:\(tmdbType.isEmpty ? "tv" : tmdbType):\(tmdbId)" : (bgmId > 0 ? String(bgmId) : ""))
        m.mediaType = mediaType.isEmpty ? "anime" : mediaType
        m.title = !title.isEmpty ? title : sourceTitle
        m.cover = cover
        m.bgmId = bgmId
        m.tmdbId = tmdbId
        m.tmdbType = tmdbType
        m.total = total
        m.source = m.mediaType == "short" ? "vod" : (tmdbId > 0 ? "tmdb" : "bgm")
        return m
    }

    static func fromDict(_ o: [String: Any]?) -> PlayProgress? {
        guard let o = o else { return nil }
        let watchedRaw = (o["watchedEps"] as? [Any]) ?? []
        let watchedInts = watchedRaw.compactMap { raw -> Int? in
            if let i = raw as? Int { return i }
            if let n = raw as? NSNumber { return n.intValue }
            return nil
        }.filter { $0 > 0 }
        return PlayProgress(
            key: jsonString(o, "key"),
            title: jsonString(o, "title"),
            mediaType: jsonString(o, "mediaType", fallback: "anime"),
            cover: jsonString(o, "cover"),
            source: jsonString(o, "source"),
            sourceName: jsonString(o, "sourceName"),
            sourceTitle: jsonString(o, "sourceTitle"),
            sourceId: jsonString(o, "sourceId"),
            bgmId: jsonInt64(o, "bgmId"),
            tmdbId: jsonInt64(o, "tmdbId"),
            tmdbType: jsonString(o, "tmdbType"),
            total: jsonInt(o, "total"),
            epIndex: jsonInt(o, "epIndex"),
            epLabel: jsonString(o, "epLabel"),
            position: jsonDouble(o, "position") ?? 0,
            duration: jsonDouble(o, "duration") ?? 0,
            watchedEps: Array(Set(watchedInts)).sorted(),
            skipIntro: jsonInt(o, "skipIntro"),
            skipOutro: jsonInt(o, "skipOutro"),
            updatedAt: jsonString(o, "updatedAt")
        )
    }
}

// MARK: - Enhanced Models (v3.0 Native iOS)

struct ShowSkipConfig: Codable, Hashable {
    var skipIntro: Int = 0
    var skipOutro: Int = 0
}

struct DanmakuComment: Identifiable, Hashable {
    let id: Int
    let time: Double
    let mode: Int
    let colorHex: String
    let text: String
}

struct EpisodeMeta: Identifiable, Hashable {
    var id: Int { sort }
    let sort: Int
    let ep: Int
    let name: String
    let nameCn: String
    let desc: String
    let airDate: String
    let duration: String

    var displayTitle: String {
        if !nameCn.isEmpty { return nameCn }
        if !name.isEmpty { return name }
        return "第 \(sort) 集"
    }

    static func fromDict(_ o: [String: Any]) -> EpisodeMeta? {
        let sort = jsonInt(o, "sort")
        guard sort > 0 else { return nil }
        return EpisodeMeta(
            sort: sort,
            ep: jsonInt(o, "ep"),
            name: jsonString(o, "name"),
            nameCn: jsonString(o, "nameCn"),
            desc: jsonString(o, "desc"),
            airDate: jsonString(o, "airDate"),
            duration: jsonString(o, "duration")
        )
    }
}

struct StreamProbeInfo: Hashable {
    let latencyMs: Int
    let qualityLabel: String
    let reachable: Bool

    var formattedLatency: String {
        guard latencyMs > 0 else { return "" }
        if latencyMs < 1000 { return "\(latencyMs)ms" }
        return String(format: "%.1fs", Double(latencyMs) / 1000.0)
    }
}

enum EpgHelper {
    static func normalizeChannelKey(_ name: String) -> String {
        let lower = name.lowercased()
        let strippedScalars = lower.unicodeScalars.filter { sc in
            let v = sc.value
            if v == 32 || v == 9 || v == 10 || v == 13 { return false }
            if sc == "-" || sc == "_" || sc == "·" || sc == "・" || sc == "(" || sc == ")" || sc == "（" || sc == "）" || sc == "[" || sc == "]" || sc == "【" || sc == "】" || sc == "+" {
                return false
            }
            return true
        }
        var out = String(String.UnicodeScalarView(strippedScalars))
        if out.hasSuffix("hd") {
            out = String(out.dropLast(2))
        }
        return out
    }
}

struct EpgProgram: Identifiable, Hashable {
    var id: String { "\(Int(start))-\(title)" }
    let start: Double
    let end: Double
    let title: String

    func isCurrent(at now: Double) -> Bool {
        return now >= start && now < end
    }

    func progress(at now: Double) -> Double {
        let dur = end - start
        guard dur > 0 else { return 0 }
        return min(1.0, max(0.0, (now - start) / dur))
    }

    var timeRangeText: String {
        let fmt = DateFormatter()
        fmt.dateFormat = "HH:mm"
        return "\(fmt.string(from: Date(timeIntervalSince1970: start)))-\(fmt.string(from: Date(timeIntervalSince1970: end)))"
    }

    static func fromDict(_ o: [String: Any]) -> EpgProgram? {
        let title = jsonString(o, "title")
        let start = jsonDouble(o, "start") ?? 0
        let end = jsonDouble(o, "end") ?? 0
        guard !title.isEmpty, start > 0 else { return nil }
        return EpgProgram(start: start, end: max(end, start + 60), title: title)
    }
}

struct IptvSource: Identifiable, Codable, Hashable {
    var id: String
    var name: String
    var url: String
    var userAgent: String = ""
    var referer: String = ""
    var updatedAt: Int64 = 0

    enum CodingKeys: String, CodingKey {
        case id, name, url, userAgent, referer, updatedAt
    }

    init(
        id: String,
        name: String,
        url: String,
        userAgent: String = "",
        referer: String = "",
        updatedAt: Int64 = 0
    ) {
        self.id = id
        self.name = name
        self.url = url
        self.userAgent = userAgent
        self.referer = referer
        self.updatedAt = updatedAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.decode(String.self, forKey: .name)
        url = try c.decode(String.self, forKey: .url)
        userAgent = try c.decodeIfPresent(String.self, forKey: .userAgent) ?? ""
        referer = try c.decodeIfPresent(String.self, forKey: .referer) ?? ""
        updatedAt = try c.decodeIfPresent(Int64.self, forKey: .updatedAt) ?? 0
    }

    static func fromDict(_ o: [String: Any]?) -> IptvSource? {
        guard let o = o else { return nil }
        let url = jsonString(o, "url").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !url.isEmpty else { return nil }
        let id = jsonString(o, "id").trimmingCharacters(in: .whitespacesAndNewlines)
        let name = jsonString(o, "name").trimmingCharacters(in: .whitespacesAndNewlines)
        let userAgent = jsonString(o, "userAgent")
            .replacingOccurrences(of: "\r", with: " ")
            .replacingOccurrences(of: "\n", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let referer = jsonString(o, "referer")
            .replacingOccurrences(of: "\r", with: "")
            .replacingOccurrences(of: "\n", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return IptvSource(
            id: id.isEmpty ? UUID().uuidString.prefix(8).lowercased() : id,
            name: name.isEmpty ? "未命名直播源" : name,
            url: url,
            userAgent: userAgent,
            referer: referer,
            updatedAt: jsonInt64(o, "updatedAt")
        )
    }

    func toDict() -> [String: Any] {
        return [
            "id": id,
            "name": name,
            "url": url,
            "userAgent": userAgent,
            "referer": referer,
            "updatedAt": updatedAt
        ]
    }
}

struct IptvCatchupConfig: Hashable {
    var type: String = ""
    var source: String = ""
    var days: Int = 7

    var isSupported: Bool {
        !type.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}

enum IptvCatchupHelper {
    private static func formatUtcPattern(_ unixSec: Double, pattern: String) -> String {
        let df = DateFormatter()
        df.locale = Locale(identifier: "en_US_POSIX")
        df.timeZone = TimeZone(secondsFromGMT: 0)
        df.dateFormat = pattern
        return df.string(from: Date(timeIntervalSince1970: unixSec))
    }

    static func buildUrl(
        baseUrl: String,
        config: IptvCatchupConfig?,
        startSec: Double,
        endSec: Double,
        nowSec: Double = Date().timeIntervalSince1970
    ) -> String? {
        guard let cfg = config, cfg.isSupported, !baseUrl.isEmpty else { return nil }
        let st = max(0, Int64(floor(startSec)))
        let en = max(st + 60, Int64(floor(endSec)))
        let dur = en - st
        let now = max(st, Int64(floor(nowSec)))
        let offset = max(0, now - st)

        func applyTemplate(_ tpl: String) -> String {
            var out = tpl
            if let regex = try? NSRegularExpression(pattern: "\\$\\{\\(b\\)([^}]+)\\}") {
                let ns = out as NSString
                let matches = regex.matches(in: out, range: NSRange(location: 0, length: ns.length)).reversed()
                for m in matches {
                    let fmt = ns.substring(with: m.range(at: 1))
                    let rep = formatUtcPattern(Double(st), pattern: fmt)
                    out = (out as NSString).replacingCharacters(in: m.range, with: rep)
                }
            }
            if let regex = try? NSRegularExpression(pattern: "\\$\\{\\(e\\)([^}]+)\\}") {
                let ns = out as NSString
                let matches = regex.matches(in: out, range: NSRange(location: 0, length: ns.length)).reversed()
                for m in matches {
                    let fmt = ns.substring(with: m.range(at: 1))
                    let rep = formatUtcPattern(Double(en), pattern: fmt)
                    out = (out as NSString).replacingCharacters(in: m.range, with: rep)
                }
            }
            let pairs: [(String, String)] = [
                ("${start}", "\(st)"),
                ("${end}", "\(en)"),
                ("${timestamp}", "\(st)"),
                ("${duration}", "\(dur)"),
                ("${offset}", "\(offset)"),
                ("{utc}", "\(st)"),
                ("{utcend}", "\(en)"),
                ("{lutc}", "\(now)"),
                ("{duration}", "\(dur)")
            ]
            for (token, val) in pairs {
                out = out.replacingOccurrences(of: token, with: val, options: [.caseInsensitive])
            }
            return out
        }

        let t = cfg.type.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let src = cfg.source.trimmingCharacters(in: .whitespacesAndNewlines)
        if t == "default" && !src.isEmpty {
            return applyTemplate(src)
        }
        if t == "append" && !src.isEmpty {
            let applied = applyTemplate(src)
            if applied.lowercased().hasPrefix("http://") || applied.lowercased().hasPrefix("https://") {
                return applied
            }
            if applied.hasPrefix("?") || applied.hasPrefix("&") {
                let tail = String(applied.dropFirst())
                return baseUrl + (baseUrl.contains("?") ? "&" : "?") + tail
            }
            return baseUrl + applied
        }
        if t == "flussonic" || t == "shift" {
            if !src.isEmpty { return applyTemplate(src) }
            let sep = baseUrl.contains("?") ? "&" : "?"
            return "\(baseUrl)\(sep)utc=\(st)&lutc=\(now)"
        }
        if !src.isEmpty {
            return applyTemplate(src)
        }
        return nil
    }
}

struct SkipSegment: Identifiable, Hashable {
    var id: String { "\(type):\(Int(startSec * 1000))" }
    var type: String
    var label: String
    var startSec: Double
    var endSec: Double?

    static func fromDict(_ o: [String: Any]?) -> SkipSegment? {
        guard let o = o else { return nil }
        let type = jsonString(o, "type").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !type.isEmpty, let start = jsonDouble(o, "startSec"), start >= 0 else { return nil }
        let rawLabel = jsonString(o, "label").trimmingCharacters(in: .whitespacesAndNewlines)
        let label: String
        if !rawLabel.isEmpty {
            label = rawLabel
        } else {
            switch type {
            case "recap": label = "前情提要"
            case "credits": label = "片尾"
            case "preview": label = "预告"
            default: label = "片头"
            }
        }
        let end = jsonDouble(o, "endSec")
        let safeEnd = (end != nil && end! > start) ? end : nil
        return SkipSegment(type: type, label: label, startSec: start, endSec: safeEnd)
    }
}

struct StreamDiagnosticEntry: Identifiable, Hashable {
    let id = UUID()
    let timestamp: String
    let message: String
}

struct IptvChannel: Identifiable, Hashable {
    var id: String { favKey }
    var name: String
    var group: String
    var logo: String
    var urls: [String]
    var streamHeaders: [[String: String]] = []
    var lineSourceNames: [String] = []
    var lineCatchups: [IptvCatchupConfig] = []

    var favKey: String { "\(group)|\(name)" }

    func headers(at index: Int) -> [String: String] {
        if streamHeaders.indices.contains(index) {
            return streamHeaders[index]
        }
        return streamHeaders.first ?? [:]
    }

    func sourceName(at index: Int) -> String {
        if lineSourceNames.indices.contains(index) {
            return lineSourceNames[index]
        }
        return ""
    }

    func catchup(at index: Int) -> IptvCatchupConfig? {
        if lineCatchups.indices.contains(index), lineCatchups[index].isSupported {
            return lineCatchups[index]
        }
        return lineCatchups.first(where: { $0.isSupported })
    }

    var supportsCatchup: Bool {
        lineCatchups.contains(where: { $0.isSupported })
    }
}

struct CloudIptvPayload {
    var sources: [IptvSource] = []
    var activeId: String = ""
    var epgUrl: String = ""
    var rules: IptvChannelRules = IptvChannelRules()
}

struct SavedAccountProfile: Identifiable, Codable, Hashable {
    var id: String { "\(baseUrl)|\(username.lowercased())" }
    let baseUrl: String
    let username: String
    let cookiesData: Data
    let updatedAt: Int64
}

struct RankingItem: Identifiable, Hashable {
    var id: String { key }
    let key: String
    let title: String
    let mediaType: String
    let cover: String
    let score: Double?
    let watchingCount: Int
    let wantCount: Int
    let totalCount: Int
    let bgmId: Int64
    let tmdbId: Int64
    let tmdbType: String

    func toMediaItem() -> MediaItem {
        var m = MediaItem()
        m.mediaType = mediaType
        m.title = title
        m.cover = cover
        m.score = score
        m.bgmId = bgmId
        m.tmdbId = tmdbId
        m.tmdbType = tmdbType
        if tmdbId > 0 {
            m.source = "tmdb"
            m.sourceId = "tmdb:\(tmdbType.isEmpty ? (mediaType == "movie" ? "movie" : "tv") : tmdbType):\(tmdbId)"
        } else if bgmId > 0 {
            m.source = "bgm"
            m.sourceId = String(bgmId)
        } else {
            m.sourceId = key
        }
        m.id = m.sourceId
        return m
    }

    static func fromDict(_ o: [String: Any]) -> RankingItem? {
        let title = jsonString(o, "title")
        guard !title.isEmpty else { return nil }
        return RankingItem(
            key: jsonString(o, "key", fallback: title),
            title: title,
            mediaType: jsonString(o, "mediaType", fallback: "anime"),
            cover: jsonString(o, "cover"),
            score: jsonDouble(o, "score"),
            watchingCount: jsonInt(o, "watchingCount"),
            wantCount: jsonInt(o, "wantCount"),
            totalCount: jsonInt(o, "totalCount"),
            bgmId: jsonInt64(o, "bgmId"),
            tmdbId: jsonInt64(o, "tmdbId"),
            tmdbType: jsonString(o, "tmdbType")
        )
    }
}

enum QrCodeHelper {
    static func extractPairCode(from raw: String) -> String? {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        if let comps = URLComponents(string: trimmed),
           let codeItem = comps.queryItems?.first(where: { $0.name.lowercased() == "code" }),
           let val = codeItem.value {
            let norm = val.uppercased().filter { $0.isLetter || $0.isNumber }
            if norm.count == 6 {
                return "\(norm.prefix(3))-\(norm.suffix(3))"
            }
        }
        let norm = trimmed.uppercased().filter { $0.isLetter || $0.isNumber }
        if norm.count == 6 {
            return "\(norm.prefix(3))-\(norm.suffix(3))"
        }
        return nil
    }
}

// MARK: - On-Device M3U8 Ad Cleaner (Zero Worker Hop)

enum LocalM3u8Cleaner {
    static let defaultPrefix = "yzclean-"

    static func customURL(for rawUrl: URL, prefix: String = defaultPrefix) -> URL? {
        let abs = rawUrl.absoluteString
        let lower = abs.lowercased()
        if lower.hasPrefix(prefix) { return rawUrl }
        guard lower.hasPrefix("https://") || lower.hasPrefix("http://") else { return nil }
        return URL(string: prefix + abs)
    }

    static func originalURL(for customUrl: URL, prefix: String = defaultPrefix) -> URL? {
        let abs = customUrl.absoluteString
        if abs.lowercased().hasPrefix(prefix) {
            let tail = String(abs.dropFirst(prefix.count))
            return URL(string: tail)
        }
        return customUrl
    }

    private static func resolveRef(_ rawRef: String, baseUrl: URL) -> String {
        let trimmed = rawRef.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return trimmed }
        return URL(string: trimmed, relativeTo: baseUrl)?.absoluteURL.absoluteString ?? trimmed
    }

    private static func rewriteTagUri(_ line: String, baseUrl: URL) -> String {
        guard let regex = try? NSRegularExpression(pattern: "URI=\"([^\"]+)\"", options: [.caseInsensitive]) else {
            return line
        }
        let ns = line as NSString
        let matches = regex.matches(in: line, options: [], range: NSRange(location: 0, length: ns.length))
        guard !matches.isEmpty else { return line }
        var out = line
        for m in matches.reversed() {
            guard m.numberOfRanges >= 2,
                  let fullRange = Range(m.range, in: out),
                  let uriRange = Range(m.range(at: 1), in: out) else { continue }
            let rawUri = String(out[uriRange])
            let absUri = resolveRef(rawUri, baseUrl: baseUrl)
            out.replaceSubrange(fullRange, with: "URI=\"\(absUri)\"")
        }
        return out
    }

    private static func parseExtinfDuration(_ line: String) -> Double {
        let tail = line.dropFirst("#EXTINF:".count)
        let numPart = tail.prefix(while: { $0.isNumber || $0 == "." })
        return Double(numPart) ?? 0
    }

    private static func hostAndPrefix(_ absUrl: String) -> (host: String, prefix: String) {
        guard let u = URL(string: absUrl), let host = u.host?.lowercased(), !host.isEmpty else {
            return ("", "")
        }
        let parts = u.path.split(separator: "/").filter { !$0.isEmpty }
        let prefix = parts.count >= 2 ? parts.prefix(2).joined(separator: "/") : String(parts.first ?? "")
        return (host, "\(host)/\(prefix.lowercased())")
    }

    private static func matchesAdPath(_ absUrl: String) -> Bool {
        let pattern = "/(ad|ads|advert|guanggao|preroll|midroll|popad|insert)\\b|(?:^|[_/-])(advert|guanggao|preroll|midroll)(?:[_/.-]|$)"
        guard let regex = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive]) else {
            return false
        }
        let range = NSRange(absUrl.startIndex..., in: absUrl)
        return regex.firstMatch(in: absUrl, options: [], range: range) != nil
    }

    private struct SegmentEntry {
        let tags: [String]
        let url: String
        let duration: Double
        let host: String
        let hostPrefix: String
    }

    private struct DiscontinuityBlock {
        var entries: [SegmentEntry] = []
        var duration: Double = 0
        var hasAdPath: Bool = false
    }

    static func clean(
        rawText: String,
        baseUrl: URL,
        customSchemePrefix: String = defaultPrefix
    ) -> (text: String, removedSegments: Int, isMaster: Bool) {
        let normalized = rawText
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
        let lines = normalized.components(separatedBy: "\n")
        let isMaster = lines.contains { $0.trimmingCharacters(in: .whitespaces).hasPrefix("#EXT-X-STREAM-INF") }

        if isMaster {
            var out: [String] = []
            var expectVariant = false
            for rawLine in lines {
                let line = rawLine.trimmingCharacters(in: .whitespaces)
                if line.isEmpty {
                    out.append("")
                    continue
                }
                if line.hasPrefix("#EXT-X-STREAM-INF") {
                    expectVariant = true
                    out.append(line)
                    continue
                }
                if line.hasPrefix("#") {
                    out.append(line.contains("URI=\"") ? rewriteTagUri(line, baseUrl: baseUrl) : line)
                    continue
                }
                let abs = resolveRef(line, baseUrl: baseUrl)
                if expectVariant {
                    expectVariant = false
                    if let absUrl = URL(string: abs), let custom = customURL(for: absUrl, prefix: customSchemePrefix) {
                        out.append(custom.absoluteString)
                    } else {
                        out.append(abs)
                    }
                } else {
                    out.append(abs)
                }
            }
            return (out.joined(separator: "\n"), 0, true)
        }

        var headerLines: [String] = []
        var blocks: [DiscontinuityBlock] = []
        var curBlock = DiscontinuityBlock()
        var pendingTags: [String] = []
        var pendingDur: Double = 0
        var inSegments = false

        for rawLine in lines {
            let line = rawLine.trimmingCharacters(in: .whitespaces)
            if line.isEmpty || line == "#EXT-X-ENDLIST" { continue }

            if line == "#EXT-X-DISCONTINUITY" {
                if !curBlock.entries.isEmpty {
                    blocks.append(curBlock)
                    curBlock = DiscontinuityBlock()
                }
                inSegments = true
                continue
            }

            if line.hasPrefix("#EXTINF:") {
                inSegments = true
                pendingDur = parseExtinfDuration(line)
                pendingTags.append(line)
                continue
            }

            if line.hasPrefix("#") {
                let processed = line.contains("URI=\"") ? rewriteTagUri(line, baseUrl: baseUrl) : line
                if !inSegments {
                    if processed.hasPrefix("#EXT-X-KEY") ||
                       processed.hasPrefix("#EXT-X-MAP") ||
                       processed.hasPrefix("#EXT-X-BYTERANGE") {
                        inSegments = true
                        pendingTags.append(processed)
                    } else {
                        headerLines.append(processed)
                    }
                } else {
                    pendingTags.append(processed)
                }
                continue
            }

            inSegments = true
            let absUrl = resolveRef(line, baseUrl: baseUrl)
            let hp = hostAndPrefix(absUrl)
            let isAd = matchesAdPath(absUrl)
            if isAd { curBlock.hasAdPath = true }
            curBlock.entries.append(SegmentEntry(
                tags: pendingTags,
                url: absUrl,
                duration: pendingDur,
                host: hp.host,
                hostPrefix: hp.prefix
            ))
            curBlock.duration += pendingDur
            pendingTags = []
            pendingDur = 0
        }

        if !curBlock.entries.isEmpty {
            blocks.append(curBlock)
        }
        guard !blocks.isEmpty else {
            return (normalized, 0, false)
        }

        var hostDur: [String: Double] = [:]
        var prefixDur: [String: Double] = [:]
        var totalDur: Double = 0
        for blk in blocks {
            totalDur += blk.duration
            for seg in blk.entries {
                if !seg.host.isEmpty { hostDur[seg.host, default: 0] += seg.duration }
                if !seg.hostPrefix.isEmpty { prefixDur[seg.hostPrefix, default: 0] += seg.duration }
            }
        }
        let dominantHost = hostDur.max(by: { $0.value < $1.value })?.key ?? ""
        let dominantPrefix = prefixDur.max(by: { $0.value < $1.value })?.key ?? ""

        var keptBlocks: [DiscontinuityBlock] = []
        var removedCount = 0

        if blocks.count > 1 {
            for blk in blocks {
                let firstHost = blk.entries.first?.host ?? ""
                let firstPrefix = blk.entries.first?.hostPrefix ?? ""
                let isShort = blk.duration <= 45.0 && (totalDur <= 0 || blk.duration < totalDur * 0.25)
                let foreignHost = !dominantHost.isEmpty && !firstHost.isEmpty && firstHost != dominantHost
                let foreignPrefix = !dominantPrefix.isEmpty && !firstPrefix.isEmpty && firstPrefix != dominantPrefix
                if blk.hasAdPath || (isShort && (foreignHost || foreignPrefix)) {
                    removedCount += blk.entries.count
                    continue
                }
                keptBlocks.append(blk)
            }
        } else {
            keptBlocks = blocks
        }

        if keptBlocks.isEmpty {
            keptBlocks = blocks
            removedCount = 0
        }

        var out = headerLines
        for (idx, blk) in keptBlocks.enumerated() {
            if idx > 0 { out.append("#EXT-X-DISCONTINUITY") }
            for seg in blk.entries {
                out.append(contentsOf: seg.tags)
                out.append(seg.url)
            }
        }
        out.append("#EXT-X-ENDLIST")
        return (out.joined(separator: "\n"), removedCount, false)
    }
}

// MARK: - Smart Import Helper (Leaflow-inspired)

enum SmartImportKind: String {
    case iptvPlaylist = "IPTV 直播源"
    case epgXml = "XMLTV EPG 节目单"
    case backupJson = "云中TV 配置备份"
    case unknown = "未识别格式"
}

enum SmartImportHelper {
    static func detectKind(content: String, sourceUrl: String = "") -> SmartImportKind {
        let trimmed = content.trimmingCharacters(in: .whitespacesAndNewlines)
        let lowerContent = trimmed.lowercased()
        let lowerUrl = sourceUrl.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()

        if trimmed.hasPrefix("{") || trimmed.hasPrefix("[") {
            if let data = trimmed.data(using: .utf8),
               let obj = try? JSONSerialization.jsonObject(with: data) {
                if obj is [[String: Any]] {
                    return .backupJson
                }
                if let dict = obj as? [String: Any],
                   dict["iptvSources"] != nil || dict["sources"] != nil || dict["epgUrl"] != nil || dict["items"] != nil {
                    return .backupJson
                }
            }
        }

        if lowerContent.contains("<tv") || lowerContent.contains("<programme") || lowerUrl.contains("epg") || lowerUrl.hasSuffix(".xml") || lowerUrl.hasSuffix(".xml.gz") {
            return .epgXml
        }

        if lowerContent.contains("#extm3u") || lowerContent.contains("#extinf") || lowerContent.contains("#genre#") || lowerUrl.hasSuffix(".m3u") || lowerUrl.hasSuffix(".m3u8") || lowerUrl.hasSuffix(".txt") {
            return .iptvPlaylist
        }

        if lowerUrl.hasPrefix("http://") || lowerUrl.hasPrefix("https://") {
            return .iptvPlaylist
        }
        return .unknown
    }

    static func parseImportDeepLink(_ url: URL) -> (src: String, name: String)? {
        guard url.scheme?.lowercased() == "yunzhongtv",
              (url.host ?? "").lowercased() == "import",
              let comps = URLComponents(url: url, resolvingAgainstBaseURL: false),
              let src = comps.queryItems?.first(where: { $0.name == "src" })?.value?.trimmingCharacters(in: .whitespacesAndNewlines),
              !src.isEmpty else {
            return nil
        }
        let name = comps.queryItems?.first(where: { $0.name == "name" })?.value?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return (src, name)
    }

    static func parseBackupConfig(_ data: Data) -> (iptvSources: [IptvSource], epgUrl: String?)? {
        guard let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return nil
        }
        var sources: [IptvSource] = []
        if let arr = (obj["iptvSources"] as? [[String: Any]]) ?? (obj["sources"] as? [[String: Any]]) {
            for item in arr {
                let u = jsonString(item, "url")
                if u.isEmpty { continue }
                let id = jsonString(item, "id", fallback: UUID().uuidString)
                let name = jsonString(item, "name", fallback: "导入直播源")
                let ua = jsonString(item, "userAgent")
                let ref = jsonString(item, "referer")
                sources.append(IptvSource(id: id, name: name, url: u, userAgent: ua, referer: ref))
            }
        }
        let epg = jsonString(obj, "epgUrl")
        if sources.isEmpty && epg.isEmpty {
            return nil
        }
        return (sources, epg.isEmpty ? nil : epg)
    }
}

// MARK: - Daily Watch Statistics (Leaflow-inspired)

struct DailyWatchBucket: Codable, Hashable, Identifiable {
    var id: String { date }
    var date: String
    var seconds: Int = 0
    var anime: Int = 0
    var movie: Int = 0
    var tv: Int = 0
    var short: Int = 0
    var live: Int = 0

    var shortLabel: String {
        date.count >= 10 ? String(date.suffix(5)) : date
    }

    mutating func add(seconds delta: Int, mediaType: String) {
        let clamped = max(0, delta)
        seconds += clamped
        switch mediaType.lowercased() {
        case "movie": movie += clamped
        case "tv": tv += clamped
        case "short": short += clamped
        case "live": live += clamped
        default: anime += clamped
        }
    }
}

struct WatchStatsSummary: Hashable {
    var todaySeconds: Int = 0
    var weekSeconds: Int = 0
    var totalSeconds: Int = 0
    var streakDays: Int = 0
    var last7Days: [DailyWatchBucket] = []
    var byType: [String: Int] = [:]

    static func fromDict(_ o: [String: Any]?) -> WatchStatsSummary? {
        guard let o = o else { return nil }
        var s = WatchStatsSummary()
        s.todaySeconds = jsonInt(o, "todaySeconds")
        s.weekSeconds = jsonInt(o, "weekSeconds")
        s.totalSeconds = jsonInt(o, "totalSeconds")
        s.streakDays = jsonInt(o, "streakDays")
        if let arr = o["last7Days"] as? [[String: Any]] {
            s.last7Days = arr.map {
                DailyWatchBucket(date: jsonString($0, "date"), seconds: jsonInt($0, "seconds"))
            }
        }
        if let bt = o["byType"] as? [String: Any] {
            for k in ["anime", "movie", "tv", "short", "live"] {
                s.byType[k] = jsonInt(bt, k)
            }
        }
        return s
    }
}

enum WatchStatsHelper {
    static func todayKey(from date: Date = Date()) -> String {
        let df = DateFormatter()
        df.locale = Locale(identifier: "en_US_POSIX")
        df.dateFormat = "yyyy-MM-dd"
        return df.string(from: date)
    }

    private static func shiftDateKey(_ ymd: String, days: Int) -> String {
        let df = DateFormatter()
        df.locale = Locale(identifier: "en_US_POSIX")
        df.dateFormat = "yyyy-MM-dd"
        guard let dt = df.date(from: ymd),
              let shifted = Calendar(identifier: .gregorian).date(byAdding: .day, value: days, to: dt) else {
            return ymd
        }
        return df.string(from: shifted)
    }

    static func summarize(buckets: [String: DailyWatchBucket], today: String = todayKey()) -> WatchStatsSummary {
        var total = 0
        var byType: [String: Int] = ["anime": 0, "movie": 0, "tv": 0, "short": 0, "live": 0]
        for b in buckets.values {
            total += max(0, b.seconds)
            byType["anime", default: 0] += b.anime
            byType["movie", default: 0] += b.movie
            byType["tv", default: 0] += b.tv
            byType["short", default: 0] += b.short
            byType["live", default: 0] += b.live
        }
        var last7: [DailyWatchBucket] = []
        var weekSec = 0
        for offset in (-6)...0 {
            let dk = shiftDateKey(today, days: offset)
            let b = buckets[dk] ?? DailyWatchBucket(date: dk)
            weekSec += b.seconds
            last7.append(b)
        }
        let todaySec = buckets[today]?.seconds ?? 0
        var streak = 0
        var cursor = todaySec >= 30 ? today : shiftDateKey(today, days: -1)
        for _ in 0..<90 {
            if let b = buckets[cursor], b.seconds >= 30 {
                streak += 1
                cursor = shiftDateKey(cursor, days: -1)
            } else {
                break
            }
        }
        return WatchStatsSummary(
            todaySeconds: todaySec,
            weekSeconds: weekSec,
            totalSeconds: total,
            streakDays: streak,
            last7Days: last7,
            byType: byType
        )
    }

    static func formatDuration(_ seconds: Int) -> String {
        let s = max(0, seconds)
        if s < 60 { return "\(s)秒" }
        let h = s / 3600
        let m = (s % 3600) / 60
        if h > 0 { return m > 0 ? "\(h)小时\(m)分" : "\(h)小时" }
        return "\(m)分钟"
    }
}
