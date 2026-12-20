import AVFoundation
import UIKit

enum OrientationManager {
    static var mask: UIInterfaceOrientationMask = UIDevice.current.userInterfaceIdiom == .pad ? .all : .portrait

    static func setOrientation(_ newMask: UIInterfaceOrientationMask, preferred: UIInterfaceOrientationMask? = nil) {
        mask = newMask
        guard let windowScene = UIApplication.shared.connectedScenes
            .compactMap({ $0 as? UIWindowScene })
            .first(where: { $0.activationState == .foregroundActive }) ?? UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first else {
            return
        }
        for win in windowScene.windows {
            var curVC = win.rootViewController
            while let vc = curVC {
                vc.setNeedsUpdateOfSupportedInterfaceOrientations()
                curVC = vc.presentedViewController
            }
        }
        let target = preferred ?? newMask
        windowScene.requestGeometryUpdate(.iOS(interfaceOrientations: target)) { _ in }
    }

    static func lockPortraitIfPhone() {
        if UIDevice.current.userInterfaceIdiom == .phone {
            setOrientation(.portrait, preferred: .portrait)
        } else {
            setOrientation(.all)
        }
    }

    static func enterLandscape() {
        if UIDevice.current.userInterfaceIdiom == .phone {
            setOrientation([.landscapeLeft, .landscapeRight], preferred: .landscapeRight)
        } else {
            setOrientation(.all)
        }
    }

    static func switchToPortrait() {
        if UIDevice.current.userInterfaceIdiom == .phone {
            setOrientation([.portrait, .landscapeLeft, .landscapeRight], preferred: .portrait)
        } else {
            setOrientation(.all)
        }
    }

    static func allowLandscape() {
        setOrientation([.landscapeLeft, .landscapeRight, .portrait])
    }

    static func forceLandscape() {
        enterLandscape()
    }
}

func setPlaybackAudioSession(active: Bool) {
    let session = AVAudioSession.sharedInstance()
    if active {
        try? session.setCategory(.playback, mode: .moviePlayback, options: [])
        try? session.setActive(true)
    } else {
        try? session.setCategory(.ambient, mode: .default, options: [])
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
    }
}

extension Notification.Name {
    static let yunzhongQuickAction = Notification.Name("yunzhongQuickAction")
}

final class IosAppDelegate: NSObject, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        // Default to .ambient so launching the app never interrupts user's background music.
        try? AVAudioSession.sharedInstance().setCategory(.ambient, mode: .default, options: [])
        registerQuickActions(application)
        return true
    }

    func application(
        _ application: UIApplication,
        supportedInterfaceOrientationsFor window: UIWindow?
    ) -> UIInterfaceOrientationMask {
        OrientationManager.mask
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        if let shortcut = options.shortcutItem {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
                NotificationCenter.default.post(name: .yunzhongQuickAction, object: shortcut.type)
            }
        }
        let cfg = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
        cfg.delegateClass = IosSceneDelegate.self
        return cfg
    }

    private func registerQuickActions(_ application: UIApplication) {
        application.shortcutItems = [
            UIApplicationShortcutItem(
                type: "scan",
                localizedTitle: "扫一扫登录电视",
                localizedSubtitle: "免密授权 Apple TV / Android TV",
                icon: UIApplicationShortcutIcon(systemImageName: "qrcode.viewfinder")
            ),
            UIApplicationShortcutItem(
                type: "search",
                localizedTitle: "搜索影视",
                localizedSubtitle: "番剧 / 电影 / 剧集 / 短剧",
                icon: UIApplicationShortcutIcon(systemImageName: "magnifyingglass")
            ),
            UIApplicationShortcutItem(
                type: "iptv",
                localizedTitle: "IPTV 直播",
                localizedSubtitle: "电视直播频道与节目单",
                icon: UIApplicationShortcutIcon(systemImageName: "tv")
            ),
            UIApplicationShortcutItem(
                type: "library",
                localizedTitle: "我的片单",
                localizedSubtitle: "在追 / 想看 / 已看完",
                icon: UIApplicationShortcutIcon(systemImageName: "bookmark.fill")
            )
        ]
    }
}

final class IosSceneDelegate: NSObject, UIWindowSceneDelegate {
    func windowScene(
        _ windowScene: UIWindowScene,
        performActionFor shortcutItem: UIApplicationShortcutItem,
        completionHandler: @escaping (Bool) -> Void
    ) {
        NotificationCenter.default.post(name: .yunzhongQuickAction, object: shortcutItem.type)
        completionHandler(true)
    }
}
