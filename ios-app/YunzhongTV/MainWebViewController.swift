import Network
import SafariServices
import UIKit
import WebKit

final class MainWebViewController: UIViewController {
    private var webView: WKWebView!
    private let bridge = WebBridge()
    private let refreshControl = UIRefreshControl()
    private let statusBarBlur = UIVisualEffectView(effect: UIBlurEffect(style: .systemUltraThinMaterialDark))
    private let progressTrack = UIView()
    private let progressFill = UIView()
    private let progressGradient = CAGradientLayer()
    private var progressWidthConstraint: NSLayoutConstraint!
    private var progressObserver: NSKeyValueObservation?

    private var splashView: SplashOverlayView?
    private let errorOverlay = ErrorOverlayView()
    private var activeToastView: UIView?

    private let pathMonitor = NWPathMonitor()
    private let pathMonitorQueue = DispatchQueue(label: "com.weyhall.yunzhongtv.network")

    private var isDarkTheme = true
    private var isWebModalOpen = false
    private var isVideoPlaying = false
    private let selectionFeedback = UISelectionFeedbackGenerator()
    private let lightImpact = UIImpactFeedbackGenerator(style: .light)
    private let mediumImpact = UIImpactFeedbackGenerator(style: .medium)

    override var preferredStatusBarStyle: UIStatusBarStyle {
        isDarkTheme ? .lightContent : .darkContent
    }

    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge {
        isVideoPlaying ? .bottom : []
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        AppConfig.registerDefaults()
        setupWebView()
        setupStatusBarAndProgress()
        setupErrorOverlay()
        setupSplashOverlay()
        setupGestures()
        setupNetworkMonitor()
        loadServerPage()

        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleDefaultsChanged),
            name: UserDefaults.didChangeNotification,
            object: nil
        )
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        UIApplication.shared.isIdleTimerDisabled = false
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
        pathMonitor.cancel()
        progressObserver?.invalidate()
        if let webView = webView {
            bridge.uninstall(from: webView.configuration.userContentController)
        }
        if Thread.isMainThread {
            UIApplication.shared.isIdleTimerDisabled = false
        } else {
            DispatchQueue.main.async {
                UIApplication.shared.isIdleTimerDisabled = false
            }
        }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        progressGradient.frame = progressFill.bounds
    }

    private func setupWebView() {
        let ucc = WKUserContentController()
        bridge.delegate = self
        bridge.install(on: ucc)

        let config = WKWebViewConfiguration()
        config.userContentController = ucc
        config.websiteDataStore = .default()
        config.defaultWebpagePreferences.allowsContentJavaScript = true
        config.defaultWebpagePreferences.preferredContentMode = .mobile
        config.allowsInlineMediaPlayback = true
        config.allowsAirPlayForMediaPlayback = true
        config.allowsPictureInPictureMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []

        webView = WKWebView(frame: .zero, configuration: config)
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsLinkPreview = false
        webView.isInspectable = true
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.keyboardDismissMode = .interactive
        webView.scrollView.showsHorizontalScrollIndicator = false
        webView.isOpaque = false
        webView.customUserAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1 YunzhongTV-iOS/2.0"

        refreshControl.tintColor = AppPalette.accentStart
        refreshControl.addTarget(self, action: #selector(handlePullToRefresh), for: .valueChanged)
        webView.scrollView.refreshControl = refreshControl

        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.topAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])

        progressObserver = webView.observe(\.estimatedProgress, options: [.new]) { [weak self] web, _ in
            DispatchQueue.main.async {
                self?.updateLoadingProgress(web.estimatedProgress)
            }
        }
    }

    private func setupStatusBarAndProgress() {
        statusBarBlur.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(statusBarBlur)

        progressTrack.translatesAutoresizingMaskIntoConstraints = false
        progressTrack.backgroundColor = .clear
        progressTrack.alpha = 0

        progressFill.translatesAutoresizingMaskIntoConstraints = false
        progressFill.layer.cornerRadius = 1
        progressFill.clipsToBounds = true
        progressGradient.colors = [AppPalette.accentStart.cgColor, AppPalette.accentEnd.cgColor]
        progressGradient.startPoint = CGPoint(x: 0, y: 0.5)
        progressGradient.endPoint = CGPoint(x: 1, y: 0.5)
        progressFill.layer.insertSublayer(progressGradient, at: 0)

        progressTrack.addSubview(progressFill)
        view.addSubview(progressTrack)

        progressWidthConstraint = progressFill.widthAnchor.constraint(equalTo: progressTrack.widthAnchor, multiplier: 0.001)

        NSLayoutConstraint.activate([
            statusBarBlur.topAnchor.constraint(equalTo: view.topAnchor),
            statusBarBlur.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            statusBarBlur.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            statusBarBlur.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),

            progressTrack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            progressTrack.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            progressTrack.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            progressTrack.heightAnchor.constraint(equalToConstant: 2),

            progressFill.topAnchor.constraint(equalTo: progressTrack.topAnchor),
            progressFill.leadingAnchor.constraint(equalTo: progressTrack.leadingAnchor),
            progressFill.bottomAnchor.constraint(equalTo: progressTrack.bottomAnchor),
            progressWidthConstraint
        ])

        applyTheme(isDark: true)
    }

    private func setupErrorOverlay() {
        errorOverlay.translatesAutoresizingMaskIntoConstraints = false
        errorOverlay.onRetry = { [weak self] in
            self?.loadServerPage()
        }
        errorOverlay.onOpenSettings = { [weak self] in
            self?.presentSettingsSheet()
        }
        view.addSubview(errorOverlay)
        NSLayoutConstraint.activate([
            errorOverlay.topAnchor.constraint(equalTo: view.topAnchor),
            errorOverlay.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            errorOverlay.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            errorOverlay.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
    }

    private func setupSplashOverlay() {
        let splash = SplashOverlayView(frame: view.bounds)
        splash.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(splash)
        splashView = splash

        DispatchQueue.main.asyncAfter(deadline: .now() + 3.5) { [weak self] in
            self?.dismissSplashIfNeeded()
        }
    }

    private func dismissSplashIfNeeded() {
        guard let splash = splashView else { return }
        splashView = nil
        splash.dismissAnimated()
    }

    private func setupGestures() {
        let tripleTap = UITapGestureRecognizer(target: self, action: #selector(presentSettingsSheet))
        tripleTap.numberOfTouchesRequired = 3
        tripleTap.numberOfTapsRequired = 2
        view.addGestureRecognizer(tripleTap)
    }

    private func setupNetworkMonitor() {
        pathMonitor.pathUpdateHandler = { [weak self] path in
            guard path.status == .satisfied else { return }
            DispatchQueue.main.async {
                guard let self = self, !self.errorOverlay.isHidden else { return }
                self.loadServerPage()
                self.showGlassToast("网络已恢复，正在重新连接")
            }
        }
        pathMonitor.start(queue: pathMonitorQueue)
    }

    private func applyTheme(isDark: Bool) {
        isDarkTheme = isDark
        let bg = isDark ? AppPalette.darkBg : AppPalette.lightBg
        view.backgroundColor = bg
        webView.backgroundColor = bg
        webView.scrollView.backgroundColor = bg
        webView.underPageBackgroundColor = bg
        statusBarBlur.effect = UIBlurEffect(style: isDark ? .systemUltraThinMaterialDark : .systemUltraThinMaterialLight)
        setNeedsStatusBarAppearanceUpdate()
    }

    private func updatePlaybackHardwareState() {
        UIApplication.shared.isIdleTimerDisabled = isVideoPlaying && AppConfig.keepScreenAwake
        setNeedsUpdateOfScreenEdgesDeferringSystemGestures()
    }

    private func showGlassToast(_ message: String) {
        activeToastView?.removeFromSuperview()
        activeToastView = nil

        let glass = UIGlassEffect(style: .regular)
        glass.tintColor = (isDarkTheme ? AppPalette.darkCard : AppPalette.lightCard)
            .withAlphaComponent(isDarkTheme ? 0.65 : 0.78)

        let toast = UIVisualEffectView(effect: glass)
        toast.translatesAutoresizingMaskIntoConstraints = false
        toast.layer.cornerRadius = 18
        toast.layer.cornerCurve = .continuous
        toast.clipsToBounds = true
        toast.alpha = 0
        toast.transform = CGAffineTransform(translationX: 0, y: -8)

        let label = UILabel()
        label.translatesAutoresizingMaskIntoConstraints = false
        label.text = message
        label.font = .systemFont(ofSize: 13, weight: .semibold)
        label.textColor = isDarkTheme
            ? UIColor(red: 244.0 / 255.0, green: 247.0 / 255.0, blue: 248.0 / 255.0, alpha: 1.0)
            : UIColor(red: 15.0 / 255.0, green: 23.0 / 255.0, blue: 42.0 / 255.0, alpha: 1.0)
        toast.contentView.addSubview(label)

        view.addSubview(toast)
        activeToastView = toast

        NSLayoutConstraint.activate([
            toast.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 12),
            toast.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            toast.leadingAnchor.constraint(greaterThanOrEqualTo: view.leadingAnchor, constant: 24),
            toast.trailingAnchor.constraint(lessThanOrEqualTo: view.trailingAnchor, constant: -24),

            label.topAnchor.constraint(equalTo: toast.contentView.topAnchor, constant: 8),
            label.bottomAnchor.constraint(equalTo: toast.contentView.bottomAnchor, constant: -8),
            label.leadingAnchor.constraint(equalTo: toast.contentView.leadingAnchor, constant: 16),
            label.trailingAnchor.constraint(equalTo: toast.contentView.trailingAnchor, constant: -16)
        ])

        UIView.animate(withDuration: 0.24, delay: 0, options: [.curveEaseOut]) {
            toast.alpha = 1
            toast.transform = .identity
        }

        DispatchQueue.main.asyncAfter(deadline: .now() + 2.2) { [weak self, weak toast] in
            guard let toast = toast else { return }
            UIView.animate(withDuration: 0.22, animations: {
                toast.alpha = 0
                toast.transform = CGAffineTransform(translationX: 0, y: -6)
            }) { _ in
                toast.removeFromSuperview()
                if self?.activeToastView === toast {
                    self?.activeToastView = nil
                }
            }
        }
    }

    private func updateLoadingProgress(_ progress: Double) {
        let clamped = max(0.05, min(1.0, progress))
        progressWidthConstraint.isActive = false
        progressWidthConstraint = progressFill.widthAnchor.constraint(equalTo: progressTrack.widthAnchor, multiplier: CGFloat(clamped))
        progressWidthConstraint.isActive = true

        if progress < 0.999 {
            if progressTrack.alpha < 1 {
                UIView.animate(withDuration: 0.15) { self.progressTrack.alpha = 1 }
            }
            UIView.animate(withDuration: 0.2) { self.progressTrack.layoutIfNeeded() }
        } else {
            UIView.animate(withDuration: 0.22, animations: {
                self.progressTrack.layoutIfNeeded()
            }) { _ in
                UIView.animate(withDuration: 0.25) {
                    self.progressTrack.alpha = 0
                }
            }
        }
    }

    private func loadServerPage() {
        errorOverlay.isHidden = true
        let req = URLRequest(url: AppConfig.serverURL, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 20)
        webView.load(req)
    }

    @objc private func handlePullToRefresh() {
        if AppConfig.hapticsEnabled {
            lightImpact.impactOccurred()
        }
        if webView.url != nil {
            webView.reload()
        } else {
            loadServerPage()
        }
    }

    @objc private func handleDefaultsChanged() {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.updatePlaybackHardwareState()
            let targetHost = AppConfig.serverURL.host
            if self.webView.url?.host != targetHost && !self.errorOverlay.isHidden {
                self.loadServerPage()
            }
        }
    }

    @objc private func presentSettingsSheet() {
        let sheetVC = SettingsSheetViewController()
        sheetVC.onReloadRequested = { [weak self] in
            self?.loadServerPage()
        }
        sheetVC.onServerChanged = { [weak self] in
            self?.loadServerPage()
            self?.showGlassToast("已更新服务器地址")
        }
        sheetVC.onKeepAwakeChanged = { [weak self] _ in
            self?.updatePlaybackHardwareState()
        }
        let nav = UINavigationController(rootViewController: sheetVC)
        if let sheet = nav.sheetPresentationController {
            sheet.detents = [.medium(), .large()]
            sheet.prefersGrabberVisible = true
        } else {
            nav.modalPresentationStyle = .pageSheet
        }
        present(nav, animated: true)
    }
}

