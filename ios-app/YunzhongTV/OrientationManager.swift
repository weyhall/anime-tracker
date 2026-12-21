import AVFoundation
import SwiftUI
import UIKit

// MARK: - Orientation State (Shared Software-Landscape Fallback Flag)

@MainActor
final class OrientationState: ObservableObject {
    static let shared = OrientationState()
    /// Automatically turns true ONLY when the OS refuses hardware landscape rotation
    /// (e.g. Control Center Portrait Orientation Lock on iPhone or iOS scene quirk).
    /// Immediately resets to false the moment hardware landscape activates or user exits.
    @Published var softLandscapeActive: Bool = false
}

// MARK: - Recursive Orientation Manager

enum OrientationManager {
    static var mask: UIInterfaceOrientationMask = UIDevice.current.userInterfaceIdiom == .pad ? .all : .portrait
    static var preferredPresentationOrientation: UIInterfaceOrientation = .portrait
    private static var fallbackCheckWorkItem: DispatchWorkItem?

    static func activeWindowScene() -> UIWindowScene? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return scenes.first(where: { $0.activationState == .foregroundActive }) ?? scenes.first
    }

    static func activeKeyWindow(in scene: UIWindowScene?) -> UIWindow? {
        guard let scene = scene else { return nil }
        return scene.windows.first(where: { $0.isKeyWindow }) ?? scene.windows.first
    }

    private static func notifyAllViewControllers(from root: UIViewController?, visited: inout Set<ObjectIdentifier>) {
        guard let vc = root else { return }
        let id = ObjectIdentifier(vc)
        guard !visited.contains(id) else { return }
        visited.insert(id)

        vc.setNeedsUpdateOfSupportedInterfaceOrientations()
        for child in vc.children {
            notifyAllViewControllers(from: child, visited: &visited)
        }
        if let tab = vc as? UITabBarController, let vcs = tab.viewControllers {
            for child in vcs {
                notifyAllViewControllers(from: child, visited: &visited)
            }
        }
        if let nav = vc as? UINavigationController {
            for child in nav.viewControllers {
                notifyAllViewControllers(from: child, visited: &visited)
            }
        }
        if let presented = vc.presentedViewController {
            notifyAllViewControllers(from: presented, visited: &visited)
        }
    }

    static func refreshAllOrientationMasks(in windowScene: UIWindowScene?) {
        guard let windowScene = windowScene else { return }
        var visited = Set<ObjectIdentifier>()
        for win in windowScene.windows {
            notifyAllViewControllers(from: win.rootViewController, visited: &visited)
        }
    }

    static func prepareForLandscapePresentation() {
        fallbackCheckWorkItem?.cancel()
        fallbackCheckWorkItem = nil
        mask = [.landscapeLeft, .landscapeRight]
        preferredPresentationOrientation = .landscapeRight
        refreshAllOrientationMasks(in: activeWindowScene())
    }

    static func setOrientation(
        _ newMask: UIInterfaceOrientationMask,
        preferred: UIInterfaceOrientationMask? = nil,
        allowSoftFallback: Bool = false,
        retryOnFailure: Bool = true
    ) {
        fallbackCheckWorkItem?.cancel()
        fallbackCheckWorkItem = nil

        mask = newMask
        let target = preferred ?? newMask
        let wantsLandscape = !target.contains(.portrait) && (target.contains(.landscapeLeft) || target.contains(.landscapeRight))

        if target.contains(.landscapeRight) && !target.contains(.portrait) {
            preferredPresentationOrientation = .landscapeRight
        } else if target.contains(.landscapeLeft) && !target.contains(.portrait) {
            preferredPresentationOrientation = .landscapeLeft
        } else {
            preferredPresentationOrientation = .portrait
        }

        if !wantsLandscape {
            Task { @MainActor in
                OrientationState.shared.softLandscapeActive = false
            }
        }

        guard let windowScene = activeWindowScene() else {
            if wantsLandscape && allowSoftFallback {
                Task { @MainActor in
                    OrientationState.shared.softLandscapeActive = true
                }
            }
            return
        }

        refreshAllOrientationMasks(in: windowScene)

        DispatchQueue.main.async {
            windowScene.requestGeometryUpdate(.iOS(interfaceOrientations: target)) { _ in
                if retryOnFailure {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
                        setOrientation(newMask, preferred: preferred, allowSoftFallback: allowSoftFallback, retryOnFailure: false)
                    }
                } else if wantsLandscape && allowSoftFallback {
                    if !windowScene.interfaceOrientation.isLandscape {
                        Task { @MainActor in
                            OrientationState.shared.softLandscapeActive = true
                        }
                    }
                }
            }
        }

        if wantsLandscape {
            let work = DispatchWorkItem {
                if windowScene.interfaceOrientation.isLandscape {
                    Task { @MainActor in
                        OrientationState.shared.softLandscapeActive = false
                    }
                } else if retryOnFailure {
                    setOrientation(newMask, preferred: preferred, allowSoftFallback: allowSoftFallback, retryOnFailure: false)
                } else if allowSoftFallback {
                    Task { @MainActor in
                        OrientationState.shared.softLandscapeActive = true
                    }
                }
            }
            fallbackCheckWorkItem = work
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.32, execute: work)
        }
    }

    static func lockPortraitIfPhone() {
        fallbackCheckWorkItem?.cancel()
        fallbackCheckWorkItem = nil
        Task { @MainActor in
            OrientationState.shared.softLandscapeActive = false
        }
        if UIDevice.current.userInterfaceIdiom == .phone {
            setOrientation(.portrait, preferred: .portrait, allowSoftFallback: false)
        } else {
            setOrientation(.all, preferred: .all, allowSoftFallback: false)
        }
    }

    static func enterLandscape(allowSoftFallback: Bool = true) {
        setOrientation([.landscapeLeft, .landscapeRight], preferred: .landscapeRight, allowSoftFallback: allowSoftFallback)
    }

    static func switchToPortrait() {
        fallbackCheckWorkItem?.cancel()
        fallbackCheckWorkItem = nil
        Task { @MainActor in
            OrientationState.shared.softLandscapeActive = false
        }
        setOrientation(.portrait, preferred: .portrait, allowSoftFallback: false)
    }

    static func allowLandscape() {
        setOrientation([.landscapeLeft, .landscapeRight, .portrait], allowSoftFallback: false)
    }

    static func forceLandscape() {
        enterLandscape(allowSoftFallback: true)
    }
}

