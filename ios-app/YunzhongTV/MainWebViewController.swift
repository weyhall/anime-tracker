import SafariServices
import UIKit
import WebKit

private final class WeakScriptMessageHandler: NSObject, WKScriptMessageHandler {
    private weak var delegate: WKScriptMessageHandler?

    init(_ delegate: WKScriptMessageHandler) {
        self.delegate = delegate
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        delegate?.userContentController(userContentController, didReceive: message)
    }
}

final class MainWebViewController: UIViewController {
    private static let defaultServerUrl = "https://tv.1007.us.ci/"
    private static let serverUrlDefaultsKey = "server_url"
    private static let themeHandlerName = "yunzhongTheme"

    private let darkBg = UIColor(red: 13.0 / 255.0, green: 17.0 / 255.0, blue: 26.0 / 255.0, alpha: 1.0)
    private let lightBg = UIColor(red: 244.0 / 255.0, green: 246.0 / 255.0, blue: 251.0 / 255.0, alpha: 1.0)

    private var webView: WKWebView!
    private let refreshControl = UIRefreshControl()
    private let errorOverlay = UIView()
    private let errorTitleLabel = UILabel()
    private let errorDetailLabel = UILabel()
    private var isDarkTheme = true

    override var preferredStatusBarStyle: UIStatusBarStyle {
        isDarkTheme ? .lightContent : .darkContent
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        registerDefaultSettings()
        setupWebView()
        setupErrorOverlay()
        setupGestures()
        loadServerPage()

        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleDefaultsChanged),
            name: UserDefaults.didChangeNotification,
            object: nil
        )
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: Self.themeHandlerName)
    }

    private func registerDefaultSettings() {
        UserDefaults.standard.register(defaults: [
            Self.serverUrlDefaultsKey: Self.defaultServerUrl
        ])
    }

    private func currentServerURL() -> URL {
        let raw = (UserDefaults.standard.string(forKey: Self.serverUrlDefaultsKey) ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let candidate = raw.isEmpty ? Self.defaultServerUrl : raw
        let normalized = candidate.hasPrefix("http://") || candidate.hasPrefix("https://")
            ? candidate
            : "https://" + candidate
        return URL(string: normalized) ?? URL(string: Self.defaultServerUrl)!
    }

    private func setupWebView() {
        let ucc = WKUserContentController()
        ucc.add(WeakScriptMessageHandler(self), name: Self.themeHandlerName)

        let themeScriptSource = """
        (function() {
          function notifyTheme() {
            try {
              var theme = document.documentElement.getAttribute('data-theme');
              if (!theme && window.matchMedia) {
                theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
              }
              if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.yunzhongTheme) {
                window.webkit.messageHandlers.yunzhongTheme.postMessage(theme === 'light' ? 'light' : 'dark');
              }
            } catch (e) {}
          }
          notifyTheme();
          var observer = new MutationObserver(notifyTheme);
          observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
          window.addEventListener('DOMContentLoaded', notifyTheme);
          window.addEventListener('load', notifyTheme);
        })();
        """
        let userScript = WKUserScript(source: themeScriptSource, injectionTime: .atDocumentEnd, forMainFrameOnly: true)
        ucc.addUserScript(userScript)

        let config = WKWebViewConfiguration()
        config.userContentController = ucc
        config.websiteDataStore = .default()
        config.allowsInlineMediaPlayback = true
        config.allowsAirPlayForMediaPlayback = true
        config.allowsPictureInPictureMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []

        webView = WKWebView(frame: .zero, configuration: config)
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.contentInsetAdjustmentBehavior = .automatic
        webView.isOpaque = false
        webView.customUserAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1 YunzhongTV-iOS/1.0"

        refreshControl.tintColor = UIColor(red: 91.0 / 255.0, green: 108.0 / 255.0, blue: 249.0 / 255.0, alpha: 1.0)
        refreshControl.addTarget(self, action: #selector(handlePullToRefresh), for: .valueChanged)
        webView.scrollView.refreshControl = refreshControl

        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.topAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])

        applyTheme(isDark: true)
    }

    private func setupErrorOverlay() {
        errorOverlay.translatesAutoresizingMaskIntoConstraints = false
        errorOverlay.backgroundColor = darkBg
        errorOverlay.isHidden = true

        let stack = UIStackView()
        stack.translatesAutoresizingMaskIntoConstraints = false
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 14

        let logoView = UIImageView(image: UIImage(named: "LaunchLogo"))
        logoView.translatesAutoresizingMaskIntoConstraints = false
        logoView.contentMode = .scaleAspectFit
        NSLayoutConstraint.activate([
            logoView.widthAnchor.constraint(equalToConstant: 88),
            logoView.heightAnchor.constraint(equalToConstant: 88),
        ])

        errorTitleLabel.text = "无法连接到云中TV服务器"
        errorTitleLabel.font = .boldSystemFont(ofSize: 18)
        errorTitleLabel.textColor = .white
        errorTitleLabel.textAlignment = .center

        errorDetailLabel.font = .systemFont(ofSize: 13)
        errorDetailLabel.textColor = UIColor(white: 0.7, alpha: 1.0)
        errorDetailLabel.textAlignment = .center
        errorDetailLabel.numberOfLines = 0

        let retryBtn = UIButton(type: .system)
        retryBtn.setTitle("重试加载", for: .normal)
        retryBtn.setTitleColor(.white, for: .normal)
        retryBtn.titleLabel?.font = .boldSystemFont(ofSize: 15)
        retryBtn.backgroundColor = UIColor(red: 91.0 / 255.0, green: 108.0 / 255.0, blue: 249.0 / 255.0, alpha: 1.0)
        retryBtn.layer.cornerRadius = 10
        retryBtn.contentEdgeInsets = UIEdgeInsets(top: 10, left: 24, bottom: 10, right: 24)
        retryBtn.addTarget(self, action: #selector(handleRetryTapped), for: .touchUpInside)

        let configBtn = UIButton(type: .system)
        configBtn.setTitle("修改服务器地址", for: .normal)
        configBtn.setTitleColor(UIColor(red: 147.0 / 255.0, green: 197.0 / 255.0, blue: 253.0 / 255.0, alpha: 1.0), for: .normal)
        configBtn.titleLabel?.font = .systemFont(ofSize: 14, weight: .medium)
        configBtn.addTarget(self, action: #selector(presentQuickMenu), for: .touchUpInside)

        stack.addArrangedSubview(logoView)
        stack.addArrangedSubview(errorTitleLabel)
        stack.addArrangedSubview(errorDetailLabel)
        stack.addArrangedSubview(retryBtn)
        stack.addArrangedSubview(configBtn)

        errorOverlay.addSubview(stack)
        view.addSubview(errorOverlay)
        NSLayoutConstraint.activate([
            errorOverlay.topAnchor.constraint(equalTo: view.topAnchor),
            errorOverlay.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            errorOverlay.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            errorOverlay.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            stack.centerXAnchor.constraint(equalTo: errorOverlay.centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: errorOverlay.centerYAnchor),
            stack.leadingAnchor.constraint(greaterThanOrEqualTo: errorOverlay.leadingAnchor, constant: 32),
            stack.trailingAnchor.constraint(lessThanOrEqualTo: errorOverlay.trailingAnchor, constant: -32),
        ])
    }

    private func setupGestures() {
        let tripleFingerDoubleTap = UITapGestureRecognizer(target: self, action: #selector(presentQuickMenu))
        tripleFingerDoubleTap.numberOfTouchesRequired = 3
        tripleFingerDoubleTap.numberOfTapsRequired = 2
        view.addGestureRecognizer(tripleFingerDoubleTap)
    }

    private func applyTheme(isDark: Bool) {
        isDarkTheme = isDark
        let bg = isDark ? darkBg : lightBg
        view.backgroundColor = bg
        webView.backgroundColor = bg
        webView.scrollView.backgroundColor = bg
        setNeedsStatusBarAppearanceUpdate()
    }

    private func loadServerPage() {
        errorOverlay.isHidden = true
        let req = URLRequest(url: currentServerURL(), cachePolicy: .useProtocolCachePolicy, timeoutInterval: 20)
        webView.load(req)
    }

    @objc private func handlePullToRefresh() {
        if webView.url != nil {
            webView.reload()
        } else {
            loadServerPage()
        }
    }

    @objc private func handleRetryTapped() {
        loadServerPage()
    }

    @objc private func handleDefaultsChanged() {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            let targetHost = self.currentServerURL().host
            if self.webView.url?.host != targetHost && self.errorOverlay.isHidden == false {
                self.loadServerPage()
            }
        }
    }

    @objc private func presentQuickMenu() {
        let sheet = UIAlertController(
            title: "云中TV 设置",
            message: "当前服务器：" + currentServerURL().absoluteString,
            preferredStyle: .actionSheet
        )
        sheet.addAction(UIAlertAction(title: "修改服务器地址", style: .default) { [weak self] _ in
            self?.promptServerUrl()
        })
        sheet.addAction(UIAlertAction(title: "重新加载首页", style: .default) { [weak self] _ in
            self?.loadServerPage()
        })
        sheet.addAction(UIAlertAction(title: "清除网页缓存（保留登录）", style: .destructive) { [weak self] _ in
            let types: Set<String> = [WKWebsiteDataTypeDiskCache, WKWebsiteDataTypeMemoryCache, WKWebsiteDataTypeOfflineWebApplicationCache]
            WKWebsiteDataStore.default().removeData(ofTypes: types, modifiedSince: .distantPast) {
                self?.loadServerPage()
            }
        })
        sheet.addAction(UIAlertAction(title: "取消", style: .cancel))

        if let pop = sheet.popoverPresentationController {
            pop.sourceView = view
            pop.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            pop.permittedArrowDirections = []
        }
        present(sheet, animated: true)
    }

    private func promptServerUrl() {
        let alert = UIAlertController(title: "配置服务器地址", message: "输入云中TV 服务地址（留空恢复默认）", preferredStyle: .alert)
        alert.addTextField { [weak self] tf in
            tf.text = self?.currentServerURL().absoluteString
            tf.placeholder = Self.defaultServerUrl
            tf.keyboardType = .URL
            tf.autocapitalizationType = .none
            tf.autocorrectionType = .no
        }
        alert.addAction(UIAlertAction(title: "恢复默认", style: .default) { [weak self] _ in
            UserDefaults.standard.set(Self.defaultServerUrl, forKey: Self.serverUrlDefaultsKey)
            self?.loadServerPage()
        })
        alert.addAction(UIAlertAction(title: "保存并连接", style: .default) { [weak self] _ in
            let text = alert.textFields?.first?.text?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            UserDefaults.standard.set(text.isEmpty ? Self.defaultServerUrl : text, forKey: Self.serverUrlDefaultsKey)
            self?.loadServerPage()
        })
        alert.addAction(UIAlertAction(title: "取消", style: .cancel))
        present(alert, animated: true)
    }
}

extension MainWebViewController: WKScriptMessageHandler {
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == Self.themeHandlerName, let theme = message.body as? String else { return }
        applyTheme(isDark: theme != "light")
    }
}

