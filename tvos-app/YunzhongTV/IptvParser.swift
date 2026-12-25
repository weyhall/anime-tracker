import Foundation

enum IptvParser {
    static func parse(_ rawText: String, defaultUserAgent: String = "", defaultReferer: String = "", sourceName: String = "") -> [IptvChannel] {
        let cleaned = rawText
            .replacingOccurrences(of: "\u{FEFF}", with: "")
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")

        let lines = cleaned.components(separatedBy: "\n")
        let cleanDefaultUa = cleanHeaderValue(defaultUserAgent)
        let cleanDefaultRef = cleanHeaderValue(defaultReferer)
        if cleaned.contains("#EXTINF") || cleaned.contains("#EXTM3U") {
            let m3u = parseM3U(lines, defaultUa: cleanDefaultUa, defaultRef: cleanDefaultRef, sourceName: sourceName)
            if !m3u.isEmpty { return m3u }
        }
        return parseGenreTxt(lines, defaultUa: cleanDefaultUa, defaultRef: cleanDefaultRef, sourceName: sourceName)
    }

    private static func cleanHeaderValue(_ raw: String) -> String {
        return raw
            .replacingOccurrences(of: "\r", with: " ")
            .replacingOccurrences(of: "\n", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func decodePercent(_ raw: String) -> String {
        if let decoded = raw.removingPercentEncoding {
            return cleanHeaderValue(decoded)
        }
        return cleanHeaderValue(raw)
    }

    private static func canonicalHeaderKey(_ raw: String) -> String {
        let k = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        switch k {
        case "user-agent", "http-user-agent":
            return "User-Agent"
        case "referer", "referrer", "http-referer", "http-referrer":
            return "Referer"
        case "origin", "http-origin":
            return "Origin"
        default:
            return raw.trimmingCharacters(in: .whitespacesAndNewlines)
        }
    }

    private static func parseHeaderPairs(_ raw: String, into target: inout [String: String]) {
        for part in raw.components(separatedBy: "&") {
            guard let eqIdx = part.firstIndex(of: "=") else { continue }
            let rawKey = String(part[..<eqIdx])
            let rawVal = String(part[part.index(after: eqIdx)...])
            let key = canonicalHeaderKey(rawKey)
            let val = decodePercent(rawVal)
            if !key.isEmpty && !val.isEmpty {
                target[key] = val
            }
        }
    }

    private static func splitPipeHeaders(_ rawUrl: String) -> (url: String, headers: [String: String]) {
        let trimmed = rawUrl.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let pipeIdx = trimmed.firstIndex(of: "|") else {
            return (trimmed, [:])
        }
        let cleanUrl = String(trimmed[..<pipeIdx]).trimmingCharacters(in: .whitespacesAndNewlines)
        let headerPart = String(trimmed[trimmed.index(after: pipeIdx)...])
        var headers: [String: String] = [:]
        parseHeaderPairs(headerPart, into: &headers)
        return (cleanUrl, headers)
    }

    private static func stripTxtLabelSuffix(_ rawUrl: String) -> String {
        var u = rawUrl.trimmingCharacters(in: .whitespacesAndNewlines)
        if let pipeIdx = u.firstIndex(of: "|") {
            let left = String(u[..<pipeIdx])
            let right = String(u[pipeIdx...])
            if let dIdx = left.firstIndex(of: "$") {
                let dist = left.distance(from: left.startIndex, to: dIdx)
                let afterIdx = left.index(after: dIdx)
                if dist > 8 && (afterIdx == left.endIndex || left[afterIdx] != "{") {
                    u = String(left[..<dIdx]).trimmingCharacters(in: .whitespacesAndNewlines) + right
                }
            }
            return u
        }
        if let dIdx = u.firstIndex(of: "$") {
            let dist = u.distance(from: u.startIndex, to: dIdx)
            let afterIdx = u.index(after: dIdx)
            if dist > 8 && (afterIdx == u.endIndex || u[afterIdx] != "{") {
                u = String(u[..<dIdx]).trimmingCharacters(in: .whitespacesAndNewlines)
            }
        }
        return u
    }

    private static func extractAttr(_ line: String, name: String) -> String {
        let pattern = "(?:^|\\s)" + NSRegularExpression.escapedPattern(for: name) + "=\"([^\"]*)\""
        if let regex = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive]),
           let match = regex.firstMatch(in: line, range: NSRange(line.startIndex..., in: line)),
           let range = Range(match.range(at: 1), in: line) {
            return String(line[range]).trimmingCharacters(in: .whitespacesAndNewlines)
        }
        return ""
    }

