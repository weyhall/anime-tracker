import CoreImage.CIFilterBuiltins
import SwiftUI

struct MyLibraryRoute: Hashable {
    let initialMediaType: String
}

struct SettingsView: View {
    @EnvironmentObject private var store: AppStore

    @State private var serverInput: String = ""
    @State private var usernameInput: String = "admin"
    @State private var passwordInput: String = ""
    @State private var healthResult: String? = nil
    @State private var healthIsError: Bool = false
    @State private var statusBanner: String? = nil
    @State private var isWorking: Bool = false
    @State private var showChangePwdSheet = false
    @State private var showIptvSheet = false
    @State private var showQrLoginSheet = false
    @State private var showQrTransferSheet = false
    @State private var showSmartImportSheet = false
    @State private var navPath = NavigationPath()
    @ObservedObject private var lanServer = LanCastServer.shared

    private let skipOptions = [0, 60, 85, 90, 120]
    private let opacityOptions: [Double] = [0.6, 0.85, 1.0]
    private let myCategories: [(key: String, label: String, icon: String)] = [
        ("anime", "我的追番", "sparkles.tv"),
        ("movie", "我的电影", "film"),
        ("tv", "我的剧集", "tv"),
        ("short", "我的短剧", "play.rectangle.on.rectangle")
    ]

    private var appVersion: String {
        Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0.0"
    }

