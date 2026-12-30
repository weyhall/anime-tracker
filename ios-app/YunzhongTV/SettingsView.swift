import SwiftUI

struct SettingsView: View {
    @EnvironmentObject private var store: AppStore

    @State private var serverInput: String = ""
    @State private var usernameInput: String = "admin"
    @State private var passwordInput: String = ""
    @State private var inviteInput: String = ""
    @State private var isRegisterMode: Bool = false
    @State private var healthResult: String? = nil
    @State private var healthIsError: Bool = false
    @State private var statusBanner: String? = nil
    @State private var isWorking: Bool = false
    @State private var showChangePwdSheet = false
    @State private var showIptvSheet = false
    @State private var showSmartImportSheet = false
    @State private var lanHostInput = ""
    @ObservedObject private var lanCastClient = LanCastClient.shared

    private let skipOptions = [0, 60, 85, 90, 120]
    private let opacityOptions: [Double] = [0.6, 0.85, 1.0]

    private var appVersion: String {
        let ver = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "3.0.0"
        let build = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "5"
        return "\(ver) (\(build))"
    }

    var body: some View {
        NavigationStack {
            Form {
                if let banner = statusBanner {
                    Section {
                        Text(banner)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(AppTheme.accent)
                    }
                }

                // 1. Account
                Section("账号与联动") {
                    if store.isLoggedIn {
                        HStack {
                            Image(systemName: "person.crop.circle.fill")
                                .font(.title2)
                                .foregroundStyle(AppTheme.accent)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(store.username).font(.headline)
                                Text(store.baseUrl).font(.caption).foregroundStyle(AppTheme.textMuted)
                            }
                            Spacer()
                            Text("已登录")
                                .font(.caption.bold())
                                .foregroundStyle(AppTheme.accent)
                        }

                        Button {
                            store.showQrScannerSheet = true
                        } label: {
                            Label("扫一扫登录电视（免密授权）", systemImage: "qrcode.viewfinder")
                                .foregroundStyle(AppTheme.accent)
                        }

                        Button("修改登录密码") { showChangePwdSheet = true }

                        Button("退出登录", role: .destructive) {
                            Task { await performLogout() }
                        }
                    } else {
                        Picker("操作", selection: $isRegisterMode) {
                            Text("登录").tag(false)
                            Text("注册").tag(true)
                        }
                        .pickerStyle(.segmented)

                        TextField("用户名（admin 或注册名）", text: $usernameInput)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        SecureField("密码", text: $passwordInput)
                        if isRegisterMode {
                            TextField("邀请码（若开启邀请注册）", text: $inviteInput)
                                .textInputAutocapitalization(.characters)
                                .autocorrectionDisabled()
                        }

                        Button(isWorking ? "处理中..." : (isRegisterMode ? "注册并登录" : "登录并同步")) {
                            Task { await performAuth() }
                        }
                        .disabled(isWorking)
                    }
                }

                if !store.savedAccounts.isEmpty {
                    Section("多账号快捷切换") {
                        ForEach(store.savedAccounts) { acc in
                            let isCurrent = store.isLoggedIn && acc.username.lowercased() == store.username.lowercased() && acc.baseUrl == store.baseUrl
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(acc.username).font(.subheadline.weight(.semibold))
                                    Text(acc.baseUrl).font(.caption2).foregroundStyle(AppTheme.textMuted)
                                }
                                Spacer()
                                if isCurrent {
                                    Image(systemName: "checkmark.circle.fill").foregroundStyle(AppTheme.accent)
                                } else {
                                    Button("切换") {
                                        store.switchToAccountProfile(acc)
                                        serverInput = store.baseUrl
                                        usernameInput = store.username
                                        Task { await store.syncIptvFromCloud() }
                                        statusBanner = "已切换至：\(acc.username)"
                                    }
                                    .buttonStyle(MobilePillButtonStyle())
                                }
                            }
                            .swipeActions(edge: .trailing) {
                                if !isCurrent {
                                    Button("移除", role: .destructive) {
                                        store.removeAccountProfile(id: acc.id)
                                    }
                                }
                            }
                        }
                    }
                }

