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
    @State private var searchText: String = ""
    @State private var isLoading: Bool = false
    @State private var errorMessage: String? = nil
    @State private var showManagerSheet = false
    @State private var launchPayload: IptvLaunchPayload? = nil
    @State private var hasLoadedOnce: Bool = false

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 26), count: 4)

    private var groups: [String] {
        var list = ["全部"]
        if !store.recentIptvKeys.isEmpty { list.append("最近观看") }
        if !store.iptvFavorites.isEmpty { list.append("收藏") }
        var seen = Set<String>(list)
        for ch in channels where !ch.group.isEmpty && !seen.contains(ch.group) {
            seen.insert(ch.group)
            list.append(ch.group)
        }
        return list
    }

    private var filteredChannels: [IptvChannel] {
        let base: [IptvChannel]
        if selectedGroup == "全部" {
            base = channels
        } else if selectedGroup == "最近观看" {
            let map = Dictionary(channels.map { ($0.favKey, $0) }, uniquingKeysWith: { a, _ in a })
            base = store.recentIptvKeys.compactMap { map[$0] }
        } else if selectedGroup == "收藏" {
            base = channels.filter { store.iptvFavorites.contains($0.favKey) }
        } else {
            base = channels.filter { $0.group == selectedGroup }
        }
        let kw = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !kw.isEmpty else { return base }
        return base.filter { $0.name.lowercased().contains(kw) || $0.group.lowercased().contains(kw) }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                HStack {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("IPTV 直播")
                            .font(.system(size: 40, weight: .bold))
                            .foregroundStyle(AppTheme.textPrimary)
                        if store.activeIptvSourceId == AppStore.mergedIptvSourceId && store.iptvSources.count >= 2 {
                            Text("当前源：全部源（合并 · \(channels.count) 台）\(store.isLoggedIn ? " · 云端已同步" : "")")
                                .font(.system(size: 21))
                                .foregroundStyle(AppTheme.textMuted)
                        } else if let active = store.activeIptvSource() {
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
                    TextField("搜索频道名称或分组...", text: $searchText)
                        .frame(maxWidth: 620)

                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 14) {
                            ForEach(groups, id: \.self) { g in
                                let cnt: Int = {
                                    if g == "全部" { return channels.count }
                                    if g == "最近观看" {
                                        let set = Set(channels.map { $0.favKey })
                                        return store.recentIptvKeys.filter { set.contains($0) }.count
                                    }
                                    if g == "收藏" {
                                        return channels.filter { store.iptvFavorites.contains($0.favKey) }.count
                                    }
                                    return channels.filter { $0.group == g }.count
                                }()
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
                            let epg = store.currentAndNextProgram(for: ch.name)
                            let nowSec = Date().timeIntervalSince1970
                            Button {
                                launchPayload = IptvLaunchPayload(channels: filteredChannels, index: idx)
                            } label: {
                                VStack(alignment: .leading, spacing: 10) {
                                    HStack(spacing: 10) {
                                        IptvLogoView(logoUrl: ch.logo)
                                        Text(ch.group)
                                            .font(.system(size: 18, weight: .medium))
                                            .foregroundStyle(AppTheme.accent)
                                            .lineLimit(1)
                                        Spacer()
                                        if isFav {
                                            Image(systemName: "star.fill")
                                                .foregroundStyle(AppTheme.gold)
                                        }
                                        Text("\(ch.urls.count) 线\(ch.supportsCatchup ? " · 回看" : "")")
                                            .font(.system(size: 17))
                                            .foregroundStyle(AppTheme.textMuted)
                                    }
                                    Text(ch.name)
                                        .font(.system(size: 25, weight: .bold))
                                        .foregroundStyle(AppTheme.textPrimary)
                                        .lineLimit(1)
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                    if let cur = epg.current {
                                        VStack(alignment: .leading, spacing: 4) {
                                            Text("正在播：\(cur.title)")
                                                .font(.system(size: 17))
                                                .foregroundStyle(AppTheme.textMuted)
                                                .lineLimit(1)
                                            GeometryReader { geo in
                                                ZStack(alignment: .leading) {
                                                    Capsule().fill(Color.white.opacity(0.16))
                                                    Capsule()
                                                        .fill(AppTheme.accent)
                                                        .frame(width: geo.size.width * cur.progress(at: nowSec))
                                                }
                                            }
                                            .frame(height: 4)
                                        }
                                    } else if let nxt = epg.next {
                                        Text("稍后：\(nxt.title)")
                                            .font(.system(size: 17))
                                            .foregroundStyle(AppTheme.textMuted.opacity(0.8))
                                            .lineLimit(1)
                                    } else {
                                        Text(" ")
                                            .font(.system(size: 17))
                                    }
                                }
                                .padding(20)
                                .frame(minHeight: 152, alignment: .topLeading)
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
            if !store.iptvEpgUrl.isEmpty {
                Task { _ = await store.loadEpg(forceRefresh: forceRefresh) }
            }
        }
        await loadActivePlaylist(forceRefresh: forceRefresh, showSpinner: showSpinner)
        if showSpinner || channels.isEmpty {
            isLoading = false
        }
    }

    private func loadActivePlaylist(forceRefresh: Bool, showSpinner: Bool = true) async {
        let isMerged = store.activeIptvSourceId == AppStore.mergedIptvSourceId && store.iptvSources.count >= 2
        if !isMerged && store.activeIptvSource() == nil {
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
            let fetched: [IptvChannel]
            if isMerged {
                fetched = try await store.loadMergedPlaylists(forceRefresh: forceRefresh)
            } else if let active = store.activeIptvSource() {
                fetched = try await store.loadPlaylist(for: active, forceRefresh: forceRefresh)
            } else {
                fetched = []
            }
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
    @State private var uaInput: String = ""
    @State private var refererInput: String = ""
    @State private var epgInput: String = ""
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
                        TextField("自定义 User-Agent（可选，防盗链源按需填写）", text: $uaInput)
                        TextField("自定义 Referer（可选，如 https://www.yangshipin.cn/）", text: $refererInput)
                        TextField("EPG 节目单地址（XMLTV / .xml.gz，可选）", text: $epgInput)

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
                                    uaInput = ""
                                    refererInput = ""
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
                            if store.iptvSources.count >= 2 {
                                let allActive = store.activeIptvSourceId == AppStore.mergedIptvSourceId
                                HStack(spacing: 18) {
                                    VStack(alignment: .leading, spacing: 4) {
                                        HStack(spacing: 10) {
                                            Text("全部源（合并同名频道）")
                                                .font(.system(size: 24, weight: .bold))
                                                .foregroundStyle(allActive ? AppTheme.accent : AppTheme.textPrimary)
                                            if allActive {
                                                Text("当前使用")
                                                    .font(.system(size: 16, weight: .bold))
                                                    .foregroundStyle(.black)
                                                    .padding(.horizontal, 10)
                                                    .padding(.vertical, 3)
                                                    .background(Capsule().fill(AppTheme.accent))
                                            }
                                        }
                                        Text("同时加载全部 \(store.iptvSources.count) 个直播源并合并同名频道的多条线路")
                                            .font(.system(size: 18))
                                            .foregroundStyle(AppTheme.textMuted)
                                    }
                                    Spacer()
                                    Button("使用") {
                                        Task {
                                            store.applyIptvSources(store.iptvSources, activeId: AppStore.mergedIptvSourceId)
                                            if store.isLoggedIn {
                                                _ = try? await ApiClient.shared.syncIptvSources(sources: store.iptvSources, activeId: AppStore.mergedIptvSourceId, merge: false)
                                            }
                                            onChanged()
                                            dismiss()
                                        }
                                    }
                                    .buttonStyle(FilterPillButtonStyle(selected: allActive))
                                }
                                .padding(20)
                                .tvGlassSurface(cornerRadius: 20)
                            }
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
                                        if !src.userAgent.isEmpty || !src.referer.isEmpty {
                                            Text(
                                                [
                                                    src.userAgent.isEmpty ? nil : "UA: \(src.userAgent)",
                                                    src.referer.isEmpty ? nil : "Ref: \(src.referer)"
                                                ]
                                                .compactMap { $0 }
                                                .joined(separator: " · ")
                                            )
                                            .font(.system(size: 16))
                                            .foregroundStyle(AppTheme.accent)
                                            .lineLimit(1)
                                        }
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
                                        uaInput = src.userAgent
                                        refererInput = src.referer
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
            .onAppear {
                epgInput = store.iptvEpgUrl
            }
        }
    }

    private func saveSource() async {
        let url = urlInput.trimmingCharacters(in: .whitespacesAndNewlines)
        let name = nameInput.trimmingCharacters(in: .whitespacesAndNewlines)
        let ua = uaInput
            .replacingOccurrences(of: "\r", with: " ")
            .replacingOccurrences(of: "\n", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let referer = refererInput
            .replacingOccurrences(of: "\r", with: "")
            .replacingOccurrences(of: "\n", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let epg = epgInput.trimmingCharacters(in: .whitespacesAndNewlines)
        if !epg.isEmpty {
            store.setIptvEpgUrl(epg)
        }
        guard url.lowercased().hasPrefix("http://") || url.lowercased().hasPrefix("https://") else {
            if !epg.isEmpty && store.isLoggedIn {
                _ = try? await ApiClient.shared.syncIptvSources(sources: store.iptvSources, activeId: store.activeIptvSourceId, merge: false, epgUrl: epg)
                _ = await store.loadEpg(forceRefresh: true)
                hintText = "已更新 EPG 节目单地址"
                onChanged()
                return
            }
            hintText = "请输入以 http:// 或 https:// 开头的有效地址"
            return
        }
        isBusy = true
        defer { isBusy = false }

        store.addOrUpdateLocalIptv(id: editingId, name: name, url: url, userAgent: ua, referer: referer)
        if store.isLoggedIn {
            do {
                let cloud = try await ApiClient.shared.saveIptvSource(id: editingId, name: name, url: url, userAgent: ua, referer: referer, epgUrl: epg)
                store.applyIptvSources(cloud.sources, activeId: cloud.activeId, epgUrl: cloud.epgUrl)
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
        uaInput = ""
        refererInput = ""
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

struct IptvLogoView: View {
    let logoUrl: String
    @State private var image: UIImage? = nil

    var body: some View {
        let displayed = image ?? (logoUrl.isEmpty ? nil : ImageLoader.shared.cachedImage(rawUrl: logoUrl))
        ZStack {
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .fill(AppTheme.surfaceSoft)
            if let img = displayed {
                Image(uiImage: img)
                    .resizable()
                    .scaledToFit()
                    .padding(3)
            } else {
                Image(systemName: "tv")
                    .font(.system(size: 16))
                    .foregroundStyle(AppTheme.textMuted)
            }
        }
        .frame(width: 44, height: 32)
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        .task(id: logoUrl) {
            guard !logoUrl.isEmpty else { return }
            if let hit = ImageLoader.shared.cachedImage(rawUrl: logoUrl) {
                image = hit
                return
            }
            image = await ImageLoader.shared.loadImage(rawUrl: logoUrl)
        }
    }
}
