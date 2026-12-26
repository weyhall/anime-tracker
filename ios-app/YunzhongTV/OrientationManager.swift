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
    /// Records the last requestGeometryUpdate error for stream diagnostics visibility.
    @Published var lastGeometryError: String = ""
}

// MARK: - Recursive Orientation Manager

enum OrientationManager {
    static var mask: UIInterfaceOrientationMask = UIDevice.current.userInterfaceIdiom == .pad ? .all : .portrait
    static var preferredPresentationOrientation: UIInterfaceOrientation = .portrait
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

        let issueRequest: () -> Void = {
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

        DispatchQueue.main.async {
            issueRequest()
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

// MARK: - Plain UIViewController Container (Full Status Bar & Orientation Authority on iOS 16–26)

final class PlayerContainerViewController: UIViewController {
    private let hostingController: UIHostingController<AnyView>

    init(rootView: AnyView) {
        self.hostingController = UIHostingController(rootView: rootView)
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override var childForStatusBarHidden: UIViewController? { nil }
    override var childForStatusBarStyle: UIViewController? { nil }
    override var childForHomeIndicatorAutoHidden: UIViewController? { nil }

    override var prefersStatusBarHidden: Bool { true }
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override var preferredStatusBarUpdateAnimation: UIStatusBarAnimation { .fade }
    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        OrientationManager.mask
    }

    override var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation {
        OrientationManager.preferredPresentationOrientation
    }

    override var shouldAutorotate: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        addChild(hostingController)
        hostingController.view.backgroundColor = .black
        hostingController.view.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(hostingController.view)
        NSLayoutConstraint.activate([
            hostingController.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            hostingController.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            hostingController.view.topAnchor.constraint(equalTo: view.topAnchor),
            hostingController.view.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        hostingController.didMove(toParent: self)
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        setNeedsStatusBarAppearanceUpdate()
        setNeedsUpdateOfHomeIndicatorAutoHidden()
        setNeedsUpdateOfSupportedInterfaceOrientations()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        setNeedsStatusBarAppearanceUpdate()
        setNeedsUpdateOfHomeIndicatorAutoHidden()
        setNeedsUpdateOfSupportedInterfaceOrientations()
    }
}

// MARK: - Dedicated UIWindow Player Presenter (Isolated from SwiftUI Root Hosting Controller)

@MainActor
final class PlayerPresentationManager {
    static let shared = PlayerPresentationManager()
    private var playerWindow: UIWindow?
    private weak var previousKeyWindow: UIWindow?

    private init() {}

    func present<Content: View>(
        initialLandscape: Bool = true,
        store: AppStore,
        @ViewBuilder content: (@escaping () -> Void) -> Content
    ) {
        if playerWindow != nil {
            return
        }

        guard let scene = OrientationManager.activeWindowScene() else {
            return
        }

        previousKeyWindow = OrientationManager.activeKeyWindow(in: scene)
        OrientationState.shared.softLandscapeActive = false
        OrientationState.shared.lastGeometryError = ""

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
            .statusBarHidden(true)
            .persistentSystemOverlays(.hidden)

        let containerVC = PlayerContainerViewController(rootView: AnyView(rootView))
        containerVC.modalPresentationStyle = .fullScreen
        containerVC.modalPresentationCapturesStatusBarAppearance = true

        let win = UIWindow(windowScene: scene)
        win.windowLevel = .normal + 1
        win.backgroundColor = .black
        win.rootViewController = containerVC
        playerWindow = win
        win.makeKeyAndVisible()

        containerVC.setNeedsStatusBarAppearanceUpdate()
        containerVC.setNeedsUpdateOfHomeIndicatorAutoHidden()
        containerVC.setNeedsUpdateOfSupportedInterfaceOrientations()

        if initialLandscape {
            OrientationManager.enterLandscape(allowSoftFallback: true)
        }
    }

    func dismiss(completion: (() -> Void)? = nil) {
        OrientationState.shared.softLandscapeActive = false
        OrientationState.shared.lastGeometryError = ""

        if let win = playerWindow {
            win.isHidden = true
            win.rootViewController = nil
            playerWindow = nil
        }

        if let prev = previousKeyWindow {
            prev.makeKeyAndVisible()
            prev.rootViewController?.setNeedsStatusBarAppearanceUpdate()
            previousKeyWindow = nil
        }

        OrientationManager.lockPortraitIfPhone()
        completion?()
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
