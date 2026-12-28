import SwiftUI

struct RootTabHostView: View {
    @StateObject private var store = AppStore()

    var body: some View {
        RootTabView()
            .environmentObject(store)
            .preferredColorScheme(.dark)
            .tint(AppTheme.accent)
            .onOpenURL { url in
                handleDeepLink(url)
            }
            .onReceive(NotificationCenter.default.publisher(for: .yunzhongDeepLink)) { note in
                guard let url = note.object as? URL else { return }
                handleDeepLink(url)
            }
            .onReceive(NotificationCenter.default.publisher(for: .yunzhongQuickAction)) { note in
                guard let action = note.object as? String else { return }
                handleQuickAction(action)
            }
    }

    private func handleDeepLink(_ url: URL) {
        guard url.scheme?.lowercased() == "yunzhongtv" else { return }
        let host = (url.host ?? "").lowercased()
        switch host {
        case "import":
            if let req = SmartImportHelper.parseImportDeepLink(url) {
                Task {
                    let (ok, msg) = await store.performSmartImport(input: req.src, customName: req.name)
                    if ok {
                        AppToastPresenter.shared.success(msg)
                        store.selectedTab = .iptv
                    } else {
                        AppToastPresenter.shared.error(msg)
                    }
                }
            }
        case "scan":
            store.showQrScannerSheet = true
        case "search":
            store.showSearchSheet = true
        case "iptv":
            store.selectedTab = .iptv
        case "library":
            store.selectedTab = .library
        case "settings":
            store.selectedTab = .settings
        default:
            store.selectedTab = .home
        }
    }

    private func handleQuickAction(_ action: String) {
        switch action {
        case "scan":
            store.showQrScannerSheet = true
        case "search":
            store.showSearchSheet = true
        case "iptv":
            store.selectedTab = .iptv
        case "library":
            store.selectedTab = .library
        default:
            break
        }
    }
}

struct RootTabView: View {
    @EnvironmentObject private var store: AppStore

    var body: some View {
        TabView(selection: $store.selectedTab) {
            HomeView()
                .tabItem {
                    Label("首页", systemImage: "house.fill")
                }
                .tag(AppTab.home)

            DiscoverHubView()
                .tabItem {
                    Label("发现", systemImage: "safari.fill")
                }
                .tag(AppTab.discover)

            MyLibraryView()
                .tabItem {
                    Label("片单", systemImage: "bookmark.fill")
                }
                .tag(AppTab.library)

            IptvView()
                .tabItem {
                    Label("直播", systemImage: "antenna.radiowaves.left.and.right")
                }
                .tag(AppTab.iptv)

            SettingsView()
                .tabItem {
                    Label("我的", systemImage: "person.crop.circle.fill")
                }
                .tag(AppTab.settings)
        }
        .sheet(isPresented: $store.showQrScannerSheet) {
            QrScannerSheet()
        }
        .sheet(isPresented: $store.showSearchSheet) {
            SearchSheetView()
        }
        .overlay {
            AppToastOverlay()
        }
        .onAppear {
            LanCastClient.shared.startBrowsing()
        }
    }
}
