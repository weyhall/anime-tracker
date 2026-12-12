import UIKit

final class ErrorOverlayView: UIView {
    var onRetry: (() -> Void)?
    var onOpenSettings: (() -> Void)?

    private let cardView = UIVisualEffectView(effect: UIBlurEffect(style: .systemChromeMaterialDark))
    private let logoBadge = UIView()
    private let logoView = UIImageView(image: UIImage(named: "LaunchLogo"))
    private let titleLabel = UILabel()
    private let detailLabel = UILabel()
    private let retryButton = UIButton(type: .system)
    private let retryGradient = CAGradientLayer()
    private let settingsButton = UIButton(type: .system)

    override init(frame: CGRect) {
        super.init(frame: frame)
        setupView()
    }

    required init?(coder: NSCoder) {
        super.init(coder: coder)
        setupView()
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        retryGradient.frame = retryButton.bounds
    }

    func configure(detail: String, isDark: Bool) {
        detailLabel.text = detail
        backgroundColor = (isDark ? AppPalette.darkBg : AppPalette.lightBg).withAlphaComponent(0.92)
        cardView.effect = UIBlurEffect(style: isDark ? .systemChromeMaterialDark : .systemChromeMaterialLight)
        cardView.contentView.backgroundColor = (isDark ? AppPalette.darkCard : AppPalette.lightCard).withAlphaComponent(0.65)
        cardView.layer.borderColor = (isDark ? UIColor.white.withAlphaComponent(0.14) : UIColor.black.withAlphaComponent(0.08)).cgColor
        titleLabel.textColor = isDark ? .white : UIColor(red: 15.0 / 255.0, green: 23.0 / 255.0, blue: 42.0 / 255.0, alpha: 1.0)
        detailLabel.textColor = isDark ? AppPalette.mutedDark : AppPalette.mutedLight
        logoBadge.backgroundColor = isDark ? UIColor.white.withAlphaComponent(0.06) : UIColor.black.withAlphaComponent(0.05)
        settingsButton.backgroundColor = isDark ? UIColor.white.withAlphaComponent(0.08) : UIColor.black.withAlphaComponent(0.06)
        settingsButton.setTitleColor(isDark ? UIColor(red: 147.0 / 255.0, green: 197.0 / 255.0, blue: 253.0 / 255.0, alpha: 1.0) : AppPalette.accentStart, for: .normal)
    }

    private func setupView() {
        isHidden = true

        cardView.translatesAutoresizingMaskIntoConstraints = false
        cardView.layer.cornerRadius = 24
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

        retryButton.setTitle("重新连接", for: .normal)
        retryButton.setTitleColor(.white, for: .normal)
        retryButton.titleLabel?.font = .systemFont(ofSize: 15, weight: .semibold)
        retryButton.layer.cornerRadius = 14
        retryButton.clipsToBounds = true
        retryGradient.colors = [AppPalette.accentStart.cgColor, AppPalette.accentEnd.cgColor]
        retryGradient.startPoint = CGPoint(x: 0, y: 0.5)
        retryGradient.endPoint = CGPoint(x: 1, y: 0.5)
        retryButton.layer.insertSublayer(retryGradient, at: 0)
        retryButton.contentEdgeInsets = UIEdgeInsets(top: 12, left: 28, bottom: 12, right: 28)
        retryButton.addTarget(self, action: #selector(retryTapped), for: .touchUpInside)

        settingsButton.setTitle("服务器设置", for: .normal)
        settingsButton.titleLabel?.font = .systemFont(ofSize: 14, weight: .medium)
        settingsButton.layer.cornerRadius = 12
        settingsButton.contentEdgeInsets = UIEdgeInsets(top: 10, left: 22, bottom: 10, right: 22)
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

            retryButton.widthAnchor.constraint(greaterThanOrEqualToConstant: 200),
            settingsButton.widthAnchor.constraint(greaterThanOrEqualToConstant: 200),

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