extension MainWebViewController: WebBridgeDelegate {
    func webBridgeDidUpdateTheme(isDark: Bool) {
        applyTheme(isDark: isDark)
    }

    func webBridgeDidChangeModalState(isOpen: Bool) {
        isWebModalOpen = isOpen
        if isOpen {
            refreshControl.endRefreshing()
            webView.scrollView.refreshControl = nil
        } else if webView.scrollView.refreshControl == nil {
            webView.scrollView.refreshControl = refreshControl
        }
    }

    func webBridgeDidTriggerHaptic(style: String) {
        guard AppConfig.hapticsEnabled else { return }
        switch style {
        case "light":
            lightImpact.impactOccurred()
        case "medium":
            mediumImpact.impactOccurred()
        default:
            selectionFeedback.selectionChanged()
        }
    }

    func webBridgeDidRequestSettings() {
        presentSettingsSheet()
    }

    func webBridgeDidSignalPageReady() {
        dismissSplashIfNeeded()
    }

    func webBridgeDidChangePlaybackState(isPlaying: Bool) {
        isVideoPlaying = isPlaying
        updatePlaybackHardwareState()
    }
}

extension MainWebViewController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        refreshControl.endRefreshing()
        errorOverlay.isHidden = true
        dismissSplashIfNeeded()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        refreshControl.endRefreshing()
        dismissSplashIfNeeded()
        showErrorIfNeeded(error)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        refreshControl.endRefreshing()
        dismissSplashIfNeeded()
        showErrorIfNeeded(error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        isVideoPlaying = false
        updatePlaybackHardwareState()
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
            safari.preferredControlTintColor = AppPalette.accentStart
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
        errorOverlay.configure(
            detail: "\(error.localizedDescription)\n当前地址：\(AppConfig.serverURL.absoluteString)",
            isDark: isDarkTheme
        )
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
                safari.preferredControlTintColor = AppPalette.accentStart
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
