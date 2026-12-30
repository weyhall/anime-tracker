package com.weyhall.animetracker.tv;

import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.Charset;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Enumeration;
import java.util.List;
import java.util.Locale;

/**
 * Pure Java 8 / API 21+ LAN HTTP server for phone QR source upload & diagnostic log export.
 */
public final class LanTransferServer {
    public static final int DEFAULT_PORT = 18766;
    private static final Charset UTF8 = Charset.forName("UTF-8");

    public interface OnSourceUploadedListener {
        void onSourceUploaded(JSONObject payload);
    }

    public static final class DiagnosticLogBuffer {
        private static final int MAX_ENTRIES = 150;
        private static final List<String> ENTRIES = new ArrayList<String>();

        private DiagnosticLogBuffer() {
        }

        public static synchronized void log(String category, String message) {
            SimpleDateFormat sdf = new SimpleDateFormat("HH:mm:ss", Locale.US);
            String cat = (category == null || category.trim().isEmpty()) ? "APP" : category.trim();
            String msg = message == null ? "" : message;
            ENTRIES.add("[" + sdf.format(new Date()) + "] [" + cat + "] " + msg);
            while (ENTRIES.size() > MAX_ENTRIES) {
                ENTRIES.remove(0);
            }
        }

        public static synchronized String buildReport(String appName) {
            StringBuilder sb = new StringBuilder();
            sb.append(appName == null ? "云中TV Android TV" : appName).append(" 诊断日志\n");
            sb.append("生成时间: ").append(new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(new Date())).append('\n');
            sb.append("Android API: ").append(android.os.Build.VERSION.SDK_INT)
                    .append(" (").append(android.os.Build.MANUFACTURER).append(' ').append(android.os.Build.MODEL).append(")\n");
            sb.append("记录条数: ").append(ENTRIES.size()).append('\n');
            sb.append("----------------------------------------\n");
            if (ENTRIES.isEmpty()) {
                sb.append("(暂无播放或传输事件日志)\n");
            } else {
                for (int i = ENTRIES.size() - 1; i >= 0; i--) {
                    sb.append(ENTRIES.get(i)).append('\n');
                }
            }
            return sb.toString();
        }
    }

    private final OnSourceUploadedListener listener;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private volatile boolean running = false;
    private ServerSocket serverSocket;
    private Thread acceptThread;
    private int boundPort = DEFAULT_PORT;

    public LanTransferServer(OnSourceUploadedListener listener) {
        this.listener = listener;
    }

