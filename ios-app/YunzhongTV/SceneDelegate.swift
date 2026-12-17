import AVFoundation
import UIKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(
        _ scene: UIScene,
        willConnectTo session: UISceneSession,
        options connectionOptions: UIScene.ConnectionOptions
    ) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let win = UIWindow(windowScene: windowScene)
        win.backgroundColor = AppPalette.darkBg
        win.tintColor = AppPalette.accentStart
        win.rootViewController = MainWebViewController()
        win.makeKeyAndVisible()
        window = win
    }

    func sceneWillEnterForeground(_ scene: UIScene) {
        try? AVAudioSession.sharedInstance().setActive(true)
    }
}
