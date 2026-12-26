import Foundation
import Network

// MARK: - Discovered LAN Apple TV

struct DiscoveredLanTv: Identifiable, Hashable {
    var id: String { name }
    let name: String
    let endpoint: NWEndpoint
}

// MARK: - Zero-Dependency Bonjour Browser + LAN HTTP Push Client

@MainActor
final class LanCastClient: ObservableObject {
    static let shared = LanCastClient()
    static let serviceType = "_yunzhongtv._tcp"

    @Published private(set) var discoveredTvs: [DiscoveredLanTv] = []
    private var browser: NWBrowser? = nil
    private let queue = DispatchQueue(label: "com.weyhall.yunzhong.lancast.browser", qos: .utility)

    private init() {}

    func startBrowsing() {
        guard browser == nil else { return }
        let params = NWParameters()
        params.includePeerToPeer = true
        let b = NWBrowser(for: .bonjour(type: Self.serviceType, domain: nil), using: params)
        b.browseResultsChangedHandler = { [weak self] results, _ in
            let list = results.compactMap { result -> DiscoveredLanTv? in
                if case let .service(name, _, _, _) = result.endpoint {
                    return DiscoveredLanTv(name: name, endpoint: result.endpoint)
                }
                return nil
            }
            Task { @MainActor [weak self] in
                self?.discoveredTvs = list
            }
        }
        b.stateUpdateHandler = { [weak self] state in
            if case .failed = state {
                Task { @MainActor [weak self] in
                    self?.stopBrowsing()
                }
            }
        }
        browser = b
        b.start(queue: queue)
    }

    func stopBrowsing() {
        browser?.cancel()
        browser = nil
    }

    func pushMedia(_ item: MediaItem, manualHost: String = "") async -> Bool {
        let payload: [String: Any] = [
            "id": UUID().uuidString,
            "type": "media",
            "title": item.title,
            "mediaType": item.mediaType,
            "sourceId": item.sourceId,
            "bgmId": item.bgmId,
            "tmdbId": item.tmdbId,
            "tmdbType": item.tmdbType,
            "cover": item.cover
        ]
        return await sendPushPayload(payload, manualHost: manualHost)
    }

    func pushIptv(name: String, url: String, manualHost: String = "") async -> Bool {
        let payload: [String: Any] = [
            "id": UUID().uuidString,
            "type": "iptv",
            "iptvName": name,
            "iptvUrl": url
        ]
        return await sendPushPayload(payload, manualHost: manualHost)
    }

    private func sendPushPayload(_ dict: [String: Any], manualHost: String) async -> Bool {
        guard let body = try? JSONSerialization.data(withJSONObject: dict) else { return false }

        let trimmedManual = manualHost.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmedManual.isEmpty {
            let normalized = trimmedManual.hasPrefix("http://") || trimmedManual.hasPrefix("https://")
                ? trimmedManual
                : "http://\(trimmedManual)"
            if let base = URL(string: normalized),
               let url = URL(string: "/push", relativeTo: base)?.absoluteURL {
                var req = URLRequest(url: url)
                req.httpMethod = "POST"
                req.timeoutInterval = 1.6
                req.setValue("application/json", forHTTPHeaderField: "Content-Type")
                req.httpBody = body
                if let (_, resp) = try? await URLSession.shared.data(for: req),
                   let http = resp as? HTTPURLResponse,
                   (200..<300).contains(http.statusCode) {
                    return true
                }
            }
        }

        if let tv = discoveredTvs.first {
            return await sendRawHttpPost(to: tv.endpoint, path: "/push", body: body)
        }
        return false
    }

    private func sendRawHttpPost(to endpoint: NWEndpoint, path: String, body: Data) async -> Bool {
        let headers = [
            "POST \(path) HTTP/1.1",
            "Host: yunzhong-tv.local",
            "Content-Type: application/json",
            "Content-Length: \(body.count)",
            "Connection: close",
            "",
            ""
        ].joined(separator: "\r\n")
        var requestData = Data(headers.utf8)
        requestData.append(body)

        return await withCheckedContinuation { cont in
            let done = LockedState(false)
            let conn = NWConnection(to: endpoint, using: .tcp)
            let q = DispatchQueue(label: "com.weyhall.yunzhong.lancast.send")

            let finish: (Bool) -> Void = { ok in
                let shouldResume = done.withValue { flag -> Bool in
                    if flag { return false }
                    flag = true
                    return true
                }
                if shouldResume {
                    conn.cancel()
                    cont.resume(returning: ok)
                }
            }

            q.asyncAfter(deadline: .now() + 1.8) {
                finish(false)
            }

            conn.stateUpdateHandler = { state in
                switch state {
                case .ready:
                    conn.send(content: requestData, completion: .contentProcessed { sendErr in
                        if sendErr != nil {
                            finish(false)
                            return
                        }
                        conn.receive(minimumIncompleteLength: 1, maximumLength: 2048) { data, _, _, _ in
                            let txt = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
                            finish(txt.contains(" 200 ") || txt.contains("\"ok\":true"))
                        }
                    })
                case .failed, .cancelled:
                    finish(false)
                default:
                    break
                }
            }
            conn.start(queue: q)
        }
    }
}