    public synchronized void start() {
        if (running) return;
        running = true;
        acceptThread = new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    try {
                        serverSocket = new ServerSocket(DEFAULT_PORT);
                    } catch (Exception busy) {
                        serverSocket = new ServerSocket(0);
                    }
                    boundPort = serverSocket.getLocalPort();
                    DiagnosticLogBuffer.log("LAN", "扫码传源服务已启动，端口 " + boundPort);
                    while (running && serverSocket != null && !serverSocket.isClosed()) {
                        final Socket client = serverSocket.accept();
                        Thread worker = new Thread(new Runnable() {
                            @Override
                            public void run() {
                                handleClient(client);
                            }
                        }, "LanTransferWorker");
                        worker.setDaemon(true);
                        worker.start();
                    }
                } catch (Exception ignored) {
                    // Socket closed on stop()
                }
            }
        }, "LanTransferAccept");
        acceptThread.setDaemon(true);
        acceptThread.start();
    }

    public synchronized void stop() {
        running = false;
        if (serverSocket != null) {
            try {
                serverSocket.close();
            } catch (Exception ignored) {
            }
            serverSocket = null;
        }
    }

    public int getPort() {
        return boundPort;
    }

    public String getBaseAddress() {
        String ip = getLocalIpv4Address();
        if (ip == null || ip.isEmpty()) ip = "127.0.0.1";
        return "http://" + ip + ":" + boundPort;
    }

    private void handleClient(Socket socket) {
        try {
            socket.setSoTimeout(8000);
            InputStream in = socket.getInputStream();
            ByteArrayOutputStream headerBuf = new ByteArrayOutputStream();
            int prev3 = 0, prev2 = 0, prev1 = 0, cur;
            while ((cur = in.read()) != -1) {
                headerBuf.write(cur);
                if (headerBuf.size() > 32768) {
                    sendResponse(socket, "413 Payload Too Large", "application/json; charset=utf-8", "{\"ok\":false}");
                    return;
                }
                if (prev3 == '\r' && prev2 == '\n' && prev1 == '\r' && cur == '\n') {
                    break;
                }
                prev3 = prev2;
                prev2 = prev1;
                prev1 = cur;
            }
            String headerText = new String(headerBuf.toByteArray(), UTF8);
            String[] lines = headerText.split("\r\n");
            if (lines.length == 0) {
                sendResponse(socket, "400 Bad Request", "application/json; charset=utf-8", "{\"ok\":false}");
                return;
            }
            String[] reqParts = lines[0].split(" ");
            String method = reqParts.length > 0 ? reqParts[0].toUpperCase(Locale.US) : "";
            String rawPath = reqParts.length > 1 ? reqParts[1] : "/";
            int qIdx = rawPath.indexOf('?');
            String path = qIdx >= 0 ? rawPath.substring(0, qIdx) : rawPath;

            int contentLength = 0;
            for (int i = 1; i < lines.length; i++) {
                String low = lines[i].toLowerCase(Locale.US);
                if (low.startsWith("content-length:")) {
                    try {
                        contentLength = Math.max(0, Integer.parseInt(lines[i].substring(15).trim()));
                    } catch (Exception ignored) {
                    }
                }
            }
            if (contentLength > 131072) {
                sendResponse(socket, "413 Payload Too Large", "application/json; charset=utf-8", "{\"ok\":false}");
                return;
            }
            byte[] bodyBytes = new byte[contentLength];
            int readTotal = 0;
            while (readTotal < contentLength) {
                int n = in.read(bodyBytes, readTotal, contentLength - readTotal);
                if (n <= 0) break;
                readTotal += n;
            }
            String bodyText = new String(bodyBytes, 0, readTotal, UTF8);

            if ("OPTIONS".equals(method)) {
                sendResponse(socket, "204 No Content", "text/plain; charset=utf-8", "");
                return;
            }
            if ("GET".equals(method) && ("/health".equals(path) || "/".equals(path))) {
                sendResponse(socket, "200 OK", "application/json; charset=utf-8",
                        "{\"ok\":true,\"service\":\"yunzhongtv-android-transfer\",\"port\":" + boundPort + "}");
                return;
            }
            if ("GET".equals(method) && "/upload".equals(path)) {
                sendResponse(socket, "200 OK", "text/html; charset=utf-8", UPLOAD_PAGE_HTML);
                return;
            }
            if ("GET".equals(method) && "/logs.txt".equals(path)) {
                String report = DiagnosticLogBuffer.buildReport("云中TV Android TV");
                sendResponse(socket, "200 OK", "text/plain; charset=utf-8", report);
                return;
            }
            if ("GET".equals(method) && "/logs".equals(path)) {
                String escaped = DiagnosticLogBuffer.buildReport("云中TV Android TV")
                        .replace("&", "&amp;")
                        .replace("<", "&lt;")
                        .replace(">", "&gt;");
                String html = "<!DOCTYPE html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\"/>"
                        + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"/>"
                        + "<title>云中TV · 诊断日志</title>"
                        + "<style>body{margin:0;padding:18px;background:#0b0f16;color:#f1f5f9;font-family:system-ui,sans-serif}"
                        + "a,button{background:#17cf97;color:#041510;border:none;border-radius:999px;padding:9px 16px;font-weight:700;text-decoration:none;font-size:14px;display:inline-block;margin-right:8px}"
                        + "pre{white-space:pre-wrap;word-break:break-all;background:#161b25;border:1px solid #2b3545;border-radius:12px;padding:12px;font-size:12px;line-height:1.5}</style></head>"
                        + "<body><h2 style=\"margin-top:0\">云中TV · Android TV 诊断日志</h2>"
                        + "<p><a href=\"/logs.txt\" download=\"yunzhongtv-android-logs.txt\">下载日志文件</a>"
                        + "<button onclick=\"navigator.clipboard&&navigator.clipboard.writeText(document.getElementById('log').innerText)\">复制全部</button></p>"
                        + "<pre id=\"log\">" + escaped + "</pre></body></html>";
                sendResponse(socket, "200 OK", "text/html; charset=utf-8", html);
                return;
            }
            if ("POST".equals(method) && "/upload-source".equals(path)) {
                final JSONObject json = new JSONObject(bodyText);
                if (listener != null) {
                    mainHandler.post(new Runnable() {
                        @Override
                        public void run() {
                            listener.onSourceUploaded(json);
                        }
                    });
                }
                sendResponse(socket, "200 OK", "application/json; charset=utf-8", "{\"ok\":true}");
                return;
            }
            sendResponse(socket, "404 Not Found", "application/json; charset=utf-8", "{\"ok\":false,\"error\":\"not found\"}");
        } catch (Exception ignored) {
            try {
                sendResponse(socket, "400 Bad Request", "application/json; charset=utf-8", "{\"ok\":false}");
            } catch (Exception ignored2) {
            }
        } finally {
            try {
                socket.close();
            } catch (Exception ignored) {
            }
        }
    }

    private void sendResponse(Socket socket, String status, String contentType, String body) throws Exception {
        byte[] bodyBytes = body.getBytes(UTF8);
        String header = "HTTP/1.1 " + status + "\r\n"
                + "Content-Type: " + contentType + "\r\n"
                + "Content-Length: " + bodyBytes.length + "\r\n"
                + "Access-Control-Allow-Origin: *\r\n"
                + "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
                + "Access-Control-Allow-Headers: Content-Type\r\n"
                + "Connection: close\r\n\r\n";
        BufferedOutputStream out = new BufferedOutputStream(socket.getOutputStream());
        out.write(header.getBytes(UTF8));
        out.write(bodyBytes);
        out.flush();
    }

    public static String getLocalIpv4Address() {
        String fallback = null;
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            while (ifaces != null && ifaces.hasMoreElements()) {
                NetworkInterface nif = ifaces.nextElement();
                if (!nif.isUp() || nif.isLoopback()) continue;
                String nifName = nif.getName() == null ? "" : nif.getName().toLowerCase(Locale.US);
                Enumeration<InetAddress> addrs = nif.getInetAddresses();
                while (addrs.hasMoreElements()) {
                    InetAddress addr = addrs.nextElement();
                    if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) {
                        String ip = addr.getHostAddress();
                        if (ip != null && !ip.startsWith("127.")) {
                            if (nifName.startsWith("wlan") || nifName.startsWith("eth")) {
                                return ip;
                            }
                            fallback = ip;
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return fallback;
    }

    private static final String UPLOAD_PAGE_HTML =
            "<!DOCTYPE html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\"/>"
                    + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"/>"
                    + "<title>云中TV · 手机扫码传源</title>"
                    + "<style>*{box-sizing:border-box}body{margin:0;padding:20px;background:#0b0f16;color:#f1f5f9;font-family:system-ui,sans-serif}"
                    + ".card{max-width:440px;margin:0 auto;background:#161b25;border:1px solid #2b3545;border-radius:18px;padding:20px}"
                    + "input,select{width:100%;padding:11px 12px;border-radius:10px;border:1px solid #334155;background:#0f172a;color:#fff;margin-bottom:10px;font-size:15px}"
                    + "button{width:100%;padding:12px;border:none;border-radius:999px;background:linear-gradient(135deg,#17cf97,#0bc5da);color:#041510;font-weight:700;font-size:16px}"
                    + ".msg{margin-top:12px;text-align:center;font-size:14px;color:#17cf97}a{color:#38bdf8}</style></head>"
                    + "<body><div class=\"card\"><h2 style=\"margin-top:0\">云中TV · 传直播源到电视</h2>"
                    + "<select id=\"mode\" onchange=\"toggle()\"><option value=\"url\">M3U / TXT 订阅链接</option>"
                    + "<option value=\"xtream\">Xtream Codes 账号</option><option value=\"epg\">XMLTV EPG 链接</option></select>"
                    + "<input id=\"name\" placeholder=\"备注名称（可选）\"/>"
                    + "<div id=\"urlBox\"><input id=\"url\" placeholder=\"https://...\"/></div>"
                    + "<div id=\"xtBox\" style=\"display:none\"><input id=\"server\" placeholder=\"服务器 http://host:port\"/>"
                    + "<input id=\"user\" placeholder=\"用户名\"/><input id=\"pass\" type=\"password\" placeholder=\"密码\"/></div>"
                    + "<button onclick=\"send()\">一键发送到 Android TV</button>"
                    + "<div id=\"msg\" class=\"msg\"></div>"
                    + "<p style=\"text-align:center;margin-top:18px\"><a href=\"/logs\">查看/下载电视诊断日志 →</a></p></div>"
                    + "<script>function toggle(){var m=document.getElementById('mode').value;"
                    + "document.getElementById('urlBox').style.display=m==='xtream'?'none':'block';"
                    + "document.getElementById('xtBox').style.display=m==='xtream'?'block':'none';}"
                    + "async function send(){var g=function(id){return document.getElementById(id).value;};"
                    + "var body={mode:g('mode'),name:g('name'),url:g('url'),server:g('server'),username:g('user'),password:g('pass')};"
                    + "var r=await fetch('/upload-source',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});"
                    + "document.getElementById('msg').textContent=r.ok?'已发送！请查看电视屏幕':'发送失败';}</script></body></html>";
}
