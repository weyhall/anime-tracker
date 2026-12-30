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
    @State private var showHighlightsSheet = false
    @State private var launchPayload: IptvLaunchPayload? = nil
    @State private var hasLoadedOnce: Bool = false

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 26), count: 4)

    private var visibleChannels: [IptvChannel] {
        IptvParser.applyChannelRules(channels, rules: store.iptvRules)
    }

    private var groups: [String] {
        var list = ["全部"]
        if !store.recentIptvKeys.isEmpty { list.append("最近观看") }
        if !store.iptvFavorites.isEmpty { list.append("收藏") }
        var seen = Set<String>(list)
        for ch in visibleChannels where !ch.group.isEmpty && !seen.contains(ch.group) {
            seen.insert(ch.group)
            list.append(ch.group)
        }
        return list
    }

    private var filteredChannels: [IptvChannel] {
        let pool = visibleChannels
        let base: [IptvChannel]
        if selectedGroup == "全部" {
            base = pool
        } else if selectedGroup == "最近观看" {
            let map = Dictionary(pool.map { ($0.favKey, $0) }, uniquingKeysWith: { a, _ in a })
            base = store.recentIptvKeys.compactMap { map[$0] }
        } else if selectedGroup == "收藏" {
            base = pool.filter { store.iptvFavorites.contains($0.favKey) }
        } else {
            base = pool.filter { $0.group == selectedGroup }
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
                            Text("当前源：全部源（合并 · \(visibleChannels.count) 台）\(store.isLoggedIn ? " · 云端已同步" : "")")
                                .font(.system(size: 21 * store.tvFontScale))
                                .foregroundStyle(AppTheme.textMuted)
                        } else if let active = store.activeIptvSource() {
                            Text("当前源：\(active.name)（\(visibleChannels.count) 台）\(store.isLoggedIn ? " · 云端已同步" : "")")
                                .font(.system(size: 21 * store.tvFontScale))
                                .foregroundStyle(AppTheme.textMuted)
                        }
                    }
                    Spacer()
                    Button {
                        showHighlightsSheet = true
                    } label: {
                        Label("热播/追节目", systemImage: "flame")
                    }
                    .buttonStyle(GlassActionButtonStyle())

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
                                    if g == "全部" { return visibleChannels.count }
                                    if g == "最近观看" {
                                        let set = Set(visibleChannels.map { $0.favKey })
                                        return store.recentIptvKeys.filter { set.contains($0) }.count
                                    }
                                    if g == "收藏" {
                                        return visibleChannels.filter { store.iptvFavorites.contains($0.favKey) }.count
                                    }
                                    return visibleChannels.filter { $0.group == g }.count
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
                                        Text(String(format: "%03d", idx + 1))
                                            .font(.system(size: 17 * store.tvFontScale, weight: .bold).monospacedDigit())
                                            .foregroundStyle(.black)
                                            .padding(.horizontal, 7)
                                            .padding(.vertical, 2)
                                            .background(RoundedRectangle(cornerRadius: 6).fill(AppTheme.accent))
                                        Text(ch.group)
                                            .font(.system(size: 18 * store.tvFontScale, weight: .medium))
                                            .foregroundStyle(AppTheme.accent)
                                            .lineLimit(1)
                                        Spacer()
                                        if isFav {
                                            Image(systemName: "star.fill")
                                                .foregroundStyle(AppTheme.gold)
                                        }
                                        Text("\(ch.urls.count) 线\(ch.supportsCatchup ? " · 回看" : "")")
                                            .font(.system(size: 17 * store.tvFontScale))
                                            .foregroundStyle(AppTheme.textMuted)
                                    }
                                    Text(ch.name)
                                        .font(.system(size: 25 * store.tvFontScale, weight: .bold))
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
        .sheet(isPresented: $showHighlightsSheet) {
            TvIptvHighlightsSheet(channels: visibleChannels) { targetCh in
                showHighlightsSheet = false
                let pool = visibleChannels
                if let idx = pool.firstIndex(where: { $0.favKey == targetCh.favKey }) {
                    launchPayload = IptvLaunchPayload(channels: pool, index: idx)
                }
            }
        }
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
    @State private var xtServerInput: String = ""
    @State private var xtUserInput: String = ""
    @State private var xtPassInput: String = ""
    @State private var xtNameInput: String = ""
    @State private var hideKeywordsInput: String = ""
    @State private var customGroupsInput: String = ""
    @State private var epgKeywordsInput: String = ""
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

                    VStack(alignment: .leading, spacing: 14) {
                        Text("Xtream Codes 快速添加")
                            .font(.system(size: 26, weight: .bold))
                            .foregroundStyle(AppTheme.textPrimary)
                        HStack(spacing: 14) {
                            TextField("服务器（http://host:8080）", text: $xtServerInput)
                            TextField("备注名称（可选）", text: $xtNameInput)
                        }
                        HStack(spacing: 14) {
                            TextField("用户名", text: $xtUserInput)
                            SecureField("密码", text: $xtPassInput)
                        }
                        Button("生成订阅并保存") {
                            Task { await saveXtreamSource() }
                        }
                        .buttonStyle(GlassActionButtonStyle(prominent: true))
                        .disabled(isBusy)
                    }
                    .padding(28)
                    .tvGlassSurface(cornerRadius: 24)

                    VStack(alignment: .leading, spacing: 14) {
                        Text("频道规则与追节目（云端同步）")
                            .font(.system(size: 26, weight: .bold))
                            .foregroundStyle(AppTheme.textPrimary)
                        TextField("屏蔽关键词（逗号分隔，如：购物,测试）", text: $hideKeywordsInput)
                        TextField("追节目关键词（逗号分隔，如：欧冠,英超,新闻）", text: $epgKeywordsInput)
                        TextField("自定义分组（格式：体育=CCTV5,五星体育；分号分隔多条）", text: $customGroupsInput)
                        Button("保存并同步频道规则") {
                            Task { await saveRules() }
                        }
                        .buttonStyle(GlassActionButtonStyle(prominent: true))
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
                hideKeywordsInput = store.iptvRules.hideKeywords.joined(separator: ", ")
                epgKeywordsInput = store.iptvRules.epgKeywords.joined(separator: ", ")
                customGroupsInput = store.iptvRules.customGroups.map { "\($0.group)=\($0.keywords.joined(separator: ","))" }.joined(separator: "; ")
            }
        }
    }

    private func saveXtreamSource() async {
        guard let urls = IptvParser.buildXtreamUrls(server: xtServerInput, username: xtUserInput, password: xtPassInput) else {
            hintText = "请填写有效的 Xtream 服务器、用户名和密码"
            return
        }
        isBusy = true
        defer { isBusy = false }
        let label = xtNameInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            ? "Xtream(\(xtUserInput.trimmingCharacters(in: .whitespacesAndNewlines)))"
            : xtNameInput.trimmingCharacters(in: .whitespacesAndNewlines)
        store.addOrUpdateLocalIptv(id: nil, name: label, url: urls.playlistUrl)
        if store.iptvEpgUrl.isEmpty {
            store.setIptvEpgUrl(urls.epgUrl)
            epgInput = urls.epgUrl
        }
        if store.isLoggedIn {
            if let cloud = try? await ApiClient.shared.syncIptvSources(sources: store.iptvSources, activeId: store.activeIptvSourceId, merge: true, epgUrl: store.iptvEpgUrl, rules: store.iptvRules) {
                store.applyIptvSources(cloud.sources, activeId: cloud.activeId, epgUrl: cloud.epgUrl)
            }
        }
        xtServerInput = ""
        xtUserInput = ""
        xtPassInput = ""
        xtNameInput = ""
        hintText = "已添加 Xtream 源「\(label)」并配置 EPG"
        onChanged()
    }

    private func saveRules() async {
        let split: (String) -> [String] = { raw in
            raw.components(separatedBy: CharacterSet(charactersIn: ",，\n"))
                .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                .filter { !$0.isEmpty }
        }
        let normalizedGroups = customGroupsInput
            .replacingOccurrences(of: "；", with: "\n")
            .replacingOccurrences(of: ";", with: "\n")
        let next = IptvChannelRules(
            hideKeywords: split(hideKeywordsInput),
            customGroups: IptvChannelRules.parseCustomGroupsText(normalizedGroups),
            epgKeywords: split(epgKeywordsInput)
        )
        await store.saveIptvRules(next)
        hintText = store.isLoggedIn ? "频道规则已保存并同步至云端" : "频道规则已保存到本地"
        onChanged()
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

struct TvIptvHighlightsSheet: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: AppStore
    let channels: [IptvChannel]
    let onTune: (IptvChannel) -> Void

    private var highlights: [EpgHighlightItem] {
        IptvParser.findEpgHighlights(
            channels: channels,
            epgMap: store.epgCache,
            followedKeywords: store.iptvRules.epgKeywords
        )
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    if highlights.isEmpty {
                        Text("暂无匹配的热播或追节目。可在「管理直播源」添加 EPG 地址与追节目关键词。")
                            .font(.system(size: 22))
                            .foregroundStyle(AppTheme.textMuted)
                            .padding(.top, 40)
                    } else {
                        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 20), count: 2), spacing: 20) {
                            ForEach(highlights) { item in
                                Button {
                                    onTune(item.channel)
                                } label: {
                                    HStack(spacing: 16) {
                                        IptvLogoView(logoUrl: item.channel.logo)
                                        VStack(alignment: .leading, spacing: 6) {
                                            HStack(spacing: 8) {
                                                Text(item.isFollowed ? "追节目" : "热播")
                                                    .font(.system(size: 16, weight: .bold))
                                                    .foregroundStyle(.black)
                                                    .padding(.horizontal, 10)
                                                    .padding(.vertical, 2)
                                                    .background(Capsule().fill(item.isFollowed ? AppTheme.gold : AppTheme.accent))
                                                Text(item.isLive ? "直播中" : "即将播出")
                                                    .font(.system(size: 16))
                                                    .foregroundStyle(AppTheme.textMuted)
                                            }
                                            Text(item.program.title)
                                                .font(.system(size: 22, weight: .bold))
                                                .foregroundStyle(AppTheme.textPrimary)
                                                .lineLimit(1)
                                            Text(item.channel.name)
                                                .font(.system(size: 18))
                                                .foregroundStyle(AppTheme.accent)
                                        }
                                        Spacer()
                                    }
                                    .padding(20)
                                    .background(RoundedRectangle(cornerRadius: 18).fill(AppTheme.surface))
                                }
                                .buttonStyle(.card)
                            }
                        }
                    }
                }
                .padding(48)
            }
            .background(AppTheme.bgGradient.ignoresSafeArea())
            .navigationTitle("热播与追节目")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭") { dismiss() }
                }
            }
        }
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