                // 2. Server
                Section("服务器配置") {
                    TextField("https://tv.1007.us.ci", text: $serverInput)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()

                    HStack(spacing: 12) {
                        Button("测试节点连通性") {
                            Task { await testHealth() }
                        }
                        .disabled(isWorking)
                        Spacer()
                        Button("保存节点地址") {
                            let trimmed = serverInput.trimmingCharacters(in: .whitespacesAndNewlines)
                            guard !trimmed.isEmpty else { return }
                            ApiClient.shared.baseUrl = trimmed
                            store.refreshAuthState()
                            serverInput = store.baseUrl
                            Haptics.success()
                            statusBanner = "已保存服务器节点：\(store.baseUrl)"
                        }
                        .foregroundStyle(AppTheme.accent)
                    }

                    if let res = healthResult {
                        Text(res)
                            .font(.caption)
                            .foregroundStyle(healthIsError ? AppTheme.danger : AppTheme.accent)
                    }
                }

                // 3. Playback Preferences
                Section("播放增强") {
                    Toggle("M3U8 智能去切片广告", isOn: Binding(
                        get: { store.enableAdFilter },
                        set: { store.setEnableAdFilter($0) }
                    ))
                    Toggle("自动追番打卡（85%）", isOn: Binding(
                        get: { store.autoScrobble },
                        set: { store.setAutoScrobble($0) }
                    ))
                    Toggle("聚合弹幕（全屏可用）", isOn: Binding(
                        get: { store.danmakuEnabled },
                        set: { store.setDanmakuEnabled($0) }
                    ))
                    Picker("弹幕透明度", selection: Binding(
                        get: { store.danmakuOpacity },
                        set: { store.setDanmakuOpacity($0) }
                    )) {
                        ForEach(opacityOptions, id: \.self) { op in
                            Text("\(Int(op * 100))%").tag(op)
                        }
                    }
                    Picker("字幕样式预设", selection: Binding(
                        get: { store.subtitleStylePreset },
                        set: { store.setSubtitleStylePreset($0) }
                    )) {
                        Text("标准白字").tag("standard")
                        Text("黄字黑边").tag("yellow")
                        Text("大号高对比").tag("large")
                    }
                    Toggle("社区精准自动跳片头/尾", isOn: Binding(
                        get: { store.smartSkipEnabled },
                        set: { store.setSmartSkipEnabled($0) }
                    ))
                    Picker("全局跳片头", selection: Binding(
                        get: { store.skipIntroSeconds },
                        set: { store.setSkipIntro($0) }
                    )) {
                        ForEach(skipOptions, id: \.self) { s in
                            Text(s == 0 ? "关闭" : "\(s) 秒").tag(s)
                        }
                    }
                    Picker("全局跳片尾", selection: Binding(
                        get: { store.skipOutroSeconds },
                        set: { store.setSkipOutro($0) }
                    )) {
                        ForEach(skipOptions, id: \.self) { s in
                            Text(s == 0 ? "关闭" : "\(s) 秒").tag(s)
                        }
                    }
                    Toggle("播放时保持屏幕常亮", isOn: Binding(
                        get: { store.keepScreenAwake },
                        set: { store.setKeepScreenAwake($0) }
                    ))
                    Toggle("触感反馈（Taptic）", isOn: Binding(
                        get: { store.hapticsEnabled },
                        set: { store.setHapticsEnabled($0) }
                    ))
                }

