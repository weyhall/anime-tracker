import UIKit
import WebKit

final class SettingsSheetViewController: UITableViewController {
    var onReloadRequested: (() -> Void)?
    var onServerChanged: (() -> Void)?

    private var healthStatusText = "点击测试节点连通性"
    private var isTestingHealth = false
    private let hapticsSwitch = UISwitch()

    init() {
        super.init(style: .insetGrouped)
    }

    required init?(coder: NSCoder) {
        super.init(coder: coder)
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "云中TV 设置"
        navigationItem.rightBarButtonItem = UIBarButtonItem(
            title: "完成",
            style: .done,
            target: self,
            action: #selector(closeTapped)
        )
        hapticsSwitch.isOn = AppConfig.hapticsEnabled
        hapticsSwitch.onTintColor = AppPalette.accentStart
        hapticsSwitch.addTarget(self, action: #selector(hapticsToggled), for: .valueChanged)

        tableView.tableHeaderView = buildBrandHeader()
        tableView.rowHeight = UITableView.automaticDimension
        tableView.estimatedRowHeight = 52
    }

    private func buildBrandHeader() -> UIView {
        let wrap = UIView(frame: CGRect(x: 0, y: 0, width: 320, height: 122))
        let icon = UIImageView(image: UIImage(named: "LaunchLogo"))
        icon.translatesAutoresizingMaskIntoConstraints = false
        icon.contentMode = .scaleAspectFit

        let nameLbl = UILabel()
        nameLbl.translatesAutoresizingMaskIntoConstraints = false
        nameLbl.text = "云中TV iOS"
        nameLbl.font = .systemFont(ofSize: 19, weight: .bold)

        let metaLbl = UILabel()
        metaLbl.translatesAutoresizingMaskIntoConstraints = false
        metaLbl.text = "版本 \(AppConfig.appVersion) · \(AppConfig.bundleIdentifier)"
        metaLbl.font = .systemFont(ofSize: 12.5)
        metaLbl.textColor = .secondaryLabel

        wrap.addSubview(icon)
        wrap.addSubview(nameLbl)
        wrap.addSubview(metaLbl)

        NSLayoutConstraint.activate([
            icon.centerXAnchor.constraint(equalTo: wrap.centerXAnchor),
            icon.topAnchor.constraint(equalTo: wrap.topAnchor, constant: 12),
            icon.widthAnchor.constraint(equalToConstant: 52),
            icon.heightAnchor.constraint(equalToConstant: 52),

            nameLbl.topAnchor.constraint(equalTo: icon.bottomAnchor, constant: 8),
            nameLbl.centerXAnchor.constraint(equalTo: wrap.centerXAnchor),

            metaLbl.topAnchor.constraint(equalTo: nameLbl.bottomAnchor, constant: 3),
            metaLbl.centerXAnchor.constraint(equalTo: wrap.centerXAnchor)
        ])
        return wrap
    }

    @objc private func closeTapped() {
        dismiss(animated: true)
    }

    @objc private func hapticsToggled() {
        AppConfig.hapticsEnabled = hapticsSwitch.isOn
        if hapticsSwitch.isOn {
            UISelectionFeedbackGenerator().selectionChanged()
        }
    }

    override func numberOfSections(in tableView: UITableView) -> Int {
        3
    }

    override func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? {
        switch section {
        case 0: return "服务器连接"
        case 1: return "交互与缓存"
        default: return "快捷操作提示"
        }
    }

    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        switch section {
        case 0: return 2
        case 1: return 3
        default: return 1
        }
    }

    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = UITableViewCell(style: .subtitle, reuseIdentifier: nil)
        cell.accessoryType = .none
        cell.accessoryView = nil
        cell.selectionStyle = .default