    private static func findExtinfComma(_ line: String) -> String.Index? {
        var inQuotes = false
        var lastOutside: String.Index? = nil
        var idx = line.startIndex
        while idx < line.endIndex {
            let ch = line[idx]
            if ch == "\"" {
                inQuotes.toggle()
            } else if ch == "," && !inQuotes {
                lastOutside = idx
            }
            idx = line.index(after: idx)
        }
        return lastOutside
    }

    private static func parseM3U(_ lines: [String], defaultUa: String, defaultRef: String, sourceName: String) -> [IptvChannel] {
        var order: [String] = []
        var map: [String: IptvChannel] = [:]

        var pendingName = ""
        var pendingGroup = "默认分组"
        var pendingLogo = ""
        var pendingExtinfHeaders: [String: String] = [:]
        var pendingOptionHeaders: [String: String] = [:]
        var pendingCatchup = IptvCatchupConfig()

        for rawLine in lines {
            let line = rawLine.trimmingCharacters(in: .whitespacesAndNewlines)
            if line.isEmpty { continue }

            if line.hasPrefix("#EXTINF") {
                pendingExtinfHeaders = [:]
                pendingOptionHeaders = [:]
                pendingCatchup = IptvCatchupConfig()
                pendingGroup = extractAttr(line, name: "group-title")
                if pendingGroup.isEmpty { pendingGroup = "默认分组" }
                pendingLogo = extractAttr(line, name: "tvg-logo")
                if let commaIdx = findExtinfComma(line) {
                    let attrsPart = String(line[..<commaIdx])
                    pendingName = String(line[line.index(after: commaIdx)...]).trimmingCharacters(in: .whitespacesAndNewlines)
                    let uaAttr = cleanHeaderValue(
                        extractAttr(attrsPart, name: "http-user-agent").isEmpty
                            ? extractAttr(attrsPart, name: "user-agent")
                            : extractAttr(attrsPart, name: "http-user-agent")
                    )
                    if !uaAttr.isEmpty { pendingExtinfHeaders["User-Agent"] = uaAttr }
                    let refCandidates = [
                        extractAttr(attrsPart, name: "http-referrer"),
                        extractAttr(attrsPart, name: "http-referer"),
                        extractAttr(attrsPart, name: "referrer"),
                        extractAttr(attrsPart, name: "referer")
                    ]
                    if let refAttr = refCandidates.map({ cleanHeaderValue($0) }).first(where: { !$0.isEmpty }) {
                        pendingExtinfHeaders["Referer"] = refAttr
                    }
                    let originCandidates = [
                        extractAttr(attrsPart, name: "http-origin"),
                        extractAttr(attrsPart, name: "origin")
                    ]
                    if let origAttr = originCandidates.map({ cleanHeaderValue($0) }).first(where: { !$0.isEmpty }) {
                        pendingExtinfHeaders["Origin"] = origAttr
                    }
                    let cuType = extractAttr(attrsPart, name: "catchup").lowercased()
                    let cuSrc = extractAttr(attrsPart, name: "catchup-source")
                    let cuDaysRaw = Int(extractAttr(attrsPart, name: "catchup-days")) ?? 7
                    if !cuType.isEmpty || !cuSrc.isEmpty {
                        pendingCatchup = IptvCatchupConfig(
                            type: cuType.isEmpty ? "default" : cuType,
                            source: cuSrc,
                            days: max(1, min(14, cuDaysRaw))
                        )
                    }
                } else {
                    pendingName = extractAttr(line, name: "tvg-name")
                }
                continue
            }

            if line.hasPrefix("#EXTGRP:") {
                let g = String(line.dropFirst(8)).trimmingCharacters(in: .whitespacesAndNewlines)
                if !g.isEmpty { pendingGroup = g }
                continue
            }

            if line.hasPrefix("#EXTVLCOPT:") {
                let opt = String(line.dropFirst(11)).trimmingCharacters(in: .whitespacesAndNewlines)
                if let eqIdx = opt.firstIndex(of: "=") {
                    let key = canonicalHeaderKey(String(opt[..<eqIdx]))
                    let val = cleanHeaderValue(String(opt[opt.index(after: eqIdx)...]))
                    if (key == "User-Agent" || key == "Referer" || key == "Origin"), !val.isEmpty {
                        pendingOptionHeaders[key] = val
                    }
                }
                continue
            }

            if line.hasPrefix("#KODIPROP:") {
                let prop = String(line.dropFirst(10)).trimmingCharacters(in: .whitespacesAndNewlines)
                if let eqIdx = prop.firstIndex(of: "=") {
                    let propKey = String(prop[..<eqIdx]).trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
                    let propVal = String(prop[prop.index(after: eqIdx)...]).trimmingCharacters(in: .whitespacesAndNewlines)
                    if propKey == "inputstream.adaptive.stream_headers" && !propVal.isEmpty {
                        parseHeaderPairs(propVal, into: &pendingOptionHeaders)
                    }
                }
                continue
            }

            if line.hasPrefix("#") { continue }
            let split = splitPipeHeaders(line)
            guard isHttpUrl(split.url) else { continue }

            var mergedHeaders: [String: String] = [:]
            if !defaultUa.isEmpty { mergedHeaders["User-Agent"] = defaultUa }
            if !defaultRef.isEmpty { mergedHeaders["Referer"] = defaultRef }
            for (k, v) in pendingExtinfHeaders { mergedHeaders[k] = v }
            for (k, v) in pendingOptionHeaders { mergedHeaders[k] = v }
            for (k, v) in split.headers { mergedHeaders[k] = v }

            let name = pendingName.isEmpty ? "未命名频道" : pendingName
            let group = pendingGroup.isEmpty ? "默认分组" : pendingGroup
            appendChannel(order: &order, map: &map, name: name, group: group, logo: pendingLogo, url: split.url, headers: mergedHeaders, sourceName: sourceName, catchup: pendingCatchup)

            pendingName = ""
            pendingLogo = ""
            pendingExtinfHeaders = [:]
            pendingOptionHeaders = [:]
            pendingCatchup = IptvCatchupConfig()
        }

        return order.compactMap { map[$0] }
    }

