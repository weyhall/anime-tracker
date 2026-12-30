import SwiftUI

@main
struct YunzhongTVApp: App {
    @StateObject private var store = AppStore()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(store)
                .preferredColorScheme(.dark)
        }
    }
}

struct RootView: View {
    @EnvironmentObject private var store: AppStore
    @State private var lastPushId: String = ""
    @State private var pushedMediaItem: MediaItem? = nil
    @State private var pushToast: String? = nil

    var body: some View {
        ZStack(alignment: .top) {
            TabView {
                Tab("精选首页", systemImage: "house.fill") {
                    NavigationStack {
                        HomeView()
                    }
                }
                Tab("热门番剧", systemImage: "sparkles.tv") {
                    NavigationStack {
                        DiscoverView(channel: .anime)
                    }
                }
                Tab("热门电影", systemImage: "film") {
                    NavigationStack {
                        DiscoverView(channel: .movie)
                    }
                }
                Tab("热门剧集", systemImage: "tv") {
                    NavigationStack {
                        DiscoverView(channel: .tv)
                    }
                }
                Tab("热门短剧", systemImage: "play.rectangle.on.rectangle") {
                    NavigationStack {
                        DiscoverView(channel: .short)
                    }
                }
                Tab("放送日历", systemImage: "calendar") {
                    NavigationStack {
                        CalendarView()
                    }
                }
                Tab("IPTV 直播", systemImage: "antenna.radiowaves.left.and.right") {
                    NavigationStack {
                        IptvView()
                    }
                }
                Tab("搜索影视", systemImage: "magnifyingglass") {
                    NavigationStack {
                        SearchView()
                    }
                }
                Tab("账号与设置", systemImage: "person.crop.circle") {
                    SettingsView()
                }
            }
            .tabViewStyle(.sidebarAdaptable)
            .tint(AppTheme.accent)
            .background(AppTheme.bgGradient.ignoresSafeArea())

            if let toast = pushToast {
                Text(toast)
                    .font(.system(size: 22, weight: .semibold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 26)
                    .padding(.vertical, 12)
                    .background(Capsule().fill(Color.black.opacity(0.84)))
                    .padding(.top, 28)
                    .allowsHitTesting(false)
                    .transition(.opacity)
            }
        }
        .animation(.easeInOut(duration: 0.25), value: pushToast)
        .overlay {
            AppToastOverlay()
        }
        .onAppear {
            if store.lanCastEnabled {
                LanCastServer.shared.start()
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: .yunzhongLanPushReceived)) { note in
            guard let push = note.object as? TvPushPayload else { return }
            if push.type == "iptv" && !push.iptvUrl.isEmpty {
                store.addOrUpdateLocalIptv(id: nil, name: push.iptvName, url: push.iptvUrl)
                AppToastPresenter.shared.success("局域网已接收直播源：\(push.iptvName)")
            } else if !push.title.isEmpty {
                pushedMediaItem = push.toMediaItem()
                AppToastPresenter.shared.success("局域网秒推：《\(push.title)》")
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: .yunzhongLanSourceUploaded)) { note in
            guard let dict = note.object as? [String: Any] else { return }
            let mode = (dict["mode"] as? String ?? "url").lowercased()
            let name = (dict["name"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if mode == "xtream" {
                let server = (dict["server"] as? String ?? "")
                let user = (dict["username"] as? String ?? "")
                let pass = (dict["password"] as? String ?? "")
                guard let urls = IptvParser.buildXtreamUrls(server: server, username: user, password: pass) else {
                    AppToastPresenter.shared.error("扫码传源：Xtream 参数无效")
                    return
                }
                let label = name.isEmpty ? "Xtream(\(user))" : name
                store.addOrUpdateLocalIptv(id: nil, name: label, url: urls.playlistUrl)
                if store.iptvEpgUrl.isEmpty { store.setIptvEpgUrl(urls.epgUrl) }
                DiagnosticLogStore.shared.log("LAN", "扫码添加 Xtream 源：\(label)")
                AppToastPresenter.shared.success("已接收 Xtream 直播源：\(label)")
            } else if mode == "epg" {
                let url = (dict["url"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                guard url.lowercased().hasPrefix("http://") || url.lowercased().hasPrefix("https://") else { return }
                store.setIptvEpgUrl(url)
                DiagnosticLogStore.shared.log("LAN", "扫码更新 EPG：\(url)")
                AppToastPresenter.shared.success("已接收 EPG 节目单链接")
            } else {
                let url = (dict["url"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                guard url.lowercased().hasPrefix("http://") || url.lowercased().hasPrefix("https://") else { return }
                let label = name.isEmpty ? "扫码导入源" : name
                store.addOrUpdateLocalIptv(id: nil, name: label, url: url)
                DiagnosticLogStore.shared.log("LAN", "扫码添加直播源：\(label)")
                AppToastPresenter.shared.success("已接收直播源：\(label)")
            }
            if store.isLoggedIn {
                Task {
                    _ = try? await ApiClient.shared.syncIptvSources(
                        sources: store.iptvSources,
                        activeId: store.activeIptvSourceId,
                        merge: true,
                        epgUrl: store.iptvEpgUrl,
                        rules: store.iptvRules
                    )
                }
            }
        }
        .sheet(item: $pushedMediaItem) { item in
            NavigationStack {
                MediaDetailView(initialItem: item)
            }
        }
        .task(id: store.isLoggedIn) {
            guard store.isLoggedIn else { return }
            while !Task.isCancelled {
                if let push = await ApiClient.shared.fetchPendingTvPush(sinceId: lastPushId) {
                    lastPushId = push.id
                    if push.type == "iptv" && !push.iptvUrl.isEmpty {
                        store.addOrUpdateLocalIptv(id: nil, name: push.iptvName, url: push.iptvUrl)
                        AppToastPresenter.shared.success("已接收手机推送直播源：\(push.iptvName)")
                    } else if !push.title.isEmpty {
                        pushedMediaItem = push.toMediaItem()
                        AppToastPresenter.shared.success("正在打开手机推送：《\(push.title)》")
                    }
                }
                try? await Task.sleep(nanoseconds: 8_000_000_000)
            }
        }
    }

    private func showPushToast(_ msg: String) {
        pushToast = msg
        Task {
            try? await Task.sleep(nanoseconds: 3_200_000_000)
            if pushToast == msg { pushToast = nil }
        }
    }
}
