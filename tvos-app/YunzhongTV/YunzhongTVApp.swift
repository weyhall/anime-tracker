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
    var body: some View {
        TabView {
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
                NavigationStack {
                    SettingsView()
                }
            }
        }
        .tabViewStyle(.sidebarAdaptable)
        .tint(AppTheme.accent)
        .background(AppTheme.bgGradient.ignoresSafeArea())
    }
}
