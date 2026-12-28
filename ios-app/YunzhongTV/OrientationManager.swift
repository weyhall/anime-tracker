import AVFoundation
import MediaPlayer
import SwiftUI
import UIKit

// MARK: - Orientation State (Shared Software-Landscape Fallback Flag)

@MainActor
final class OrientationState: ObservableObject {
    static let shared = OrientationState()
    /// Automatically turns true ONLY when the OS refuses hardware landscape rotation
    /// (e.g. Control Center Portrait Orientation Lock on iPhone or host container quirk).
    /// Immediately resets to false the moment hardware landscape activates or user exits.
    @Published var softLandscapeActive: Bool = false
    /// Records the last requestGeometryUpdate error for stream diagnostics visibility.
    @Published var lastGeometryError: String = ""
}

// MARK: - App Notifications

extension Notification.Name {
    static let yunzhongQuickAction = Notification.Name("yunzhongQuickAction")
    static let yunzhongDeepLink = Notification.Name("yunzhongDeepLink")
}

// MARK: - Recursive Orientation Manager

enum OrientationManager {
    static var mask: UIInterfaceOrientationMask = UIDevice.current.userInterfaceIdiom == .pad ? .all : .portrait
    static var preferredPresentationOrientation: UIInterfaceOrientation = .portrait
    static var isPlayerActive: Bool = false

    private static var fallbackCheckWorkItem: DispatchWorkItem?
    private static var retryWorkItem: DispatchWorkItem?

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
        vc.setNeedsStatusBarAppearanceUpdate()
        vc.setNeedsUpdateOfHomeIndicatorAutoHidden()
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

    private static func cancelPendingChecks() {
        fallbackCheckWorkItem?.cancel()
        fallbackCheckWorkItem = nil
        retryWorkItem?.cancel()
        retryWorkItem = nil
    }

