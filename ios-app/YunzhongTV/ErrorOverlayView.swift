import UIKit

final class ErrorOverlayView: UIView {
    var onRetry: (() -> Void)?
    var onOpenSettings: (() -> Void)?

    private let cardView = UIVisualEffectView(effect: UIGlassEffect(style: .regular))
    private let logoBadge = UIView()
    private let logoView = UIImageView(image: UIImage(named: "LaunchLogo"))
    private let titleLabel = UILabel()
    private let detailLabel = UILabel()
    private let retryButton = UIButton(configuration: .prominentGlass())
    private let settingsButton = UIButton(configuration: .glass())

    override init(frame: CGRect) {
        super.init(frame: frame)
        setupView()
    }

    required init?(coder: NSCoder) {
        super.init(coder: coder)
        setupView()
    }

    func configure(detail: String, isDark: Bool) {
        detailLabel.text = detail
        backgroundColor = (isDark ? AppPalette.darkBg : AppPalette.lightBg).withAlphaComponent(0.92)

        let glass = UIGlassEffect(style: .regular)
        glass.tintColor = (isDark ? AppPalette.darkCard : AppPalette.lightCard).withAlphaComponent(isDark ? 0.55 : 0.7)
        cardView.effect = glass
        cardView.contentView.backgroundColor = .clear
        cardView.layer.borderColor = (isDark ? UIColor.white.withAlphaComponent(0.14) : UIColor.black.withAlphaComponent(0.08)).cgColor

        titleLabel.textColor = isDark
            ? UIColor(red: 244.0 / 255.0, green: 247.0 / 255.0, blue: 248.0 / 255.0, alpha: 1.0)
            : UIColor(red: 15.0 / 255.0, green: 23.0 / 255.0, blue: 42.0 / 255.0, alpha: 1.0)
        detailLabel.textColor = isDark ? AppPalette.mutedDark : AppPalette.mutedLight
        logoBadge.backgroundColor = isDark ? UIColor.white.withAlphaComponent(0.06) : UIColor.black.withAlphaComponent(0.05)

        if var settingsConfig = settingsButton.configuration {
            settingsConfig.baseForegroundColor = isDark ? AppPalette.accentEnd : AppPalette.accentStart
            settingsButton.configuration = settingsConfig
        }
    }

    private func setupView() {
        isHidden = true

        cardView.translatesAutoresizingMaskIntoConstraints = false
        cardView.layer.cornerRadius = 28
        cardView.layer.cornerCurve = .continuous
        cardView.layer.borderWidth = 1
        cardView.clipsToBounds = true

        logoBadge.translatesAutoresizingMaskIntoConstraints = false
        logoBadge.layer.cornerRadius = 36
        logoView.translatesAutoresizingMaskIntoConstraints = false
        logoView.contentMode = .scaleAspectFit
        logoBadge.addSubview(logoView)

        titleLabel.text = "网络连接遇到一点问题"
        titleLabel.font = .systemFont(ofSize: 18, weight: .bold)
        titleLabel.textAlignment = .center

        detailLabel.font = .systemFont(ofSize: 13)
        detailLabel.textAlignment = .center
        detailLabel.numberOfLines = 0

        var retryConfig = UIButton.Configuration.prominentGlass()
        retryConfig.title = "重新连接"
        retryConfig.image = UIImage(systemName: "arrow.clockwise")
        retryConfig.imagePadding = 8
        retryConfig.cornerStyle = .capsule
        retryConfig.baseBackgroundColor = AppPalette.accentStart
        retryConfig.baseForegroundColor = UIColor(red: 10.0 / 255.0, green: 16.0 / 255.0, blue: 22.0 / 255.0, alpha: 1.0)
        retryConfig.contentInsets = NSDirectionalEdgeInsets(top: 13, leading: 26, bottom: 13, trailing: 26)
        retryConfig.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { incoming in
            var out = incoming
            out.font = .systemFont(ofSize: 15, weight: .semibold)
            return out
        }
        retryButton.configuration = retryConfig
        retryButton.addTarget(self, action: #selector(retryTapped), for: .touchUpInside)

        var settingsConfig = UIButton.Configuration.glass()
        settingsConfig.title = "服务器设置"
        settingsConfig.image = UIImage(systemName: "slider.horizontal.3")
        settingsConfig.imagePadding = 8
        settingsConfig.cornerStyle = .capsule
        settingsConfig.contentInsets = NSDirectionalEdgeInsets(top: 11, leading: 22, bottom: 11, trailing: 22)
        settingsConfig.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { incoming in
            var out = incoming
            out.font = .systemFont(ofSize: 14, weight: .medium)
            return out
        }
        settingsButton.configuration = settingsConfig
        settingsButton.addTarget(self, action: #selector(settingsTapped), for: .touchUpInside)

        let stack = UIStackView(arrangedSubviews: [logoBadge, titleLabel, detailLabel, retryButton, settingsButton])
        stack.translatesAutoresizingMaskIntoConstraints = false
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 12
        stack.setCustomSpacing(18, after: detailLabel)
        stack.setCustomSpacing(10, after: retryButton)

        cardView.contentView.addSubview(stack)
        addSubview(cardView)

        NSLayoutConstraint.activate([
            logoBadge.widthAnchor.constraint(equalToConstant: 72),
            logoBadge.heightAnchor.constraint(equalToConstant: 72),
            logoView.centerXAnchor.constraint(equalTo: logoBadge.centerXAnchor),
            logoView.centerYAnchor.constraint(equalTo: logoBadge.centerYAnchor),
            logoView.widthAnchor.constraint(equalToConstant: 52),
            logoView.heightAnchor.constraint(equalToConstant: 52),

            retryButton.widthAnchor.constraint(greaterThanOrEqualToConstant: 210),
            settingsButton.widthAnchor.constraint(greaterThanOrEqualToConstant: 210),

            stack.topAnchor.constraint(equalTo: cardView.contentView.topAnchor, constant: 26),
            stack.bottomAnchor.constraint(equalTo: cardView.contentView.bottomAnchor, constant: -24),
            stack.leadingAnchor.constraint(equalTo: cardView.contentView.leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(equalTo: cardView.contentView.trailingAnchor, constant: -24),

            cardView.centerXAnchor.constraint(equalTo: centerXAnchor),
            cardView.centerYAnchor.constraint(equalTo: centerYAnchor),
            cardView.widthAnchor.constraint(lessThanOrEqualToConstant: 360),
            cardView.leadingAnchor.constraint(greaterThanOrEqualTo: leadingAnchor, constant: 24),
            cardView.trailingAnchor.constraint(lessThanOrEqualTo: trailingAnchor, constant: -24)
        ])

        configure(detail: "", isDark: true)
    }

    @objc private func retryTapped() {
        onRetry?()
    }

    @objc private func settingsTapped() {
        onOpenSettings?()
    }
}
