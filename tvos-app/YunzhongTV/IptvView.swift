import SwiftUI

struct IptvLaunchPayload: Identifiable {
    let id = UUID()
    let channels: [IptvChannel]
    let index: Int
}

struct IptvView: View {
    @EnvironmentObject private var store: AppStore
    @State private var channels: [IptvChannel] = []
    @State private var selectedGroup: String = "全部"
    @State private var isLoading: Bool = false
    @State private var errorMessage: String? = nil
    @State private var showManagerSheet = false
    @State private var launchPayload: IptvLaunchPayload? = nil
    @State private var hasLoadedOnce: Bool = false

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 26), count: 4)

    private var groups: [String] {
        var list = ["全部"]
        if !store.iptvFavorites.isEmpty { list.append("收藏") }
        var seen = Set<String>(list)
        for ch in channels where !ch.group.isEmpty && !seen.contains(ch.group) {
            seen.insert(ch.group)
            list.append(ch.group)
        }
        return list
    }

    private var filteredChannels: [IptvChannel] {
        if selectedGroup == "全部" { return channels }
        if selectedGroup == "收藏" {
            return channels.filter { store.iptvFavorites.contains($0.favKey) }
        }
        return channels.filter { $0.group == selectedGroup }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                HStack {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("IPTV 直播")
                            .font(.system(size: 40, weight: .bold))
                            .foregroundStyle(AppTheme.textPrimary)
                        if let active = store.activeIptvSource() {
                            Text("当前源：\(active.name)（\(channels.count) 台）\(store.isLoggedIn ? " · 云端已同步" : "")")
                                .font(.system(size: 21))
                                .foregroundStyle(AppTheme.textMuted)
                        }
                    }
                    Spacer()
                    Button {
                        showManagerSheet = true
                    } label: {
                        Label("管理直播源", systemImage: "list.bullet.rectangle")
                    }
                    .buttonStyle(GlassActionButtonStyle())

                    Button {
                        Task { await syncAndLoad(forceRefresh: true) }
                    } label: {
                        Label("刷新", systemImage: "arrow.clockwise")
                    }
                    .buttonStyle(GlassActionButtonStyle())
                }

                if !channels.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 14) {
                            ForEach(groups, id: \.self) { g in
                                let cnt: Int = g == "全部"
                                    ? channels.count
                                    : g == "收藏"
                                        ? channels.filter { store.iptvFavorites.contains($0.favKey) }.count
                                        : channels.filter { $0.group == g }.count
                                Button("\(g) (\(cnt))") {
                                    selectedGroup = g
                                }
                                .buttonStyle(FilterPillButtonStyle(selected: selectedGroup == g))
                            }
                        }
                        .padding(.vertical, 6)
                    }
                }

                if store.iptvSources.isEmpty && !isLoading {
                    emptyStateView(
                        icon: "antenna.radiowaves.left.and.right",
                        message: "暂无直播源。在网页端「IPTV 直播」添加并登录同账号会自动同步，也可在此手动添加。",
                        retry: nil
                    )
                    HStack {
                        Spacer()
                        Button("添加直播源") { showManagerSheet = true }
                            .buttonStyle(GlassActionButtonStyle(prominent: true))
                        Spacer()
                    }
                } else if isLoading && channels.isEmpty {
                    loadingView("正在同步并解析直播频道...")
                } else if let err = errorMessage, channels.isEmpty {
                    emptyStateView(icon: "exclamationmark.triangle", message: "加载失败：\(err)") {
                        Task { await syncAndLoad(forceRefresh: true) }
                    }
                } else {
                    LazyVGrid(columns: columns, spacing: 26) {
                        ForEach(Array(filteredChannels.enumerated()), id: \.element.id) { idx, ch in
                            let isFav = store.iptvFavorites.contains(ch.favKey)
                            Button {
                                launchPayload = IptvLaunchPayload(channels: filteredChannels, index: idx)
                            } label: {
                                VStack(alignment: .leading, spacing: 10) {
                                    HStack {
                                        Text(ch.group)
                                            .font(.system(size: 18, weight: .medium))
                                            .foregroundStyle(AppTheme.accent)
                                            .lineLimit(1)
                                        Spacer()
                                        if isFav {
                                            Image(systemName: "star.fill")
                                                .foregroundStyle(AppTheme.gold)
                                        }
                                        Text("\(ch.urls.count) 线")
                                            .font(.system(size: 17))
                                            .foregroundStyle(AppTheme.textMuted)
                                    }
                                    Text(ch.name)
                                        .font(.system(size: 25, weight: .bold))
                                        .foregroundStyle(AppTheme.textPrimary)
                                        .lineLimit(2)
                                        .frame(maxWidth: .infinity, minHeight: 62, alignment: .topLeading)
                                }
                                .padding(20)
                                .background(RoundedRectangle(cornerRadius: 20).fill(AppTheme.surface))
                            }
                            .buttonStyle(.card)
                        }
                    }
                }
            }
            .padding(.horizontal, 52)
            .padding(.vertical, 36)
        }
        .background(AppTheme.bgGradient.ignoresSafeArea())
        .sheet(isPresented: $showManagerSheet) {
            IptvSourceManagerSheet {
                selectedGroup = "全部"
                Task { await loadActivePlaylist(forceRefresh: true) }
            }
        }
        .fullScreenCover(item: $launchPayload) { payload in
            IptvPlayerView(channels: payload.channels, initialIndex: payload.index)
        }
        .task {
            let showSpinner = !hasLoadedOnce || channels.isEmpty
            hasLoadedOnce = true
            await syncAndLoad(forceRefresh: false, showSpinner: showSpinner)
        }
    }

    private func syncAndLoad(forceRefresh: Bool, showSpinner: Bool = true) async {
        if showSpinner || channels.isEmpty {
            isLoading = true
        }
        errorMessage = nil
        if store.isLoggedIn {
            await store.syncIptvFromCloud()
        }
        await loadActivePlaylist(forceRefresh: forceRefresh, showSpinner: showSpinner)
        if showSpinner || channels.isEmpty {
            isLoading = false
        }
    }

    private func loadActivePlaylist(forceRefresh: Bool, showSpinner: Bool = true) async {
        guard let active = store.activeIptvSource() else {
            channels = []
            return
        }
        let shouldShowSpinner = showSpinner || channels.isEmpty
        if shouldShowSpinner {
            isLoading = true
        }
        errorMessage = nil
        defer {
            if shouldShowSpinner {
                isLoading = false
            }
        }
        do {
            let fetched = try await store.loadPlaylist(for: active, forceRefresh: forceRefresh)
            guard !Task.isCancelled else { return }
            channels = fetched
        } catch {
            if error is CancellationError || (error as? URLError)?.code == .cancelled { return }
            if channels.isEmpty {
                errorMessage = error.localizedDescription
            }
        }
    }
}