    static func prepareForLandscapePresentation() {
        cancelPendingChecks()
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
        cancelPendingChecks()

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
                OrientationState.shared.lastGeometryError = ""
            }
        }

        guard let windowScene = activeWindowScene() else {
            if wantsLandscape && allowSoftFallback {
                Task { @MainActor in
                    OrientationState.shared.softLandscapeActive = true
                    OrientationState.shared.lastGeometryError = "无活动窗口场景"
                }
            }
            return
        }

        refreshAllOrientationMasks(in: windowScene)
        MainRootContainerViewController.shared?.refreshSystemChrome()

        let requestBlock = {
            windowScene.requestGeometryUpdate(.iOS(interfaceOrientations: target)) { error in
                let msg = error.localizedDescription
                Task { @MainActor in
                    OrientationState.shared.lastGeometryError = msg
                }
                if retryOnFailure {
                    let retry = DispatchWorkItem {
                        if wantsLandscape && windowScene.interfaceOrientation.isLandscape {
                            Task { @MainActor in
                                OrientationState.shared.softLandscapeActive = false
                                OrientationState.shared.lastGeometryError = ""
                            }
                            return
                        }
                        setOrientation(newMask, preferred: preferred, allowSoftFallback: allowSoftFallback, retryOnFailure: false)
                    }
                    retryWorkItem = retry
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.25, execute: retry)
                } else if wantsLandscape && allowSoftFallback && !windowScene.interfaceOrientation.isLandscape {
                    Task { @MainActor in
                        OrientationState.shared.softLandscapeActive = true
                    }
                }
            }
        }

        if Thread.isMainThread {
            requestBlock()
        } else {
            DispatchQueue.main.async(execute: requestBlock)
        }

        if wantsLandscape {
            if retryOnFailure {
                let retry = DispatchWorkItem {
                    if windowScene.interfaceOrientation.isLandscape {
                        Task { @MainActor in
                            OrientationState.shared.softLandscapeActive = false
                            OrientationState.shared.lastGeometryError = ""
                        }
                    } else {
                        refreshAllOrientationMasks(in: windowScene)
                        windowScene.requestGeometryUpdate(.iOS(interfaceOrientations: target)) { error in
                            let msg = error.localizedDescription
                            Task { @MainActor in
                                OrientationState.shared.lastGeometryError = msg
                            }
                        }
                    }
                }
                retryWorkItem = retry
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25, execute: retry)
            }

            let work = DispatchWorkItem {
                if windowScene.interfaceOrientation.isLandscape {
                    Task { @MainActor in
                        OrientationState.shared.softLandscapeActive = false
                        OrientationState.shared.lastGeometryError = ""
                    }
                } else if allowSoftFallback {
                    Task { @MainActor in
                        OrientationState.shared.softLandscapeActive = true
                    }
                }
            }
            fallbackCheckWorkItem = work
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.65, execute: work)
        }
    }

    static func lockPortraitIfPhone() {
        cancelPendingChecks()
        Task { @MainActor in
            OrientationState.shared.softLandscapeActive = false
            OrientationState.shared.lastGeometryError = ""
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
        cancelPendingChecks()
        Task { @MainActor in
            OrientationState.shared.softLandscapeActive = false
            OrientationState.shared.lastGeometryError = ""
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

// MARK: - Single-Window UIKit Root Container (100% Status Bar, Home Indicator & Rotation Authority)

final class MainRootContainerViewController: UIViewController {
    static weak var shared: MainRootContainerViewController?

    private let mainHostVC: UIHostingController<AnyView>
    private var playerHostVC: UIHostingController<AnyView>? = nil
    private var hiddenVolumeView: MPVolumeView? = nil

    var activeVolumeSlider: UISlider? {
        hiddenVolumeView?.subviews.first(where: { $0 is UISlider }) as? UISlider
    }

    init(rootView: AnyView) {
        self.mainHostVC = UIHostingController(rootView: rootView)
        super.init(nibName: nil, bundle: nil)
        MainRootContainerViewController.shared = self
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override var childForStatusBarHidden: UIViewController? { nil }
    override var childForStatusBarStyle: UIViewController? { nil }
    override var childForHomeIndicatorAutoHidden: UIViewController? { nil }

    override var prefersStatusBarHidden: Bool {
        OrientationManager.isPlayerActive
    }

    override var preferredStatusBarStyle: UIStatusBarStyle {
        .lightContent
    }

    override var preferredStatusBarUpdateAnimation: UIStatusBarAnimation {
        .fade
    }

    override var prefersHomeIndicatorAutoHidden: Bool {
        OrientationManager.isPlayerActive
    }

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        OrientationManager.mask
    }

    override var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation {
        OrientationManager.preferredPresentationOrientation
    }

    override var shouldAutorotate: Bool {
        true
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        addChild(mainHostVC)
        mainHostVC.view.backgroundColor = .black
        mainHostVC.view.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(mainHostVC.view)
        NSLayoutConstraint.activate([
            mainHostVC.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            mainHostVC.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            mainHostVC.view.topAnchor.constraint(equalTo: view.topAnchor),
            mainHostVC.view.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        mainHostVC.didMove(toParent: self)
    }

    func refreshSystemChrome() {
        setNeedsStatusBarAppearanceUpdate()
        setNeedsUpdateOfHomeIndicatorAutoHidden()
        setNeedsUpdateOfSupportedInterfaceOrientations()
    }

    func presentPlayer(_ playerView: AnyView, initialLandscape: Bool) {
        guard playerHostVC == nil else { return }

        OrientationState.shared.softLandscapeActive = false
        OrientationState.shared.lastGeometryError = ""
        OrientationManager.isPlayerActive = true

        // Mount an offscreen MPVolumeView directly in the active key window hierarchy
        // so iOS suppresses the native portrait side Volume HUD while hardware buttons adjust volume.
        if hiddenVolumeView == nil {
            let vol = MPVolumeView(frame: CGRect(x: -1000, y: -1000, width: 120, height: 40))
            vol.alpha = 0.01
            vol.isHidden = false
            vol.showsRouteButton = false
            vol.isUserInteractionEnabled = false
            view.addSubview(vol)
            hiddenVolumeView = vol
        }

        let host = UIHostingController(rootView: playerView)
        host.view.backgroundColor = .black
        host.view.translatesAutoresizingMaskIntoConstraints = false
        addChild(host)
        view.addSubview(host.view)
        NSLayoutConstraint.activate([
            host.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            host.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            host.view.topAnchor.constraint(equalTo: view.topAnchor),
            host.view.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        host.didMove(toParent: self)
        playerHostVC = host

        if initialLandscape {
            OrientationManager.prepareForLandscapePresentation()
        }
        refreshSystemChrome()
        if initialLandscape {
            OrientationManager.enterLandscape(allowSoftFallback: true)
        }
    }

    func dismissPlayer(completion: (() -> Void)? = nil) {
        OrientationState.shared.softLandscapeActive = false
        OrientationState.shared.lastGeometryError = ""

        if let host = playerHostVC {
            host.willMove(toParent: nil)
            host.view.removeFromSuperview()
            host.removeFromParent()
            playerHostVC = nil
        }

        if let vol = hiddenVolumeView {
            vol.removeFromSuperview()
            hiddenVolumeView = nil
        }

        OrientationManager.isPlayerActive = false
        refreshSystemChrome()
        OrientationManager.lockPortraitIfPhone()
        completion?()
    }
}

// MARK: - Player Presenter Facade

@MainActor
final class PlayerPresentationManager {
    static let shared = PlayerPresentationManager()
    private init() {}

    func present<Content: View>(
        initialLandscape: Bool = true,
        store: AppStore,
        @ViewBuilder content: (@escaping () -> Void) -> Content
    ) {
        guard let root = MainRootContainerViewController.shared else { return }
        let closeAction: () -> Void = {
            PlayerPresentationManager.shared.dismiss()
        }
        let wrapped = content(closeAction)
            .environmentObject(store)
            .preferredColorScheme(.dark)
            .tint(AppTheme.accent)
            .statusBarHidden(true)
            .persistentSystemOverlays(.hidden)

        root.presentPlayer(AnyView(wrapped), initialLandscape: initialLandscape)
    }

    func dismiss(completion: (() -> Void)? = nil) {
        if let root = MainRootContainerViewController.shared {
            root.dismissPlayer(completion: completion)
        } else {
            OrientationManager.isPlayerActive = false
            OrientationManager.lockPortraitIfPhone()
            completion?()
        }
    }
}

// MARK: - Audio Session Helper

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

// MARK: - Native UIKit Entry Point (@main AppDelegate + SceneDelegate)

@main
final class IosAppDelegate: UIResponder, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        try? AVAudioSession.sharedInstance().setCategory(.ambient, mode: .default, options: [])
        registerQuickActions(application)
        return true
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        let cfg = UISceneConfiguration(name: "Default Configuration", sessionRole: connectingSceneSession.role)
        cfg.delegateClass = IosSceneDelegate.self
        return cfg
    }

    func application(
        _ application: UIApplication,
        supportedInterfaceOrientationsFor window: UIWindow?
    ) -> UIInterfaceOrientationMask {
        OrientationManager.mask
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

final class IosSceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(
        _ scene: UIScene,
        willConnectTo session: UISceneSession,
        options connectionOptions: UIScene.ConnectionOptions
    ) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let win = UIWindow(windowScene: windowScene)
        win.windowLevel = .normal
        win.overrideUserInterfaceStyle = .dark
        win.backgroundColor = .black
        win.rootViewController = MainRootContainerViewController(rootView: AnyView(RootTabHostView()))
        self.window = win
        win.makeKeyAndVisible()

        if let shortcut = connectionOptions.shortcutItem {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                NotificationCenter.default.post(name: .yunzhongQuickAction, object: shortcut.type)
            }
        }
        if let url = connectionOptions.urlContexts.first?.url {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                NotificationCenter.default.post(name: .yunzhongDeepLink, object: url)
            }
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        if let url = URLContexts.first?.url {
            NotificationCenter.default.post(name: .yunzhongDeepLink, object: url)
        }
    }

    func windowScene(
        _ windowScene: UIWindowScene,
        performActionFor shortcutItem: UIApplicationShortcutItem,
        completionHandler: @escaping (Bool) -> Void
    ) {
        NotificationCenter.default.post(name: .yunzhongQuickAction, object: shortcutItem.type)
        completionHandler(true)
    }
}
