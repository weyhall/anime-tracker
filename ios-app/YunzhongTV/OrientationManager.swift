import AVFoundation
import SwiftUI
import UIKit

enum OrientationManager {
    static var mask: UIInterfaceOrientationMask = UIDevice.current.userInterfaceIdiom == .pad ? .all : .portrait
    static var preferredPresentationOrientation: UIInterfaceOrientation = .portrait

    private static func activeWindowScene() -> UIWindowScene? {
        UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .first(where: { $0.activationState == .foregroundActive })
            ?? UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
    }

    private static func notifyAllViewControllers(from root: UIViewController?) {
        guard let vc = root else { return }
        vc.setNeedsUpdateOfSupportedInterfaceOrientations()
        if let tab = vc as? UITabBarController, let vcs = tab.viewControllers {
            for child in vcs { notifyAllViewControllers(from: child) }
        } else if let nav = vc as? UINavigationController {
            for child in nav.viewControllers { notifyAllViewControllers(from: child) }
        } else {
            for child in vc.children { notifyAllViewControllers(from: child) }
        }
        if let presented = vc.presentedViewController {
            notifyAllViewControllers(from: presented)
        }
    }

    static func prepareForLandscapePresentation() {
        if UIDevice.current.userInterfaceIdiom == .phone {
            mask = [.landscapeLeft, .landscapeRight]
            preferredPresentationOrientation = .landscapeRight
        } else {
            mask = .all
            preferredPresentationOrientation = .landscapeRight
        }
        if let windowScene = activeWindowScene() {
            for win in windowScene.windows {
                notifyAllViewControllers(from: win.rootViewController)
            }
        }
    }

    static func setOrientation(
        _ newMask: UIInterfaceOrientationMask,
        preferred: UIInterfaceOrientationMask? = nil,
        retryOnFailure: Bool = true
    ) {
        mask = newMask
        let target = preferred ?? newMask
        if target.contains(.landscapeRight) && !target.contains(.portrait) {
            preferredPresentationOrientation = .landscapeRight
        } else if target.contains(.landscapeLeft) && !target.contains(.portrait) {
            preferredPresentationOrientation = .landscapeLeft
        } else {
            preferredPresentationOrientation = .portrait
        }

        guard let windowScene = activeWindowScene() else { return }
        for win in windowScene.windows {
            notifyAllViewControllers(from: win.rootViewController)
        }
        windowScene.requestGeometryUpdate(.iOS(interfaceOrientations: target)) { error in
            if retryOnFailure {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
                    setOrientation(newMask, preferred: preferred, retryOnFailure: false)
                }
            }
        }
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
            setOrientation([.landscapeLeft, .landscapeRight], preferred: .landscapeRight)
        }
    }

    static func switchToPortrait() {
        if UIDevice.current.userInterfaceIdiom == .phone {
            setOrientation(.portrait, preferred: .portrait)
        } else {
            setOrientation(.portrait, preferred: .portrait)
        }
    }

    static func allowLandscape() {
        setOrientation([.landscapeLeft, .landscapeRight, .portrait])
    }

    static func forceLandscape() {
        enterLandscape()
    }
}

final class OrientationHostingController<Content: View>: UIHostingController<Content> {
    var allowedMask: UIInterfaceOrientationMask = OrientationManager.mask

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

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        let isLandscapeMask = !OrientationManager.mask.contains(.portrait)
        if isLandscapeMask,
           let orient = view.window?.windowScene?.interfaceOrientation,
           orient.isPortrait {
            OrientationManager.enterLandscape()
        }
    }
}

private struct OrientationPresenterBridge<Item: Identifiable>: UIViewControllerRepresentable {
    @Binding var item: Item?
    let initialLandscape: Bool
    let contentBuilder: (Item, @escaping () -> Void) -> AnyView

    func makeCoordinator() -> Coordinator {
        Coordinator(parent: self)
    }