        switch (indexPath.section, indexPath.row) {
        case (0, 0):
            cell.textLabel?.text = "服务器地址"
            cell.detailTextLabel?.text = AppConfig.serverURL.absoluteString
            cell.detailTextLabel?.textColor = .secondaryLabel
            cell.accessoryType = .disclosureIndicator
        case (0, 1):
            cell.textLabel?.text = isTestingHealth ? "正在测试连通性..." : "测试节点连通性"
            cell.detailTextLabel?.text = healthStatusText
            cell.detailTextLabel?.textColor = healthStatusText.contains("正常") ? .systemGreen : (healthStatusText.contains("失败") ? .systemRed : .secondaryLabel)
        case (1, 0):
            cell.textLabel?.text = "触感反馈（Taptic）"
            cell.detailTextLabel?.text = "切换频道、按钮与下拉刷新时提供微震动反馈"
            cell.detailTextLabel?.textColor = .secondaryLabel
            cell.selectionStyle = .none
            cell.accessoryView = hapticsSwitch
        case (1, 1):
            cell.textLabel?.text = "重新加载当前页面"
            cell.textLabel?.textColor = AppPalette.accentStart
        case (1, 2):
            cell.textLabel?.text = "清除网页缓存（保留登录态）"
            cell.textLabel?.textColor = .systemRed
        default:
            cell.textLabel?.text = "长按左上角「云中TV」图标或三指双击屏幕即可呼出本面板"
            cell.textLabel?.font = .systemFont(ofSize: 13)
            cell.textLabel?.textColor = .secondaryLabel
            cell.textLabel?.numberOfLines = 0
            cell.selectionStyle = .none
        }
        return cell
    }

    override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        switch (indexPath.section, indexPath.row) {
        case (0, 0):
            promptServerUrl()
        case (0, 1):
            runHealthCheck()
        case (1, 1):
            dismiss(animated: true) { [weak self] in
                self?.onReloadRequested?()
            }
        case (1, 2):
            clearWebCache()
        default:
            break
        }
    }

    private func promptServerUrl() {
        let alert = UIAlertController(
            title: "配置服务器地址",
            message: "输入云中TV 服务地址（留空则恢复默认官方地址）",
            preferredStyle: .alert
        )
        alert.addTextField { tf in
            tf.text = AppConfig.serverURL.absoluteString
            tf.placeholder = AppConfig.defaultServerUrl
            tf.keyboardType = .URL
            tf.autocapitalizationType = .none
            tf.autocorrectionType = .no
            tf.clearButtonMode = .whileEditing
        }
        alert.addAction(UIAlertAction(title: "恢复默认", style: .default) { [weak self] _ in
            AppConfig.serverURLString = AppConfig.defaultServerUrl
            self?.healthStatusText = "已切换为默认服务器"
            self?.tableView.reloadData()
            self?.dismiss(animated: true) {
                self?.onServerChanged?()
            }
        })
        alert.addAction(UIAlertAction(title: "保存并连接", style: .default) { [weak self] _ in
            let text = alert.textFields?.first?.text ?? ""
            AppConfig.serverURLString = text
            self?.healthStatusText = "已保存地址"
            self?.tableView.reloadData()
            self?.dismiss(animated: true) {
                self?.onServerChanged?()
            }
        })
        alert.addAction(UIAlertAction(title: "取消", style: .cancel))
        present(alert, animated: true)
    }

    private func runHealthCheck() {
        guard !isTestingHealth else { return }
        isTestingHealth = true
        healthStatusText = "请求 /api/health ..."
        tableView.reloadRows(at: [IndexPath(row: 1, section: 0)], with: .none)

        let healthURL = AppConfig.serverURL.appendingPathComponent("api/health")
        let t0 = Date()
        var req = URLRequest(url: healthURL, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        req.httpMethod = "GET"

        URLSession.shared.dataTask(with: req) { [weak self] data, response, error in
            let ms = Int(Date().timeIntervalSince(t0) * 1000)
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.isTestingHealth = false
                if let error = error {
                    self.healthStatusText = "连接失败：\(error.localizedDescription)"
                } else if let http = response as? HTTPURLResponse, http.statusCode == 200,
                          let data = data,
                          let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                    let storage = (json["storage"] as? String ?? "kv").uppercased()
                    let r2 = (json["posterR2Bound"] as? Bool ?? false) ? "R2已挂载" : "R2未挂载"
                    self.healthStatusText = "连接正常 · \(ms)ms · 存储 \(storage) · \(r2)"
                    if AppConfig.hapticsEnabled {
                        UINotificationFeedbackGenerator().notificationOccurred(.success)
                    }
                } else {
                    let code = (response as? HTTPURLResponse)?.statusCode ?? -1
                    self.healthStatusText = "连接异常 (HTTP \(code))"
                }
                self.tableView.reloadRows(at: [IndexPath(row: 1, section: 0)], with: .none)
            }
        }.resume()
    }

    private func clearWebCache() {
        let types: Set<String> = [
            WKWebsiteDataTypeDiskCache,
            WKWebsiteDataTypeMemoryCache,
            WKWebsiteDataTypeOfflineWebApplicationCache
        ]
        WKWebsiteDataStore.default().removeData(ofTypes: types, modifiedSince: .distantPast) { [weak self] in
            DispatchQueue.main.async {
                self?.dismiss(animated: true) {
                    self?.onReloadRequested?()
                }
            }
        }
    }
}