    var body: some View {
        NavigationStack(path: $navPath) {
            ScrollView {
            VStack(alignment: .leading, spacing: 28) {
                HStack {
                    Text("账号与设置")
                        .font(.system(size: 40, weight: .bold))
                        .foregroundStyle(AppTheme.textPrimary)
                    Spacer()
                    Text(store.isLoggedIn ? "已登录：\(store.username)" : "未登录（游客浏览）")
                        .font(.system(size: 22, weight: .semibold))
                        .foregroundStyle(store.isLoggedIn ? AppTheme.accent : AppTheme.textMuted)
                        .padding(.horizontal, 22)
                        .padding(.vertical, 10)
                        .tvGlassCapsule(selected: store.isLoggedIn)
                }

                if let banner = statusBanner {
                    Text(banner)
                        .font(.system(size: 22, weight: .medium))
                        .foregroundStyle(AppTheme.accent)
                        .padding(.horizontal, 22)
                        .padding(.vertical, 10)
                        .tvGlassCapsule(selected: true)
                }

                // 1. Personal Cloud Library Hub
                VStack(alignment: .leading, spacing: 18) {
                    Text("我的片单（个人云端收藏）")
                        .font(.system(size: 26, weight: .bold))
                        .foregroundStyle(AppTheme.accent)

                    HStack(spacing: 20) {
                        ForEach(myCategories, id: \.key) { cat in
                            Button {
                                guard store.isLoggedIn else {
                                    statusBanner = "请先在下方登录账号以查看我的片单"
                                    return
                                }
                                navPath.append(MyLibraryRoute(initialMediaType: cat.key))
                            } label: {
                                HStack(spacing: 12) {
                                    Image(systemName: cat.icon)
                                    Text(cat.label)
                                }
                                .frame(maxWidth: .infinity)
                            }
                            .buttonStyle(GlassActionButtonStyle())
                        }
                    }
                }
                .padding(28)
                .tvGlassSurface(cornerRadius: 24)

                // 2. Server & Account Sync
                VStack(alignment: .leading, spacing: 18) {
                    Text("服务器与账号同步")
                        .font(.system(size: 26, weight: .bold))
                        .foregroundStyle(AppTheme.accent)

                    HStack(spacing: 16) {
                        TextField("https://tv.1007.us.ci", text: $serverInput)
                            .frame(maxWidth: .infinity)
                        Button("测试连通") {
                            Task { await testHealth() }
                        }
                        .buttonStyle(GlassActionButtonStyle())
                        .disabled(isWorking)
                    }

                    if let res = healthResult {
                        Text(res)
                            .font(.system(size: 20))
                            .foregroundStyle(healthIsError ? AppTheme.danger : AppTheme.accent)
                    }

                    HStack(spacing: 16) {
                        TextField("用户名（admin）", text: $usernameInput)
                            .frame(maxWidth: .infinity)
                        SecureField("登录密码", text: $passwordInput)
                            .frame(maxWidth: .infinity)
                    }

                    HStack(spacing: 16) {
                        Button(isWorking ? "处理中..." : "登录并同步") {
                            Task { await performLogin() }
                        }
                        .buttonStyle(GlassActionButtonStyle(prominent: true))
                        .disabled(isWorking)

                        Button {
                            showQrLoginSheet = true
                        } label: {
                            Label("手机扫码登录", systemImage: "qrcode.viewfinder")
                        }
                        .buttonStyle(GlassActionButtonStyle())
                        .disabled(isWorking)

                        if store.isLoggedIn {
                            Button("修改登录密码") {
                                showChangePwdSheet = true
                            }
                            .buttonStyle(GlassActionButtonStyle())

                            Button("退出登录") {
                                Task { await performLogout() }
                            }
                            .buttonStyle(GlassActionButtonStyle(destructive: true))
                        }
                    }

                    if !store.savedAccounts.isEmpty {
                        VStack(alignment: .leading, spacing: 12) {
                            Text("已保存账号（一键切换家庭成员片单）")
                                .font(.system(size: 20, weight: .medium))
                                .foregroundStyle(AppTheme.textMuted)
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 14) {
                                    ForEach(store.savedAccounts) { acc in
                                        let isCurrent = store.isLoggedIn && acc.username.lowercased() == store.username.lowercased() && acc.baseUrl == store.baseUrl
                                        HStack(spacing: 8) {
                                            Button(isCurrent ? "当前：\(acc.username)" : "切换：\(acc.username)") {
                                                store.switchToAccountProfile(acc)
                                                serverInput = store.baseUrl
                                                usernameInput = store.username
                                                Task { await store.syncIptvFromCloud() }
                                                statusBanner = "已切换至账号：\(acc.username)"
                                            }
                                            .buttonStyle(FilterPillButtonStyle(selected: isCurrent))

                                            if !isCurrent {
                                                Button("移除") {
                                                    store.removeAccountProfile(id: acc.id)
                                                }
                                                .buttonStyle(GlassActionButtonStyle(destructive: true))
                                            }
                                        }
                                    }
                                }
                                .padding(.vertical, 4)
                            }
                        }
                        .padding(.top, 4)
                    }
                }
                .padding(28)
                .tvGlassSurface(cornerRadius: 24)

                // 3. Playback & Tools
                VStack(alignment: .leading, spacing: 18) {
                    Text("播放与工具偏好")
                        .font(.system(size: 26, weight: .bold))
                        .foregroundStyle(AppTheme.accent)

                    HStack(spacing: 18) {
                        Button(store.enableAdFilter ? "智能去切片广告：开" : "智能去切片广告：关") {
                            store.setEnableAdFilter(!store.enableAdFilter)
                        }
                        .buttonStyle(FilterPillButtonStyle(selected: store.enableAdFilter))

                        Button(store.autoScrobble ? "自动追番打卡 (85%)：开" : "自动追番打卡：关") {
                            store.setAutoScrobble(!store.autoScrobble)
                        }
                        .buttonStyle(FilterPillButtonStyle(selected: store.autoScrobble))

                        Button(store.danmakuEnabled ? "聚合弹幕：开" : "聚合弹幕：关") {
                            store.setDanmakuEnabled(!store.danmakuEnabled)
                        }
                        .buttonStyle(FilterPillButtonStyle(selected: store.danmakuEnabled))

                        Button("弹幕透明度：\(Int(store.danmakuOpacity * 100))%") {
                            let idx = opacityOptions.firstIndex(where: { abs($0 - store.danmakuOpacity) < 0.05 }) ?? 1
                            store.setDanmakuOpacity(opacityOptions[(idx + 1) % opacityOptions.count])
                        }
                        .buttonStyle(GlassActionButtonStyle())
                    }

                    HStack(spacing: 18) {
                        Button(store.smartSkipEnabled ? "社区精准跳片头/尾：开" : "社区精准跳片头/尾：关") {
                            store.setSmartSkipEnabled(!store.smartSkipEnabled)
                        }
                        .buttonStyle(FilterPillButtonStyle(selected: store.smartSkipEnabled))

                        Button(store.skipIntroSeconds > 0 ? "全局跳片头：\(store.skipIntroSeconds)s" : "全局跳片头：关") {
                            let idx = skipOptions.firstIndex(of: store.skipIntroSeconds) ?? 0
                            store.setSkipIntro(skipOptions[(idx + 1) % skipOptions.count])
                        }
                        .buttonStyle(GlassActionButtonStyle())

                        Button(store.skipOutroSeconds > 0 ? "全局跳片尾：\(store.skipOutroSeconds)s" : "全局跳片尾：关") {
                            let idx = skipOptions.firstIndex(of: store.skipOutroSeconds) ?? 0
                            store.setSkipOutro(skipOptions[(idx + 1) % skipOptions.count])
                        }
                        .buttonStyle(GlassActionButtonStyle())

                        Button("智能导入") {
                            showSmartImportSheet = true
                        }
                        .buttonStyle(GlassActionButtonStyle())

                        Button("管理直播源") {
                            showIptvSheet = true
                        }
                        .buttonStyle(GlassActionButtonStyle())

                        Button("清理本地缓存") {
                            store.clearCaches()
                            AppToastPresenter.shared.success("已清理本地图片、磁盘与直播歌单缓存")
                        }
                        .buttonStyle(GlassActionButtonStyle())
                    }

                    HStack(spacing: 18) {
                        Button(store.lanCastEnabled ? "局域网秒推服务：开" : "局域网秒推服务：关") {
                            store.setLanCastEnabled(!store.lanCastEnabled)
                        }
                        .buttonStyle(FilterPillButtonStyle(selected: store.lanCastEnabled))

                        Button("扫码传源 / 导日志") {
                            showQrTransferSheet = true
                        }
                        .buttonStyle(GlassActionButtonStyle())
                        .disabled(!lanServer.isRunning)

                        Text(lanServer.isRunning ? "监听地址：\(lanServer.localAddress)" : "局域网秒推未运行")
                            .font(.system(size: 20))
                            .foregroundStyle(lanServer.isRunning ? AppTheme.accent : AppTheme.textMuted)
                        Spacer()
                    }

                    HStack(spacing: 18) {
                        let scaleLabels = ["标准", "大号", "超大"]
                        let curScaleLabel = scaleLabels.indices.contains(store.tvFontScaleLevel) ? scaleLabels[store.tvFontScaleLevel] : "标准"
                        Button("界面字号：\(curScaleLabel)") {
                            store.setTvFontScaleLevel((store.tvFontScaleLevel + 1) % 3)
                        }
                        .buttonStyle(GlassActionButtonStyle())

                        Button(store.minimalLiveMode ? "极简直播模式：开" : "极简直播模式：关") {
                            store.setMinimalLiveMode(!store.minimalLiveMode)
                        }
                        .buttonStyle(FilterPillButtonStyle(selected: store.minimalLiveMode))

                        let subLabels = ["standard": "标准白字", "yellow": "黄字黑边", "large": "大号高对比"]
                        Button("字幕样式：\(subLabels[store.subtitleStylePreset] ?? "标准白字")") {
                            let order = ["standard", "yellow", "large"]
                            let idx = order.firstIndex(of: store.subtitleStylePreset) ?? 0
                            store.setSubtitleStylePreset(order[(idx + 1) % order.count])
                        }
                        .buttonStyle(GlassActionButtonStyle())
                        Spacer()
                    }

                    Text("云中TV tvOS 27 原生客户端 · v\(appVersion)")
                        .font(.system(size: 20))
                        .foregroundStyle(AppTheme.textMuted)
                        .padding(.top, 4)
                }
                .padding(28)
                .tvGlassSurface(cornerRadius: 24)

                // 4. Watch Statistics Card
                VStack(alignment: .leading, spacing: 18) {
                    HStack {
                        Text("观影统计（近 7 天）")
                            .font(.system(size: 26, weight: .bold))
                            .foregroundStyle(AppTheme.accent)
                        Spacer()
                        Text("今日 \(WatchStatsHelper.formatDuration(store.watchStats.todaySeconds)) · 本周 \(WatchStatsHelper.formatDuration(store.watchStats.weekSeconds)) · 连续 \(store.watchStats.streakDays) 天")
                            .font(.system(size: 20, weight: .medium))
                            .foregroundStyle(AppTheme.textPrimary)
                    }
                    if !store.watchStats.last7Days.isEmpty {
                        let maxSec = max(60, store.watchStats.last7Days.map { $0.seconds }.max() ?? 60)
                        HStack(alignment: .bottom, spacing: 20) {
                            ForEach(store.watchStats.last7Days) { day in
                                VStack(spacing: 8) {
                                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                                        .fill(day.seconds > 0 ? AppTheme.accent : AppTheme.surfaceSoft)
                                        .frame(height: max(10, CGFloat(day.seconds) / CGFloat(maxSec) * 90))
                                    Text(day.shortLabel)
                                        .font(.system(size: 16))
                                        .foregroundStyle(AppTheme.textMuted)
                                }
                                .frame(maxWidth: .infinity)
                            }
                        }
                        .frame(height: 126, alignment: .bottom)
                    }
                }
                .padding(28)
                .tvGlassSurface(cornerRadius: 24)
            }
            .padding(.horizontal, 52)
            .padding(.vertical, 36)
            }
            .background(AppTheme.bgGradient.ignoresSafeArea())
            .navigationDestination(for: MyLibraryRoute.self) { route in
                MyLibraryView(initialMediaType: route.initialMediaType)
            }
            .navigationDestination(for: MediaItem.self) { item in
                MediaDetailView(initialItem: item)
            }
        }
        .sheet(isPresented: $showChangePwdSheet) {
            ChangePasswordSheet { msg in
                AppToastPresenter.shared.success(msg)
            }
        }
        .sheet(isPresented: $showIptvSheet) {
            IptvSourceManagerSheet {
                AppToastPresenter.shared.success("直播源已更新")
            }
        }
        .sheet(isPresented: $showSmartImportSheet) {
            TvSmartImportSheet()
        }
        .sheet(isPresented: $showQrLoginSheet) {
            QrLoginSheet(serverUrl: serverInput) { user in
                usernameInput = user.username
                serverInput = store.baseUrl
                AppToastPresenter.shared.success("扫码登录成功：\(user.username)，已自动同步云端数据")
            }
        }
        .sheet(isPresented: $showQrTransferSheet) {
            TvQrTransferSheet(baseAddress: lanServer.localAddress)
        }
        .onAppear {
            serverInput = store.baseUrl
            usernameInput = store.username.isEmpty ? "admin" : store.username
            Task { await store.refreshWatchStatsFromCloud() }
        }
    }

    private func testHealth() async {
        isWorking = true
        defer { isWorking = false }
        do {
            healthResult = try await ApiClient.shared.checkHealth(serverUrl: serverInput)
            healthIsError = false
        } catch {
            healthResult = "连接失败：\(error.localizedDescription)"
            healthIsError = true
        }
    }

    private func performLogin() async {
        isWorking = true
        defer { isWorking = false }
        do {
            let user = try await ApiClient.shared.login(
                serverUrl: serverInput,
                username: usernameInput,
                password: passwordInput
            )
            passwordInput = ""
            store.refreshAuthState()
            store.saveCurrentAccountProfile()
            await store.syncIptvFromCloud()
            statusBanner = "登录成功：\(user.username)，已自动同步云端 IPTV 直播源"
        } catch {
            statusBanner = "登录失败：\(error.localizedDescription)"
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
            VStack(alignment: .leading, spacing: 20) {
                SecureField("当前密码", text: $currentPwd)
                SecureField("新密码（6-72 位）", text: $newPwd)
                SecureField("确认新密码", text: $confirmPwd)

                if let err = errorText {
                    Text(err)
                        .font(.system(size: 20))
                        .foregroundStyle(AppTheme.danger)
                }

                HStack(spacing: 16) {
                    Button(isWorking ? "提交中..." : "确认修改") {
                        Task { await submit() }
                    }
                    .buttonStyle(GlassActionButtonStyle(prominent: true))
                    .disabled(isWorking)

                    Button("取消") { dismiss() }
                        .buttonStyle(GlassActionButtonStyle())
                }
                Spacer()
            }
            .padding(52)
            .background(AppTheme.bgGradient.ignoresSafeArea())
            .navigationTitle("修改登录密码")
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

struct TvSmartImportSheet: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: AppStore

    @State private var inputText: String = ""
    @State private var customName: String = ""
    @State private var isWorking: Bool = false
    @State private var message: String = ""

    private var detectedKind: SmartImportKind {
        let trimmed = inputText.trimmingCharacters(in: .whitespacesAndNewlines)
        let isUrl = (trimmed.lowercased().hasPrefix("http://") || trimmed.lowercased().hasPrefix("https://")) && !trimmed.contains("\n")
        return SmartImportHelper.detectKind(content: isUrl ? "" : trimmed, sourceUrl: isUrl ? trimmed : "")
    }

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 24) {
                Text("智能导入中心（自动识别直播源 / EPG / 备份）")
                    .font(.system(size: 32, weight: .bold))
                    .foregroundStyle(AppTheme.accent)

                Text("识别类型：\(inputText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "等待输入" : detectedKind.rawValue)")
                    .font(.system(size: 22, weight: .medium))
                    .foregroundStyle(AppTheme.textPrimary)

                TextField("可选直播源名称（如：家里光纤源）", text: $customName)
                TextField("粘贴 M3U/TXT 链接、EPG XML 链接或 JSON", text: $inputText)

                if !message.isEmpty {
                    Text(message)
                        .font(.system(size: 20))
                        .foregroundStyle(AppTheme.gold)
                }

                HStack(spacing: 20) {
                    Button(isWorking ? "导入中..." : "一键识别并导入") {
                        Task {
                            isWorking = true
                            let (ok, msg) = await store.performSmartImport(input: inputText, customName: customName)
                            isWorking = false
                            message = msg
                            if ok {
                                AppToastPresenter.shared.success(msg)
                                dismiss()
                            } else {
                                AppToastPresenter.shared.error(msg)
                            }
                        }
                    }
                    .buttonStyle(GlassActionButtonStyle(prominent: true))
                    .disabled(isWorking)

                    Button("关闭") { dismiss() }
                        .buttonStyle(GlassActionButtonStyle())
                }
                Spacer()
            }
            .padding(56)
            .background(AppTheme.bgGradient.ignoresSafeArea())
        }
    }
}