                // 4. Watch Statistics (7-day activity & streak)
                Section("观影统计") {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("今日观影")
                                .font(.caption)
                                .foregroundStyle(AppTheme.textMuted)
                            Text(WatchStatsHelper.formatDuration(store.watchStats.todaySeconds))
                                .font(.headline)
                                .foregroundStyle(AppTheme.accent)
                        }
                        Spacer()
                        VStack(alignment: .leading, spacing: 2) {
                            Text("近 7 天")
                                .font(.caption)
                                .foregroundStyle(AppTheme.textMuted)
                            Text(WatchStatsHelper.formatDuration(store.watchStats.weekSeconds))
                                .font(.headline)
                                .foregroundStyle(AppTheme.textPrimary)
                        }
                        Spacer()
                        VStack(alignment: .trailing, spacing: 2) {
                            Text("连续打卡")
                                .font(.caption)
                                .foregroundStyle(AppTheme.textMuted)
                            Text("\(store.watchStats.streakDays) 天")
                                .font(.headline)
                                .foregroundStyle(AppTheme.gold)
                        }
                    }
                    .padding(.vertical, 4)

                    if !store.watchStats.last7Days.isEmpty {
                        let maxSec = max(60, store.watchStats.last7Days.map { $0.seconds }.max() ?? 60)
                        HStack(alignment: .bottom, spacing: 8) {
                            ForEach(store.watchStats.last7Days) { day in
                                VStack(spacing: 4) {
                                    RoundedRectangle(cornerRadius: 4, style: .continuous)
                                        .fill(day.seconds > 0 ? AppTheme.accent : AppTheme.surfaceSoft)
                                        .frame(height: max(6, CGFloat(day.seconds) / CGFloat(maxSec) * 46))
                                    Text(day.shortLabel)
                                        .font(.system(size: 10))
                                        .foregroundStyle(AppTheme.textMuted)
                                }
                                .frame(maxWidth: .infinity)
                            }
                        }
                        .frame(height: 68, alignment: .bottom)
                        .padding(.vertical, 4)
                    }
                }

                // 5. LAN Cast (Zero-dependency Bonjour / Direct HTTP push)
                Section("局域网秒推电视") {
                    if lanCastClient.discoveredTvs.isEmpty {
                        Text("正在局域网搜索 Apple TV（确保同 Wi-Fi 且电视已开启秒推服务）")
                            .font(.caption)
                            .foregroundStyle(AppTheme.textMuted)
                    } else {
                        ForEach(lanCastClient.discoveredTvs) { tv in
                            HStack {
                                Image(systemName: "appletv.fill")
                                    .foregroundStyle(AppTheme.accent)
                                Text(tv.name)
                                    .font(.subheadline)
                                Spacer()
                                Text("已就绪")
                                    .font(.caption)
                                    .foregroundStyle(AppTheme.accent)
                            }
                        }
                    }
                    HStack {
                        TextField("可选手动 IP:端口（如 192.168.1.20:18765）", text: $lanHostInput)
                            .keyboardType(.URL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        Button("保存") {
                            store.setLanTvManualHost(lanHostInput)
                            AppToastPresenter.shared.success(lanHostInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "已切回自动发现" : "已保存电视地址")
                        }
                        .foregroundStyle(AppTheme.accent)
                    }
                }

                // 6. Tools & About
                Section("工具与关于") {
                    Button("智能导入（直播源 / EPG / 备份）") { showSmartImportSheet = true }
                    Button("管理 IPTV 直播源与 EPG") { showIptvSheet = true }
                    Button("清理本地图片与直播缓存", role: .destructive) {
                        store.clearCaches()
                        Haptics.success()
                        AppToastPresenter.shared.success("已清理本地图片、磁盘与直播缓存")
                    }
                    HStack {
                        Text("版本")
                        Spacer()
                        Text("原生版 v\(appVersion)")
                            .foregroundStyle(AppTheme.textMuted)
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(AppTheme.bgGradient.ignoresSafeArea())
            .navigationTitle("我的与设置")
            .sheet(isPresented: $showChangePwdSheet) {
                ChangePasswordSheet { msg in AppToastPresenter.shared.success(msg) }
            }
            .sheet(isPresented: $showIptvSheet) {
                IptvSourceManagerSheet { AppToastPresenter.shared.success("直播源已更新") }
            }
            .sheet(isPresented: $showSmartImportSheet) {
                SmartImportSheet()
            }
            .onAppear {
                serverInput = store.baseUrl
                usernameInput = store.username.isEmpty ? "admin" : store.username
                lanHostInput = store.lanTvManualHost
                Task { await store.refreshWatchStatsFromCloud() }
            }
        }
    }

    private func testHealth() async {
        isWorking = true
        defer { isWorking = false }
        do {
            healthResult = try await ApiClient.shared.checkHealth(serverUrl: serverInput)
            healthIsError = false
            let trimmed = serverInput.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty {
                ApiClient.shared.baseUrl = trimmed
                store.refreshAuthState()
                serverInput = store.baseUrl
            }
            Haptics.success()
        } catch {
            healthResult = "连接失败：\(error.localizedDescription)"
            healthIsError = true
        }
    }

    private func performAuth() async {
        isWorking = true
        defer { isWorking = false }
        do {
            let user: UserInfo
            if isRegisterMode {
                user = try await ApiClient.shared.register(
                    serverUrl: serverInput,
                    username: usernameInput,
                    password: passwordInput,
                    inviteCode: inviteInput
                )
            } else {
                user = try await ApiClient.shared.login(
                    serverUrl: serverInput,
                    username: usernameInput,
                    password: passwordInput
                )
            }
            passwordInput = ""
            inviteInput = ""
            store.refreshAuthState()
            store.saveCurrentAccountProfile()
            await store.syncIptvFromCloud()
            Haptics.success()
            statusBanner = (isRegisterMode ? "注册并登录成功：" : "登录成功：") + user.username
        } catch {
            statusBanner = (isRegisterMode ? "注册失败：" : "登录失败：") + error.localizedDescription
        }
    }

    private func performLogout() async {
        await ApiClient.shared.logout()
        store.refreshAuthState()
        statusBanner = "已退出登录"
    }
}