    private static func parseGenreTxt(_ lines: [String], defaultUa: String, defaultRef: String, sourceName: String) -> [IptvChannel] {
        var order: [String] = []
        var map: [String: IptvChannel] = [:]
        var currentGroup = "默认分组"

        for rawLine in lines {
            let line = rawLine.trimmingCharacters(in: .whitespacesAndNewlines)
            if line.isEmpty || line.hasPrefix("#") { continue }

            if line.contains("#genre#") {
                let g = line.components(separatedBy: ",").first?
                    .replacingOccurrences(of: "#genre#", with: "")
                    .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
                if !g.isEmpty { currentGroup = g }
                continue
            }

            guard let commaIdx = line.firstIndex(of: ",") else { continue }
            let name = String(line[..<commaIdx]).trimmingCharacters(in: .whitespacesAndNewlines)
            let urlPart = String(line[line.index(after: commaIdx)...]).trimmingCharacters(in: .whitespacesAndNewlines)
            guard !name.isEmpty, !urlPart.isEmpty else { continue }

            let candidateUrls = urlPart.components(separatedBy: "#")
            for u in candidateUrls {
                let stripped = stripTxtLabelSuffix(u)
                let split = splitPipeHeaders(stripped)
                if isHttpUrl(split.url) {
                    var mergedHeaders: [String: String] = [:]
                    if !defaultUa.isEmpty { mergedHeaders["User-Agent"] = defaultUa }
                    if !defaultRef.isEmpty { mergedHeaders["Referer"] = defaultRef }
                    for (k, v) in split.headers { mergedHeaders[k] = v }
                    appendChannel(order: &order, map: &map, name: name, group: currentGroup, logo: "", url: split.url, headers: mergedHeaders, sourceName: sourceName, catchup: IptvCatchupConfig())
                }
            }
        }

        return order.compactMap { map[$0] }
    }