struct TvQrTransferSheet: View {
    @Environment(\.dismiss) private var dismiss
    let baseAddress: String

    private var uploadUrl: String { "\(baseAddress)/upload" }
    private var logsUrl: String { "\(baseAddress)/logs" }

    var body: some View {
        NavigationStack {
            HStack(spacing: 56) {
                VStack(spacing: 16) {
                    Text("手机扫码传直播源")
                        .font(.system(size: 28, weight: .bold))
                        .foregroundStyle(AppTheme.accent)
                    if let img = makeQr(uploadUrl) {
                        Image(uiImage: img)
                            .interpolation(.none)
                            .resizable()
                            .scaledToFit()
                            .frame(width: 280, height: 280)
                            .padding(16)
                            .background(RoundedRectangle(cornerRadius: 20).fill(.white))
                    }
                    Text(uploadUrl)
                        .font(.system(size: 18, design: .monospaced))
                        .foregroundStyle(AppTheme.textMuted)
                    Text("支持 M3U / TXT 订阅、Xtream Codes 与 EPG 链接")
                        .font(.system(size: 18))
                        .foregroundStyle(AppTheme.textPrimary)
                }

                VStack(spacing: 16) {
                    Text("扫码导出诊断日志")
                        .font(.system(size: 28, weight: .bold))
                        .foregroundStyle(AppTheme.gold)
                    if let img = makeQr(logsUrl) {
                        Image(uiImage: img)
                            .interpolation(.none)
                            .resizable()
                            .scaledToFit()
                            .frame(width: 280, height: 280)
                            .padding(16)
                            .background(RoundedRectangle(cornerRadius: 20).fill(.white))
                    }
                    Text(logsUrl)
                        .font(.system(size: 18, design: .monospaced))
                        .foregroundStyle(AppTheme.textMuted)
                    Text("手机浏览器可查看、复制或下载 .txt 诊断报告")
                        .font(.system(size: 18))
                        .foregroundStyle(AppTheme.textPrimary)
                }
            }
            .padding(56)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(AppTheme.bgGradient.ignoresSafeArea())
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭") { dismiss() }
                }
            }
        }
    }

    private func makeQr(_ content: String) -> UIImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(content.utf8)
        filter.correctionLevel = "M"
        guard let output = filter.outputImage else { return nil }
        let scaled = output.transformed(by: CGAffineTransform(scaleX: 10, y: 10))
        let ctx = CIContext()
        guard let cg = ctx.createCGImage(scaled, from: scaled.extent) else { return nil }
        return UIImage(cgImage: cg)
    }
}
