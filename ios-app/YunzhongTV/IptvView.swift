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
    @State private var hasLoadedOnce: Bool = false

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
        NavigationStack {
            Group {
                if store.iptvSources.isEmpty && !isLoading {
                    mobileEmptyView(icon: "antenna.radiowaves.left.and.right", message: "暂无直播源，添加 M3U / #genre# TXT 订阅后自动与电视端同步") {
                        showManagerSheet = true
                    }
                } else if isLoading && channels.isEmpty {
                    ProgressView("正在解析直播频道...")
                        .tint(AppTheme.accent)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else if let err = errorMessage, channels.isEmpty {
                    mobileEmptyView(icon: "exclamationmark.triangle", message: "加载失败：\(err)") {
                        Task { await syncAndLoad(forceRefresh: true, showSpinner: true) }
                    }
                } else {
                    List {
                        Section {
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 8) {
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
                                        Button("\(g)(\(cnt))") {
                                            selectedGroup = g
                                            Haptics.selection()
                                        }
                                        .buttonStyle(MobilePillButtonStyle(selected: selectedGroup == g))
                                    }
                                }
                                .padding(.vertical, 4)
                            }
                            .listRowBackground(Color.clear)
                            .listRowInsets(EdgeInsets(top: 4, leading: 16, bottom: 4, trailing: 16))
                        }

                        Section {
                            let nowSec = Date().timeIntervalSince1970
                            ForEach(Array(filteredChannels.enumerated()), id: \.element.id) { idx, ch in
                                let isFav = store.iptvFavorites.contains(ch.favKey)
                                let epg = store.currentAndNextProgram(for: ch.name)
                                Button {
                                    Haptics.selection()
                                    let snapshot = filteredChannels
                                    PlayerPresentationManager.shared.present(initialLandscape: true, store: store) { closePlayer in
                                        IptvPlayerView(channels: snapshot, initialIndex: idx, onClose: closePlayer)
                                    }
                                } label: {
                                    HStack(spacing: 12) {
                                        IptvLogoView(logoUrl: ch.logo)
                                        VStack(alignment: .leading, spacing: 4) {
                                            HStack(spacing: 6) {
                                                Text(ch.name)
                                                    .font(.system(size: 16, weight: .semibold))
                                                    .foregroundStyle(AppTheme.textPrimary)
                                                    .lineLimit(1)
                                                if isFav {
                                                    Image(systemName: "star.fill")
                                                        .font(.system(size: 11))
                                                        .foregroundStyle(AppTheme.gold)
                                                }
                                            }
                                            if let cur = epg.current {
                                                Text("正在播：\(cur.title)")
                                                    .font(.system(size: 12))
                                                    .foregroundStyle(AppTheme.textMuted)
                                                    .lineLimit(1)
                                                GeometryReader { geo in
                                                    ZStack(alignment: .leading) {
                                                        Capsule().fill(Color.white.opacity(0.14))
                                                        Capsule().fill(AppTheme.accent)
                                                            .frame(width: geo.size.width * cur.progress(at: nowSec))
                                                    }
                                                }
                                                .frame(height: 3)
                                            } else {
                                                Text("\(ch.group) · \(ch.urls.count) 线\(ch.supportsCatchup ? " · 回看" : "")")
                                                    .font(.system(size: 12))
                                                    .foregroundStyle(AppTheme.textMuted)
                                            }
                                        }
                                        Spacer()
                                        Image(systemName: "play.circle.fill")
                                            .font(.system(size: 22))
                                            .foregroundStyle(AppTheme.accent.opacity(0.85))
                                    }
                                    .padding(.vertical, 3)
                                }
                                .listRowBackground(AppTheme.surface.opacity(0.85))
                            }
                        }
                    }
                    .listStyle(.plain)
                    .scrollContentBackground(.hidden)
                    .searchable(text: $searchText, prompt: "搜索频道名称或分组")
                    .refreshable {
                        await syncAndLoad(forceRefresh: true, showSpinner: false)
                    }
                }
            }
            .background(AppTheme.bgGradient.ignoresSafeArea())
            .navigationTitle("IPTV 直播")
            .toolbar {
                ToolbarItemGroup(placement: .navigationBarTrailing) {
                    Button {
                        showManagerSheet = true
                    } label: {
                        Image(systemName: "list.bullet.rectangle")
                    }
                    Button {
                        Task { await syncAndLoad(forceRefresh: true, showSpinner: true) }
                    } label: {
                        Image(systemName: "arrow.clockwise")
                    }
                }
            }
            .sheet(isPresented: $showManagerSheet) {
                IptvSourceManagerSheet {
                    selectedGroup = "全部"
                    Task { await loadActivePlaylist(forceRefresh: true, showSpinner: true) }
                }
            }
        }
        .task {
            let showSpinner = !hasLoadedOnce || channels.isEmpty
            hasLoadedOnce = true
            await syncAndLoad(forceRefresh: false, showSpinner: showSpinner)
        }
    }

    private func syncAndLoad(forceRefresh: Bool, showSpinner: Bool) async {
        if showSpinner || channels.isEmpty { isLoading = true }
        errorMessage = nil
        if store.isLoggedIn {
            await store.syncIptvFromCloud()
            if !store.iptvEpgUrl.isEmpty {
                Task { _ = await store.loadEpg(forceRefresh: forceRefresh) }
            }
        }
        await loadActivePlaylist(forceRefresh: forceRefresh, showSpinner: showSpinner)
        if showSpinner || channels.isEmpty { isLoading = false }
    }

    private func loadActivePlaylist(forceRefresh: Bool, showSpinner: Bool) async {
        let isMerged = store.activeIptvSourceId == AppStore.mergedIptvSourceId && store.iptvSources.count >= 2
        if !isMerged && store.activeIptvSource() == nil {
            channels = []
            return
        }
        let show = showSpinner || channels.isEmpty
        if show { isLoading = true }
        errorMessage = nil
        defer { if show { isLoading = false } }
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
            if channels.isEmpty { errorMessage = error.localizedDescription }
        }
    }
}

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
            Form {
                Section(editingId == nil ? "添加 M3U / #genre# TXT 直播源" : "编辑直播源") {
                    TextField("名称（如：央视卫视）", text: $nameInput)
                    TextField("订阅地址（http:// 或 https://）", text: $urlInput)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    TextField("自定义 User-Agent（可选）", text: $uaInput)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    TextField("自定义 Referer（可选，如 https://www.yangshipin.cn/）", text: $refererInput)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    TextField("EPG 节目单地址（XMLTV / .xml.gz，可选）", text: $epgInput)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()

                    Button(isBusy ? "保存中..." : "保存并同步") {
                        Task { await saveSource() }
                    }
                    .disabled(isBusy)

                    if editingId != nil {
                        Button("取消编辑") {
                            editingId = nil
                            nameInput = ""
                            urlInput = ""
                            uaInput = ""
                            refererInput = ""
                        }
                        .foregroundStyle(AppTheme.textMuted)
                    }

                    if let hint = hintText {
                        Text(hint).font(.caption).foregroundStyle(AppTheme.accent)
                    }
                }

                if !store.iptvSources.isEmpty {
                    Section("已保存直播源（\(store.iptvSources.count)）") {
                        if store.iptvSources.count >= 2 {
                            let allActive = store.activeIptvSourceId == AppStore.mergedIptvSourceId
                            Button {
                                Task {
                                    store.applyIptvSources(store.iptvSources, activeId: AppStore.mergedIptvSourceId)
                                    if store.isLoggedIn {
                                        _ = try? await ApiClient.shared.syncIptvSources(sources: store.iptvSources, activeId: AppStore.mergedIptvSourceId, merge: false)
                                    }
                                    onChanged()
                                    dismiss()
                                }
                            } label: {
                                HStack {
                                    Text("全部源（合并同名频道）")
                                        .font(.headline)
                                        .foregroundStyle(allActive ? AppTheme.accent : AppTheme.textPrimary)
                                    Spacer()
                                    if allActive {
                                        Text("当前")
                                            .font(.caption2.bold())
                                            .foregroundStyle(.black)
                                            .padding(.horizontal, 6)
                                            .padding(.vertical, 2)
                                            .background(Capsule().fill(AppTheme.accent))
                                    }
                                }
                            }
                        }
                        ForEach(store.iptvSources) { src in
                            let isActive = src.id == store.activeIptvSourceId
                            VStack(alignment: .leading, spacing: 6) {
                                HStack {
                                    Text(src.name)
                                        .font(.headline)
                                        .foregroundStyle(isActive ? AppTheme.accent : AppTheme.textPrimary)
                                    if isActive {
                                        Text("当前")
                                            .font(.caption2.bold())
                                            .foregroundStyle(.black)
                                            .padding(.horizontal, 6)
                                            .padding(.vertical, 2)
                                            .background(Capsule().fill(AppTheme.accent))
                                    }
                                    Spacer()
                                }
                                Text(src.url).font(.caption).foregroundStyle(AppTheme.textMuted).lineLimit(1)
                                if !src.userAgent.isEmpty || !src.referer.isEmpty {
                                    Text(
                                        [
                                            src.userAgent.isEmpty ? nil : "UA: \(src.userAgent)",
                                            src.referer.isEmpty ? nil : "Ref: \(src.referer)"
                                        ]
                                        .compactMap { $0 }
                                        .joined(separator: " · ")
                                    )
                                    .font(.caption2)
                                    .foregroundStyle(AppTheme.accent)
                                    .lineLimit(1)
                                }
                                HStack(spacing: 10) {
                                    Button("使用") { Task { await activateSource(src) } }
                                        .buttonStyle(MobilePillButtonStyle(selected: isActive))
                                    Button("编辑") {
                                        editingId = src.id
                                        nameInput = src.name
                                        urlInput = src.url
                                        uaInput = src.userAgent
                                        refererInput = src.referer
                                    }
                                    .buttonStyle(MobilePillButtonStyle())
                                    Button("推给电视") {
                                        Task {
                                            do {
                                                try await ApiClient.shared.pushIptvToTv(src)
                                                Haptics.success()
                                                hintText = "已推送「\(src.name)」到电视"
                                            } catch {
                                                hintText = "推送失败：\(error.localizedDescription)"
                                            }
                                        }
                                    }
                                    .buttonStyle(MobilePillButtonStyle())
                                    .disabled(!store.isLoggedIn)
                                    Button("删除", role: .destructive) { Task { await deleteSource(src) } }
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(AppTheme.danger)
                                }
                            }
                            .padding(.vertical, 4)
                        }
                    }
                }
            }
            .navigationTitle("管理直播源")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("完成") { dismiss() }
                }
            }
            .onAppear { epgInput = store.iptvEpgUrl }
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
        if !epg.isEmpty { store.setIptvEpgUrl(epg) }
        guard url.lowercased().hasPrefix("http://") || url.lowercased().hasPrefix("https://") else {
            if !epg.isEmpty && store.isLoggedIn {
                _ = try? await ApiClient.shared.syncIptvSources(sources: store.iptvSources, activeId: store.activeIptvSourceId, merge: false, epgUrl: epg)
                _ = await store.loadEpg(forceRefresh: true)
                hintText = "已更新 EPG 节目单地址"
                onChanged()
                return
            }
            hintText = "请输入有效的 http:// 或 https:// 地址"
            return
        }
        isBusy = true
        defer { isBusy = false }
        store.addOrUpdateLocalIptv(id: editingId, name: name, url: url, userAgent: ua, referer: referer)
        if store.isLoggedIn {
            do {
                let cloud = try await ApiClient.shared.saveIptvSource(id: editingId, name: name, url: url, userAgent: ua, referer: referer, epgUrl: epg)
                store.applyIptvSources(cloud.sources, activeId: cloud.activeId, epgUrl: cloud.epgUrl)
                hintText = "已保存并同步至云端"
            } catch {
                hintText = "本地已保存（云同步失败）"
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
        if store.isLoggedIn, let cloud = try? await ApiClient.shared.deleteIptvSource(id: src.id) {
            store.applyIptvSources(cloud.sources, activeId: cloud.activeId)
        }
        onChanged()
    }
}