// MARK: - Orientation-Aware UIHostingController

final class OrientationHostingController<Content: View>: UIHostingController<Content> {
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        OrientationManager.mask
    }

    override var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation {
        OrientationManager.preferredPresentationOrientation
    }

    override var shouldAutorotate: Bool {
        true
    }

    override var prefersHomeIndicatorAutoHidden: Bool {
        true
    }

    override var prefersStatusBarHidden: Bool {
        true
    }

    override var preferredStatusBarUpdateAnimation: UIStatusBarAnimation {
        .fade
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        setNeedsStatusBarAppearanceUpdate()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        setNeedsStatusBarAppearanceUpdate()
        let isLandscapeMask = !OrientationManager.mask.contains(.portrait)
        if isLandscapeMask,
           let orient = view.window?.windowScene?.interfaceOrientation,
           orient.isPortrait {
            OrientationManager.enterLandscape(allowSoftFallback: true)
        }
    }
}

// MARK: - Direct UIKit Player Presenter (Zero SwiftUI Bridge Deadlock)

@MainActor
final class PlayerPresentationManager {
    static let shared = PlayerPresentationManager()
    private weak var activeHostVC: UIViewController?

    private init() {}

    func present<Content: View>(
        initialLandscape: Bool = true,
        store: AppStore,
        @ViewBuilder content: (@escaping () -> Void) -> Content
    ) {
        if let existing = activeHostVC {
            if existing.presentingViewController != nil && !existing.isBeingDismissed {
                return
            }
            activeHostVC = nil
        }

        guard let scene = OrientationManager.activeWindowScene(),
              let window = OrientationManager.activeKeyWindow(in: scene),
              var presenter = window.rootViewController else {
            return
        }
        while let next = presenter.presentedViewController {
            presenter = next
        }

        OrientationState.shared.softLandscapeActive = false
        if initialLandscape {
            OrientationManager.prepareForLandscapePresentation()
        }

        let closeAction: () -> Void = {
            PlayerPresentationManager.shared.dismiss()
        }

        let rootView = content(closeAction)
            .environmentObject(store)
            .preferredColorScheme(.dark)
            .tint(AppTheme.accent)

        let hostVC = OrientationHostingController(rootView: rootView)
        hostVC.modalPresentationStyle = .fullScreen
        hostVC.modalPresentationCapturesStatusBarAppearance = true
        hostVC.view.backgroundColor = .black
        activeHostVC = hostVC

        presenter.present(hostVC, animated: true) {
            hostVC.setNeedsStatusBarAppearanceUpdate()
            if initialLandscape,
               let orient = hostVC.view.window?.windowScene?.interfaceOrientation,
               orient.isPortrait {
                OrientationManager.enterLandscape(allowSoftFallback: true)
            }
        }
    }

    func dismiss(completion: (() -> Void)? = nil) {
        OrientationState.shared.softLandscapeActive = false
        let vc = activeHostVC
        activeHostVC = nil

        if let vc = vc {
            vc.dismiss(animated: true) {
                OrientationManager.lockPortraitIfPhone()
                completion?()
            }
        } else if let scene = OrientationManager.activeWindowScene(),
                  let window = OrientationManager.activeKeyWindow(in: scene),
                  let top = window.rootViewController?.presentedViewController {
            top.dismiss(animated: true) {
                OrientationManager.lockPortraitIfPhone()
                completion?()
            }
        } else {
            OrientationManager.lockPortraitIfPhone()
            completion?()
        }
    }
}

// MARK: - Audio Session & Clean AppDelegate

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
        if let shortcut = launchOptions?[.shortcutItem] as? UIApplicationShortcutItem {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                NotificationCenter.default.post(name: .yunzhongQuickAction, object: shortcut.type)
            }
        }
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
        performActionFor shortcutItem: UIApplicationShortcutItem,
        completionHandler: @escaping (Bool) -> Void
    ) {
        NotificationCenter.default.post(name: .yunzhongQuickAction, object: shortcutItem.type)
        completionHandler(true)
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