extension MainWebViewController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        refreshControl.endRefreshing()
        errorOverlay.isHidden = true
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        refreshControl.endRefreshing()
        showErrorIfNeeded(error)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        refreshControl.endRefreshing()
        showErrorIfNeeded(error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.allow)
            return
        }
        let scheme = (url.scheme ?? "").lowercased()
        if scheme != "http" && scheme != "https" && scheme != "about" && scheme != "blob" && scheme != "data" {
            if UIApplication.shared.canOpenURL(url) {
                UIApplication.shared.open(url)
            }
            decisionHandler(.cancel)
            return
        }
        if navigationAction.targetFrame == nil && (scheme == "http" || scheme == "https") {
            let safari = SFSafariViewController(url: url)
            present(safari, animated: true)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    private func showErrorIfNeeded(_ error: Error) {
        let nsErr = error as NSError
        if nsErr.domain == NSURLErrorDomain && nsErr.code == NSURLErrorCancelled {
            return
        }
        errorDetailLabel.text = "\(error.localizedDescription)\n(\(currentServerURL().absoluteString))"
        errorOverlay.isHidden = false
    }
}

extension MainWebViewController: WKUIDelegate {
    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = navigationAction.request.url {
            let scheme = (url.scheme ?? "").lowercased()
            if scheme == "http" || scheme == "https" {
                let safari = SFSafariViewController(url: url)
                present(safari, animated: true)
            }
        }
        return nil
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping () -> Void
    ) {
        let alert = UIAlertController(title: "云中TV", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "确定", style: .default) { _ in completionHandler() })
        present(alert, animated: true)
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (Bool) -> Void
    ) {
        let alert = UIAlertController(title: "云中TV", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "确定", style: .default) { _ in completionHandler(true) })
        present(alert, animated: true)
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptTextInputPanelWithPrompt prompt: String,
        defaultText: String?,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (String?) -> Void
    ) {
        let alert = UIAlertController(title: "云中TV", message: prompt, preferredStyle: .alert)
        alert.addTextField { tf in tf.text = defaultText }
        alert.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "确定", style: .default) { _ in
            completionHandler(alert.textFields?.first?.text)
        })
        present(alert, animated: true)
    }
}