    private static func appendChannel(
        order: inout [String],
        map: inout [String: IptvChannel],
        name: String,
        group: String,
        logo: String,
        url: String,
        headers: [String: String],
        sourceName: String,
        catchup: IptvCatchupConfig
    ) {
        let key = "\(group)|\(name)"
        if var existing = map[key] {
            if let existingIdx = existing.urls.firstIndex(of: url) {
                while existing.streamHeaders.count < existing.urls.count {
                    existing.streamHeaders.append([:])
                }
                while existing.lineSourceNames.count < existing.urls.count {
                    existing.lineSourceNames.append("")
                }
                while existing.lineCatchups.count < existing.urls.count {
                    existing.lineCatchups.append(IptvCatchupConfig())
                }
                for (k, v) in headers where existing.streamHeaders[existingIdx][k] == nil {
                    existing.streamHeaders[existingIdx][k] = v
                }
                if existing.lineSourceNames[existingIdx].isEmpty && !sourceName.isEmpty {
                    existing.lineSourceNames[existingIdx] = sourceName
                }
                if !existing.lineCatchups[existingIdx].isSupported && catchup.isSupported {
                    existing.lineCatchups[existingIdx] = catchup
                }
            } else {
                existing.urls.append(url)
                existing.streamHeaders.append(headers)
                existing.lineSourceNames.append(sourceName)
                existing.lineCatchups.append(catchup)
            }
            if existing.logo.isEmpty && !logo.isEmpty {
                existing.logo = logo
            }
            map[key] = existing
        } else {
            order.append(key)
            map[key] = IptvChannel(
                name: name,
                group: group,
                logo: logo,
                urls: [url],
                streamHeaders: [headers],
                lineSourceNames: [sourceName],
                lineCatchups: [catchup]
            )
        }
    }

    static func mergePlaylists(_ lists: [[IptvChannel]]) -> [IptvChannel] {
        var order: [String] = []
        var map: [String: IptvChannel] = [:]
        for list in lists {
            for ch in list {
                for (idx, u) in ch.urls.enumerated() {
                    let hdr = ch.headers(at: idx)
                    let sn = ch.sourceName(at: idx)
                    let cu = ch.lineCatchups.indices.contains(idx) ? ch.lineCatchups[idx] : IptvCatchupConfig()
                    appendChannel(order: &order, map: &map, name: ch.name, group: ch.group, logo: ch.logo, url: u, headers: hdr, sourceName: sn, catchup: cu)
                }
            }
        }
        return order.compactMap { map[$0] }
    }

    private static func isHttpUrl(_ s: String) -> Bool {
        let lower = s.lowercased()
        return lower.hasPrefix("http://") || lower.hasPrefix("https://")
    }

    static func mergeLocalWithCloud(cloud: [IptvSource], local: [IptvSource], limit: Int = 30) -> [IptvSource] {
        var result: [IptvSource] = []
        var seen = Set<String>()

        for item in cloud + local {
            let norm = item.url.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            guard !norm.isEmpty, !seen.contains(norm) else { continue }
            seen.insert(norm)
            result.append(item)
            if result.count >= limit { break }
        }
        return result
    }
}
