import Darwin
import Foundation
import Network

extension Notification.Name {
    static let yunzhongLanPushReceived = Notification.Name("yunzhongLanPushReceived")
}

// MARK: - Zero-Dependency HTTP/1.1 LAN Cast Receiver (Leaflow McpHttpServer-inspired)

final class LanCastServer: ObservableObject {
    static let shared = LanCastServer()
    static let defaultPort: UInt16 = 18765
    static let serviceType = "_yunzhongtv._tcp"

    @Published private(set) var isRunning: Bool = false
    @Published private(set) var port: UInt16 = defaultPort
    @Published private(set) var localAddress: String = ""

    private let queue = DispatchQueue(label: "com.weyhall.yunzhong.lancast.server", qos: .userInitiated, attributes: .concurrent)
    private var listener: NWListener? = nil

    private init() {}

    func start(port requestedPort: UInt16 = defaultPort) {
        guard listener == nil else { return }
        guard let nwPort = NWEndpoint.Port(rawValue: requestedPort) else { return }
        do {
            let params = NWParameters.tcp
            params.allowLocalEndpointReuse = true
            let l = try NWListener(using: params, on: nwPort)
            let deviceName = ProcessInfo.processInfo.hostName
            l.service = NWListener.Service(name: "云中TV-\(deviceName.prefix(16))", type: Self.serviceType)
            l.stateUpdateHandler = { [weak self] state in
                DispatchQueue.main.async {
                    guard let self = self else { return }
                    switch state {
                    case .ready:
                        self.isRunning = true
                        self.port = l.port?.rawValue ?? requestedPort
                        let ip = Self.localWiFiIPAddress() ?? "局域网IP"
                        self.localAddress = "http://\(ip):\(self.port)"
                    case .failed, .cancelled:
                        self.isRunning = false
                        self.localAddress = ""
                        self.listener = nil
                    default:
                        break
                    }
                }
            }
            l.newConnectionHandler = { [weak self] conn in
                self?.handleConnection(conn)
            }
            listener = l
            l.start(queue: queue)
        } catch {
            DispatchQueue.main.async {
                self.isRunning = false
                self.localAddress = ""
            }
        }
    }

    func stop() {
        listener?.cancel()
        listener = nil
        DispatchQueue.main.async {
            self.isRunning = false
            self.localAddress = ""
        }
    }

    private func handleConnection(_ conn: NWConnection) {
        conn.start(queue: queue)
        receiveRequest(conn: conn, buffer: Data())
    }

    private func receiveRequest(conn: NWConnection, buffer: Data) {
        conn.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] chunk, _, isComplete, error in
            guard let self = self else {
                conn.cancel()
                return
            }
            if error != nil {
                conn.cancel()
                return
            }
            var nextBuf = buffer
            if let chunk = chunk, !chunk.isEmpty {
                nextBuf.append(chunk)
            }
            if nextBuf.count > 256 * 1024 {
                self.sendResponse(conn: conn, status: "413 Payload Too Large", body: #"{"ok":false,"error":"too large"}"#)
                return
            }
            let sep = Data("\r\n\r\n".utf8)
            if let range = nextBuf.range(of: sep) {
                let headerData = nextBuf.subdata(in: 0..<range.lowerBound)
                let bodyStart = nextBuf.subdata(in: range.upperBound..<nextBuf.count)
                let headerText = String(data: headerData, encoding: .utf8) ?? ""
                let lines = headerText.components(separatedBy: "\r\n")
                let requestLine = lines.first ?? ""
                var contentLength = 0
                for line in lines.dropFirst() {
                    let lower = line.lowercased()
                    if lower.hasPrefix("content-length:") {
                        let val = line.dropFirst("content-length:".count).trimmingCharacters(in: .whitespaces)
                        contentLength = max(0, Int(val) ?? 0)
                    }
                }
                if bodyStart.count >= contentLength || isComplete {
                    let body = contentLength > 0 ? bodyStart.prefix(contentLength) : Data()
                    self.route(requestLine: requestLine, body: Data(body), conn: conn)
                    return
                }
            }
            if isComplete {
                self.sendResponse(conn: conn, status: "400 Bad Request", body: #"{"ok":false}"#)
                return
            }
            self.receiveRequest(conn: conn, buffer: nextBuf)
        }
    }

    private func route(requestLine: String, body: Data, conn: NWConnection) {
        let parts = requestLine.split(separator: " ")
        let method = parts.first.map(String.init)?.uppercased() ?? ""
        let path = parts.count > 1 ? String(parts[1]).components(separatedBy: "?").first ?? "/" : "/"

        if method == "OPTIONS" {
            sendResponse(conn: conn, status: "204 No Content", body: "")
            return
        }
        if method == "GET" && (path == "/health" || path == "/") {
            sendResponse(conn: conn, status: "200 OK", body: #"{"ok":true,"service":"yunzhongtv-lancast","port":\#(port)}"#)
            return
        }
        if method == "POST" && path == "/push" {
            guard let dict = try? JSONSerialization.jsonObject(with: body) as? [String: Any],
                  let payload = TvPushPayload.fromDict(dict) else {
                sendResponse(conn: conn, status: "400 Bad Request", body: #"{"ok":false,"error":"invalid payload"}"#)
                return
            }
            DispatchQueue.main.async {
                NotificationCenter.default.post(name: .yunzhongLanPushReceived, object: payload)
            }
            sendResponse(conn: conn, status: "200 OK", body: #"{"ok":true}"#)
            return
        }
        sendResponse(conn: conn, status: "404 Not Found", body: #"{"ok":false,"error":"not found"}"#)
    }

    private func sendResponse(conn: NWConnection, status: String, body: String) {
        let bodyData = Data(body.utf8)
        let header = [
            "HTTP/1.1 \(status)",
            "Content-Type: application/json; charset=utf-8",
            "Content-Length: \(bodyData.count)",
            "Access-Control-Allow-Origin: *",
            "Access-Control-Allow-Methods: GET, POST, OPTIONS",
            "Access-Control-Allow-Headers: Content-Type",
            "Connection: close",
            "",
            ""
        ].joined(separator: "\r\n")
        var data = Data(header.utf8)
        data.append(bodyData)
        conn.send(content: data, completion: .contentProcessed { _ in
            conn.cancel()
        })
    }

    static func localWiFiIPAddress() -> String? {
        var ifaddr: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&ifaddr) == 0, let firstAddr = ifaddr else { return nil }
        defer { freeifaddrs(ifaddr) }
        var fallback: String? = nil
        var ptr: UnsafeMutablePointer<ifaddrs>? = firstAddr
        while let current = ptr {
            let iface = current.pointee
            let addrFamily = iface.ifa_addr.pointee.sa_family
            if addrFamily == UInt8(AF_INET) {
                let name = String(cString: iface.ifa_name)
                if name == "en0" || name == "en1" || name == "eth0" {
                    var hostname = [CChar](repeating: 0, count: Int(NI_MAXHOST))
                    getnameinfo(
                        iface.ifa_addr,
                        socklen_t(iface.ifa_addr.pointee.sa_len),
                        &hostname,
                        socklen_t(hostname.count),
                        nil,
                        0,
                        NI_NUMERICHOST
                    )
                    let ip = String(cString: hostname)
                    if !ip.hasPrefix("127.") && !ip.isEmpty {
                        if name == "en0" { return ip }
                        fallback = ip
                    }
                }
            }
            ptr = iface.ifa_next
        }
        return fallback
    }
}
