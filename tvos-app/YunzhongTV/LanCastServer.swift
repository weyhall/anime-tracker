import Darwin
import Foundation
import Network

extension Notification.Name {
    static let yunzhongLanPushReceived = Notification.Name("yunzhongLanPushReceived")
    static let yunzhongLanSourceUploaded = Notification.Name("yunzhongLanSourceUploaded")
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
        if method == "GET" && path == "/upload" {
            sendResponse(conn: conn, status: "200 OK", body: Self.uploadPageHtml, contentType: "text/html; charset=utf-8")
            return
        }
        if method == "GET" && path == "/logs.txt" {
            let report = DiagnosticLogStore.shared.buildReport(appName: "云中TV Apple TV")
            sendResponse(conn: conn, status: "200 OK", body: report, contentType: "text/plain; charset=utf-8")
            return
        }
        if method == "GET" && path == "/logs" {
            let report = DiagnosticLogStore.shared.buildReport(appName: "云中TV Apple TV")
                .replacingOccurrences(of: "&", with: "&amp;")
                .replacingOccurrences(of: "<", with: "&lt;")
                .replacingOccurrences(of: ">", with: "&gt;")
            let html = """
            <!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
            <title>云中TV · 诊断日志</title>
            <style>body{margin:0;padding:18px;background:#0b0f16;color:#f1f5f9;font-family:-apple-system,system-ui,sans-serif}
            a,button{background:#17cf97;color:#041510;border:none;border-radius:999px;padding:9px 16px;font-weight:700;text-decoration:none;font-size:14px;display:inline-block;margin-right:8px}
            pre{white-space:pre-wrap;word-break:break-all;background:#161b25;border:1px solid #2b3545;border-radius:12px;padding:12px;font-size:12px;line-height:1.5}</style></head>
            <body><h2 style="margin-top:0">云中TV · 电视诊断日志</h2>
            <p><a href="/logs.txt" download="yunzhongtv-tvos-logs.txt">下载日志文件</a><button onclick="navigator.clipboard?.writeText(document.getElementById('log').innerText)">复制全部</button></p>
            <pre id="log">\(report)</pre></body></html>
            """
            sendResponse(conn: conn, status: "200 OK", body: html, contentType: "text/html; charset=utf-8")
            return
        }
        if method == "POST" && path == "/upload-source" {
            guard let dict = try? JSONSerialization.jsonObject(with: body) as? [String: Any] else {
                sendResponse(conn: conn, status: "400 Bad Request", body: #"{"ok":false,"error":"invalid json"}"#)
                return
            }
            DispatchQueue.main.async {
                NotificationCenter.default.post(name: .yunzhongLanSourceUploaded, object: dict)
            }
            sendResponse(conn: conn, status: "200 OK", body: #"{"ok":true}"#)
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

    private func sendResponse(conn: NWConnection, status: String, body: String, contentType: String = "application/json; charset=utf-8") {
        let bodyData = Data(body.utf8)
        let header = [
            "HTTP/1.1 \(status)",
            "Content-Type: \(contentType)",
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

    private static let uploadPageHtml = """
    <!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"/>
    <meta name="viewport" content="width=device-width,initial-scale=1"/>
    <title>云中TV · 手机扫码传源</title>
    <style>*{box-sizing:border-box}body{margin:0;padding:20px;background:#0b0f16;color:#f1f5f9;font-family:-apple-system,system-ui,sans-serif}
    .card{max-width:440px;margin:0 auto;background:#161b25;border:1px solid #2b3545;border-radius:18px;padding:20px}
    input,select{width:100%;padding:11px 12px;border-radius:10px;border:1px solid #334155;background:#0f172a;color:#fff;margin-bottom:10px;font-size:15px}
    button{width:100%;padding:12px;border:none;border-radius:999px;background:linear-gradient(135deg,#17cf97,#0bc5da);color:#041510;font-weight:700;font-size:16px}
    .msg{margin-top:12px;text-align:center;font-size:14px;color:#17cf97}a{color:#38bdf8}</style></head>
    <body><div class="card"><h2 style="margin-top:0">云中TV · 传直播源到电视</h2>
    <select id="mode" onchange="toggle()"><option value="url">M3U / TXT 订阅链接</option><option value="xtream">Xtream Codes 账号</option><option value="epg">XMLTV EPG 链接</option></select>
    <input id="name" placeholder="备注名称（可选）"/>
    <div id="urlBox"><input id="url" placeholder="https://..."/></div>
    <div id="xtBox" style="display:none"><input id="server" placeholder="服务器 http://host:port"/><input id="user" placeholder="用户名"/><input id="pass" type="password" placeholder="密码"/></div>
    <button onclick="send()">一键发送到 Apple TV</button>
    <div id="msg" class="msg"></div>
    <p style="text-align:center;margin-top:18px"><a href="/logs">查看/下载电视诊断日志 →</a></p></div>
    <script>
    function toggle(){var m=document.getElementById('mode').value;document.getElementById('urlBox').style.display=m==='xtream'?'none':'block';document.getElementById('xtBox').style.display=m==='xtream'?'block':'none';}
    async function send(){var g=function(id){return document.getElementById(id).value;};var m=g('mode');var body={mode:m,name:g('name'),url:g('url'),server:g('server'),username:g('user'),password:g('pass')};
    var r=await fetch('/upload-source',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    document.getElementById('msg').textContent=r.ok?'已发送！请查看电视屏幕':'发送失败';}
    </script></body></html>
    """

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
