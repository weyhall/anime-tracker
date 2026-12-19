import Foundation

enum IptvParser {
    static func parse(_ rawText: String) -> [IptvChannel] {
        let cleaned = rawText
            .replacingOccurrences(of: "\u{FEFF}", with: "")
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")

        let lines = cleaned.components(separatedBy: "\n")
        if cleaned.contains("#EXTINF") || cleaned.contains("#EXTM3U") {
            let m3u = parseM3U(lines)
            if !m3u.isEmpty { return m3u }
        }
        return parseGenreTxt(lines)
    }

    private static func extractAttr(_ line: String, name: String) -> String {
        let pattern = "\(name)=\"([^\"]*)\""
        if let regex = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive]),
           let match = regex.firstMatch(in: line, range: NSRange(line.startIndex..., in: line)),
           let range = Range(match.range(at: 1), in: line) {
            return String(line[range]).trimmingCharacters(in: .whitespacesAndNewlines)
        }
        return ""
    }

    private static func parseM3U(_ lines: [String]) -> [IptvChannel] {
        var order: [String] = []
        var map: [String: IptvChannel] = [:]

        var pendingName = ""
        var pendingGroup = "默认分组"
        var pendingLogo = ""

        for rawLine in lines {
            let line = rawLine.trimmingCharacters(in: .whitespacesAndNewlines)
            if line.isEmpty { continue }

            if line.hasPrefix("#EXTINF") {
                pendingGroup = extractAttr(line, name: "group-title")
                if pendingGroup.isEmpty { pendingGroup = "默认分组" }
                pendingLogo = extractAttr(line, name: "tvg-logo")
                if let commaIdx = line.lastIndex(of: ",") {
                    pendingName = String(line[line.index(after: commaIdx)...]).trimmingCharacters(in: .whitespacesAndNewlines)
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

            if line.hasPrefix("#") { continue }
            guard isHttpUrl(line) else { continue }

            let name = pendingName.isEmpty ? "未命名频道" : pendingName
            let group = pendingGroup.isEmpty ? "默认分组" : pendingGroup
            appendChannel(order: &order, map: &map, name: name, group: group, logo: pendingLogo, url: line)

            pendingName = ""
            pendingLogo = ""
        }

        return order.compactMap { map[$0] }
    }

    private static func parseGenreTxt(_ lines: [String]) -> [IptvChannel] {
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
                let trimmed = u.trimmingCharacters(in: .whitespacesAndNewlines)
                if isHttpUrl(trimmed) {
                    appendChannel(order: &order, map: &map, name: name, group: currentGroup, logo: "", url: trimmed)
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
        url: String
    ) {
        let key = "\(group)|\(name)"
        if var existing = map[key] {
            if !existing.urls.contains(url) {
                existing.urls.append(url)
            }
            if existing.logo.isEmpty && !logo.isEmpty {
                existing.logo = logo
            }
            map[key] = existing
        } else {
            order.append(key)
            map[key] = IptvChannel(name: name, group: group, logo: logo, urls: [url])
        }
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