struct ChangePasswordSheet: View {
    @Environment(\.dismiss) private var dismiss
    let onDone: (String) -> Void

    @State private var currentPwd: String = ""
    @State private var newPwd: String = ""
    @State private var confirmPwd: String = ""
    @State private var errorText: String? = nil
    @State private var isWorking: Bool = false

    var body: some View {
        NavigationStack {
            Form {
                SecureField("当前密码", text: $currentPwd)
                SecureField("新密码（6-72 位）", text: $newPwd)
                SecureField("确认新密码", text: $confirmPwd)
                if let err = errorText {
                    Text(err).font(.caption).foregroundStyle(AppTheme.danger)
                }
                Button(isWorking ? "提交中..." : "确认修改") {
                    Task { await submit() }
                }
                .disabled(isWorking)
            }
            .navigationTitle("修改登录密码")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("取消") { dismiss() }
                }
            }
        }
    }

    private func submit() async {
        guard newPwd.count >= 6 && newPwd.count <= 72 else {
            errorText = "新密码长度须为 6-72 位"
            return
        }
        guard newPwd == confirmPwd else {
            errorText = "两次输入的新密码不一致"
            return
        }
        isWorking = true
        defer { isWorking = false }
        do {
            try await ApiClient.shared.changePassword(currentPassword: currentPwd, newPassword: newPwd)
            onDone("登录密码已更新")
            dismiss()
        } catch {
            errorText = "修改失败：\(error.localizedDescription)"
        }
    }
}

struct SmartImportSheet: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: AppStore

    @State private var inputText: String = ""
    @State private var customName: String = ""
    @State private var isWorking: Bool = false

    private var detectedKind: SmartImportKind {
        let trimmed = inputText.trimmingCharacters(in: .whitespacesAndNewlines)
        let isUrl = (trimmed.lowercased().hasPrefix("http://") || trimmed.lowercased().hasPrefix("https://")) && !trimmed.contains("\n")
        return SmartImportHelper.detectKind(content: isUrl ? "" : trimmed, sourceUrl: isUrl ? trimmed : "")
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("识别结果") {
                    HStack {
                        Text("自动识别类型")
                        Spacer()
                        Text(inputText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "等待输入" : detectedKind.rawValue)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(AppTheme.accent)
                    }
                    Button("从剪贴板读取") {
                        if let clip = UIPasteboard.general.string, !clip.isEmpty {
                            inputText = clip
                            Haptics.selection()
                        } else {
                            AppToastPresenter.shared.warning("剪贴板为空")
                        }
                    }
                }
                Section("粘贴链接或 JSON 配置") {
                    TextField("可选备注名称（用于直播源）", text: $customName)
                    TextEditor(text: $inputText)
                        .frame(minHeight: 130)
                        .font(.system(size: 13, design: .monospaced))
                }
                Section {
                    Button(isWorking ? "识别并导入中..." : "一键识别并导入") {
                        Task {
                            isWorking = true
                            let (ok, msg) = await store.performSmartImport(input: inputText, customName: customName)
                            isWorking = false
                            if ok {
                                Haptics.success()
                                AppToastPresenter.shared.success(msg)
                                dismiss()
                            } else {
                                AppToastPresenter.shared.error(msg)
                            }
                        }
                    }
                    .disabled(isWorking)
                }
            }
            .navigationTitle("智能导入中心")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("关闭") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}
