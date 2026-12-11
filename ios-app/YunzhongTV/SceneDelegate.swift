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
        win.backgroundColor = UIColor(red: 13.0 / 255.0, green: 17.0 / 255.0, blue: 26.0 / 255.0, alpha: 1.0)
        win.rootViewController = MainWebViewController()
        win.makeKeyAndVisible()
        window = win
    }
}
