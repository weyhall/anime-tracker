import UIKit

final class SplashOverlayView: UIView {
    private let bgGradient = CAGradientLayer()
    private let glowLayer = CAGradientLayer()
    private let logoView = UIImageView(image: UIImage(named: "LaunchLogo"))
    private let titleLabel = UILabel()
    private let subtitleLabel = UILabel()
    private let badgeView: UIVisualEffectView = {
        let glass = UIGlassEffect(style: .regular)
        glass.tintColor = AppPalette.accentStart.withAlphaComponent(0.16)
        return UIVisualEffectView(effect: glass)
    }()
    private let badgeLabel = UILabel()
    private let spinner = UIActivityIndicatorView(style: .medium)
    private var isDismissing = false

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
        bgGradient.frame = bounds
        let glowSize: CGFloat = 260
        glowLayer.frame = CGRect(
            x: (bounds.width - glowSize) / 2,
            y: (bounds.height - glowSize) / 2 - 32,
            width: glowSize,
            height: glowSize
        )
        glowLayer.cornerRadius = glowSize / 2
    }

    private func setupView() {
        bgGradient.colors = [
            AppPalette.darkBg.cgColor,
            UIColor(red: 22.0 / 255.0, green: 27.0 / 255.0, blue: 37.0 / 255.0, alpha: 1.0).cgColor
        ]
        bgGradient.startPoint = CGPoint(x: 0.2, y: 0.0)
        bgGradient.endPoint = CGPoint(x: 0.8, y: 1.0)
        layer.insertSublayer(bgGradient, at: 0)

        glowLayer.type = .radial
        glowLayer.colors = [
            AppPalette.accentStart.withAlphaComponent(0.30).cgColor,
            AppPalette.accentEnd.withAlphaComponent(0.10).cgColor,
            UIColor.clear.cgColor
        ]
        glowLayer.startPoint = CGPoint(x: 0.5, y: 0.5)
        glowLayer.endPoint = CGPoint(x: 1.0, y: 1.0)
        layer.insertSublayer(glowLayer, at: 1)

        logoView.translatesAutoresizingMaskIntoConstraints = false
        logoView.contentMode = .scaleAspectFit

        titleLabel.translatesAutoresizingMaskIntoConstraints = false
        titleLabel.text = "云中TV"
        titleLabel.font = .systemFont(ofSize: 24, weight: .bold)
        titleLabel.textColor = UIColor(red: 244.0 / 255.0, green: 247.0 / 255.0, blue: 248.0 / 255.0, alpha: 1.0)
        titleLabel.textAlignment = .center

        subtitleLabel.translatesAutoresizingMaskIntoConstraints = false
        subtitleLabel.text = "影视 · 番剧 · 短剧 · 云端同步"
        subtitleLabel.font = .systemFont(ofSize: 12.5, weight: .medium)
        subtitleLabel.textColor = AppPalette.mutedDark.withAlphaComponent(0.92)
        subtitleLabel.textAlignment = .center

        badgeView.translatesAutoresizingMaskIntoConstraints = false
        badgeView.layer.cornerRadius = 13
        badgeView.layer.cornerCurve = .continuous
        badgeView.clipsToBounds = true

        badgeLabel.translatesAutoresizingMaskIntoConstraints = false
        badgeLabel.text = "iOS 26 · 曜石碧影版"
        badgeLabel.font = .systemFont(ofSize: 11.5, weight: .semibold)
        badgeLabel.textColor = AppPalette.accentStart
        badgeLabel.textAlignment = .center
        badgeView.contentView.addSubview(badgeLabel)

        spinner.translatesAutoresizingMaskIntoConstraints = false
        spinner.color = AppPalette.accentStart
        spinner.startAnimating()

        addSubview(logoView)
        addSubview(titleLabel)
        addSubview(subtitleLabel)
        addSubview(badgeView)
        addSubview(spinner)

        NSLayoutConstraint.activate([
            logoView.centerXAnchor.constraint(equalTo: centerXAnchor),
            logoView.centerYAnchor.constraint(equalTo: centerYAnchor, constant: -42),
            logoView.widthAnchor.constraint(equalToConstant: 108),
            logoView.heightAnchor.constraint(equalToConstant: 108),

            titleLabel.topAnchor.constraint(equalTo: logoView.bottomAnchor, constant: 14),
            titleLabel.centerXAnchor.constraint(equalTo: centerXAnchor),

            subtitleLabel.topAnchor.constraint(equalTo: titleLabel.bottomAnchor, constant: 6),
            subtitleLabel.centerXAnchor.constraint(equalTo: centerXAnchor),

            badgeView.topAnchor.constraint(equalTo: subtitleLabel.bottomAnchor, constant: 12),
            badgeView.centerXAnchor.constraint(equalTo: centerXAnchor),
            badgeView.heightAnchor.constraint(equalToConstant: 26),

            badgeLabel.topAnchor.constraint(equalTo: badgeView.contentView.topAnchor, constant: 4),
            badgeLabel.bottomAnchor.constraint(equalTo: badgeView.contentView.bottomAnchor, constant: -4),
            badgeLabel.leadingAnchor.constraint(equalTo: badgeView.contentView.leadingAnchor, constant: 12),
            badgeLabel.trailingAnchor.constraint(equalTo: badgeView.contentView.trailingAnchor, constant: -12),

            spinner.topAnchor.constraint(equalTo: badgeView.bottomAnchor, constant: 20),
            spinner.centerXAnchor.constraint(equalTo: centerXAnchor)
        ])

        startPulse()
    }

    private func startPulse() {
        let pulse = CABasicAnimation(keyPath: "transform.scale")
        pulse.fromValue = 0.97
        pulse.toValue = 1.03
        pulse.duration = 1.25
        pulse.autoreverses = true
        pulse.repeatCount = .infinity
        pulse.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
        logoView.layer.add(pulse, forKey: "breath")
    }

    func dismissAnimated() {
        guard !isDismissing else { return }
        isDismissing = true
        UIView.animate(
            withDuration: 0.30,
            delay: 0.04,
            options: [.curveEaseOut, .beginFromCurrentState]
        ) {
            self.alpha = 0
            self.transform = CGAffineTransform(scaleX: 1.04, y: 1.04)
        } completion: { _ in
            self.spinner.stopAnimating()
            self.logoView.layer.removeAllAnimations()
            self.removeFromSuperview()
        }
    }
}