    func makeUIViewController(context: Context) -> UIViewController {
        let vc = UIViewController()
        vc.view.backgroundColor = .clear
        vc.view.isUserInteractionEnabled = false
        return vc
    }

    func updateUIViewController(_ uiViewController: UIViewController, context: Context) {
        context.coordinator.parent = self
        if let activeItem = item {
            if let existing = context.coordinator.presentedHostVC,
               context.coordinator.presentedItemID == AnyHashable(activeItem.id) {
                existing.rootView = contentBuilder(activeItem) {
                    DispatchQueue.main.async {
                        self.item = nil
                    }
                }
                return
            }
            guard context.coordinator.presentedHostVC == nil else { return }
            let capturedID = AnyHashable(activeItem.id)
            context.coordinator.presentedItemID = capturedID

            if initialLandscape {
                OrientationManager.prepareForLandscapePresentation()
            }
            let closeAction: () -> Void = {
                DispatchQueue.main.async {
                    self.item = nil
                }
            }
            let hostVC = OrientationHostingController(rootView: contentBuilder(activeItem, closeAction))
            hostVC.modalPresentationStyle = .fullScreen
            hostVC.modalPresentationCapturesStatusBarAppearance = true
            hostVC.view.backgroundColor = .black
            context.coordinator.presentedHostVC = hostVC

            DispatchQueue.main.async {
                guard self.item?.id == activeItem.id,
                      let presenter = Self.topMostPresenter(from: uiViewController) else {
                    if context.coordinator.presentedHostVC === hostVC {
                        context.coordinator.presentedHostVC = nil
                        context.coordinator.presentedItemID = nil
                    }
                    return
                }
                if presenter.presentedViewController == nil {
                    presenter.present(hostVC, animated: true) {
                        if self.initialLandscape,
                           let orient = hostVC.view.window?.windowScene?.interfaceOrientation,
                           orient.isPortrait {
                            OrientationManager.enterLandscape()
                        }
                    }
                }
            }
        } else if let hostVC = context.coordinator.presentedHostVC {
            context.coordinator.presentedHostVC = nil
            context.coordinator.presentedItemID = nil
            hostVC.dismiss(animated: true) {
                OrientationManager.lockPortraitIfPhone()
            }
        }
    }

    private static func topMostPresenter(from base: UIViewController) -> UIViewController? {
        var cur: UIViewController? = base
        while let next = cur?.presentedViewController {
            cur = next
        }
        return cur
    }

    final class Coordinator {
        var parent: OrientationPresenterBridge<Item>
        var presentedHostVC: OrientationHostingController<AnyView>? = nil
        var presentedItemID: AnyHashable? = nil

        init(parent: OrientationPresenterBridge<Item>) {
            self.parent = parent
        }
    }
}

struct OrientationFullScreenCover<Item: Identifiable, CoverContent: View>: ViewModifier {
    @EnvironmentObject private var store: AppStore
    @Binding var item: Item?
    let initialLandscape: Bool
    @ViewBuilder let coverContent: (Item, @escaping () -> Void) -> CoverContent

    func body(content: Content) -> some View {
        content
            .background(
                OrientationPresenterBridge(
                    item: $item,
                    initialLandscape: initialLandscape,
                    contentBuilder: { activeItem, closeCover in
                        AnyView(
                            coverContent(activeItem, closeCover)
                                .environmentObject(store)
                                .preferredColorScheme(.dark)
                                .tint(AppTheme.accent)
                        )
                    }
                )
                .frame(width: 0, height: 0)
                .allowsHitTesting(false)
            )
    }
}

extension View {
    func orientationFullScreenCover<Item: Identifiable, Content: View>(
        item: Binding<Item?>,
        initialLandscape: Bool = true,
        @ViewBuilder content: @escaping (Item, @escaping () -> Void) -> Content
    ) -> some View {
        modifier(OrientationFullScreenCover(item: item, initialLandscape: initialLandscape, coverContent: content))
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
