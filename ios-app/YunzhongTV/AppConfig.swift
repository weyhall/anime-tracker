import UIKit

enum AppConfig {
    static let defaultServerUrl = "https://tv.1007.us.ci/"
    static let serverUrlDefaultsKey = "server_url"
    static let hapticsDefaultsKey = "haptics_enabled"
    static let keepScreenAwakeDefaultsKey = "keep_screen_awake"

    static var appVersion: String {
        let info = Bundle.main.infoDictionary
        let ver = info?["CFBundleShortVersionString"] as? String ?? "2.0.0"
        let build = info?["CFBundleVersion"] as? String ?? "4"
        return "\(ver) (\(build))"
    }

    static var iosRuntimeSummary: String {
        "iOS \(UIDevice.current.systemVersion) · \(UIDevice.current.model)"
    }

    static var bundleIdentifier: String {
        Bundle.main.bundleIdentifier ?? "com.weyhall.yunzhongtv"
    }

    static func registerDefaults() {
        UserDefaults.standard.register(defaults: [
            serverUrlDefaultsKey: defaultServerUrl,
            hapticsDefaultsKey: true,
            keepScreenAwakeDefaultsKey: true
        ])
    }

    static var serverURLString: String {
        get {
            let raw = (UserDefaults.standard.string(forKey: serverUrlDefaultsKey) ?? "")
                .trimmingCharacters(in: .whitespacesAndNewlines)
            return raw.isEmpty ? defaultServerUrl : raw
        }
        set {
            let clean = newValue.trimmingCharacters(in: .whitespacesAndNewlines)
            UserDefaults.standard.set(clean.isEmpty ? defaultServerUrl : clean, forKey: serverUrlDefaultsKey)
        }
    }

    static var serverURL: URL {
        let candidate = serverURLString
        let normalized = candidate.hasPrefix("http://") || candidate.hasPrefix("https://")
            ? candidate
            : "https://" + candidate
        return URL(string: normalized) ?? URL(string: defaultServerUrl)!
    }

    static var hapticsEnabled: Bool {
        get {
            if UserDefaults.standard.object(forKey: hapticsDefaultsKey) == nil { return true }
            return UserDefaults.standard.bool(forKey: hapticsDefaultsKey)
        }
        set {
            UserDefaults.standard.set(newValue, forKey: hapticsDefaultsKey)
        }
    }

    static var keepScreenAwake: Bool {
        get {
            if UserDefaults.standard.object(forKey: keepScreenAwakeDefaultsKey) == nil { return true }
            return UserDefaults.standard.bool(forKey: keepScreenAwakeDefaultsKey)
        }
        set {
            UserDefaults.standard.set(newValue, forKey: keepScreenAwakeDefaultsKey)
        }
    }
}

enum AppPalette {
    static let darkBg = UIColor(red: 15.0 / 255.0, green: 17.0 / 255.0, blue: 22.0 / 255.0, alpha: 1.0)
    static let darkCard = UIColor(red: 22.0 / 255.0, green: 27.0 / 255.0, blue: 37.0 / 255.0, alpha: 0.92)
    static let lightBg = UIColor(red: 244.0 / 255.0, green: 247.0 / 255.0, blue: 248.0 / 255.0, alpha: 1.0)
    static let lightCard = UIColor(red: 1.0, green: 1.0, blue: 1.0, alpha: 0.96)
    static let accentStart = UIColor(red: 23.0 / 255.0, green: 207.0 / 255.0, blue: 151.0 / 255.0, alpha: 1.0)
    static let accentEnd = UIColor(red: 11.0 / 255.0, green: 197.0 / 255.0, blue: 218.0 / 255.0, alpha: 1.0)
    static let mutedDark = UIColor(red: 148.0 / 255.0, green: 163.0 / 255.0, blue: 184.0 / 255.0, alpha: 1.0)
    static let mutedLight = UIColor(red: 100.0 / 255.0, green: 116.0 / 255.0, blue: 139.0 / 255.0, alpha: 1.0)
}