// MARK: - IPTV Source Manager Sheet

struct IptvSourceManagerSheet: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: AppStore
    let onChanged: () -> Void

    @State private var nameInput: String = ""
    @State private var urlInput: String = ""
    @State private var editingId: String? = nil
    @State private var hintText: String? = nil
    @State private var isBusy: Bool = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 26) {
                    VStack(alignment: .leading, spacing: 14) {
                        Text(editingId == nil ? "添加 M3U / #genre# TXT 直播源" : "编辑直播源")
                            .font(.system(size: 28, weight: .bold))
                            .foregroundStyle(AppTheme.textPrimary)

                        TextField("直播源名称（例如：央视卫视）", text: $nameInput)
                        TextField("订阅地址（http:// 或 https://）", text: $urlInput)

                        HStack(spacing: 16) {
                            Button(isBusy ? "保存中..." : "保存并加载") {
                                Task { await saveSource() }
                            }
                            .buttonStyle(GlassActionButtonStyle(prominent: true))
                            .disabled(isBusy)

                            if editingId != nil {
                                Button("取消编辑") {
                                    editingId = nil
                                    nameInput = ""
                                    urlInput = ""
                                }
                                .buttonStyle(GlassActionButtonStyle())
                            }

                            Spacer()
                            Button("完成") {
                                dismiss()
                            }
                            .buttonStyle(GlassActionButtonStyle())
                        }

                        if let hint = hintText {
                            Text(hint)
                                .font(.system(size: 20))
                                .foregroundStyle(AppTheme.accent)
                        }
                    }
                    .padding(28)
                    .tvGlassSurface(cornerRadius: 24)

                    if !store.iptvSources.isEmpty {
                        Text("已保存直播源（\(store.iptvSources.count)）")
                            .font(.system(size: 26, weight: .semibold))
                            .foregroundStyle(AppTheme.textPrimary)

                        VStack(spacing: 14) {
                            ForEach(store.iptvSources) { src in
                                let isActive = src.id == store.activeIptvSourceId
                                HStack(spacing: 18) {
                                    VStack(alignment: .leading, spacing: 4) {
                                        HStack(spacing: 10) {
                                            Text(src.name)
                                                .font(.system(size: 24, weight: .bold))
                                                .foregroundStyle(isActive ? AppTheme.accent : AppTheme.textPrimary)
                                            if isActive {
                                                Text("当前使用")
                                                    .font(.system(size: 16, weight: .bold))
                                                    .foregroundStyle(.black)
                                                    .padding(.horizontal, 10)
                                                    .padding(.vertical, 3)
                                                    .background(Capsule().fill(AppTheme.accent))
                                            }
                                        }
                                        Text(src.url)
                                            .font(.system(size: 18))
                                            .foregroundStyle(AppTheme.textMuted)
                                            .lineLimit(1)
                                    }
                                    Spacer()
                                    Button("使用") {
                                        Task { await activateSource(src) }
                                    }
                                    .buttonStyle(FilterPillButtonStyle(selected: isActive))

                                    Button("编辑") {
                                        editingId = src.id
                                        nameInput = src.name
                                        urlInput = src.url
                                    }
                                    .buttonStyle(FilterPillButtonStyle(selected: false))

                                    Button("删除") {
                                        Task { await deleteSource(src) }
                                    }
                                    .buttonStyle(GlassActionButtonStyle(destructive: true))
                                }
                                .padding(20)
                                .tvGlassSurface(cornerRadius: 20)
                            }
                        }
                    }
                }
                .padding(44)
            }
            .background(AppTheme.bgGradient.ignoresSafeArea())
            .navigationTitle("管理 IPTV 直播源")
        }
    }

    private func saveSource() async {
        let url = urlInput.trimmingCharacters(in: .whitespacesAndNewlines)
        let name = nameInput.trimmingCharacters(in: .whitespacesAndNewlines)
        guard url.lowercased().hasPrefix("http://") || url.lowercased().hasPrefix("https://") else {
            hintText = "请输入以 http:// 或 https:// 开头的有效地址"
            return
        }
        isBusy = true
        defer { isBusy = false }

        store.addOrUpdateLocalIptv(id: editingId, name: name, url: url)
        if store.isLoggedIn {
            do {
                let cloud = try await ApiClient.shared.saveIptvSource(id: editingId, name: name, url: url)
                store.applyIptvSources(cloud.sources, activeId: cloud.activeId)
                hintText = "已保存并同步至账号云端"
            } catch {
                hintText = "本地已保存（云同步失败：\(error.localizedDescription)）"
            }
        } else {
            hintText = "已保存到本地"
        }
        editingId = nil
        nameInput = ""
        urlInput = ""
        onChanged()
    }

    private func activateSource(_ src: IptvSource) async {
        store.applyIptvSources(store.iptvSources, activeId: src.id)
        if store.isLoggedIn {
            _ = try? await ApiClient.shared.syncIptvSources(sources: store.iptvSources, activeId: src.id, merge: false)
        }
        onChanged()
        dismiss()
    }

    private func deleteSource(_ src: IptvSource) async {
        store.deleteLocalIptv(id: src.id)
        if store.isLoggedIn {
            if let cloud = try? await ApiClient.shared.deleteIptvSource(id: src.id) {
                store.applyIptvSources(cloud.sources, activeId: cloud.activeId)
            }
        }
        onChanged()
    }
}
