import SwiftUI

enum AppTheme {
    static let background = Color(red: 0.059, green: 0.067, blue: 0.086)   // #0F1116
    static let surface = Color(red: 0.086, green: 0.106, blue: 0.145)      // #161B25
    static let surfaceSoft = Color(red: 0.118, green: 0.149, blue: 0.204)  // #1E2634
    static let border = Color.white.opacity(0.10)

    static let accent = Color(red: 0.090, green: 0.812, blue: 0.592)       // #17CF97
    static let cyan = Color(red: 0.043, green: 0.773, blue: 0.855)         // #0BC5DA
    static let gold = Color(red: 0.961, green: 0.725, blue: 0.259)         // #F5B942
    static let danger = Color(red: 0.949, green: 0.361, blue: 0.400)       // #F25C66

    static let textPrimary = Color(red: 0.949, green: 0.965, blue: 0.988)
    static let textMuted = Color(red: 0.612, green: 0.663, blue: 0.741)

    static let accentGradient = LinearGradient(
        colors: [accent, cyan],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )

    static let bgGradient = LinearGradient(
        colors: [
            Color(red: 0.055, green: 0.063, blue: 0.082),
            Color(red: 0.067, green: 0.086, blue: 0.122),
            Color(red: 0.047, green: 0.059, blue: 0.078)
        ],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )
}

extension View {
    @ViewBuilder
    func iosGlassSurface(cornerRadius: CGFloat = 18) -> some View {
        if #available(iOS 26.0, *) {
            self
                .background(
                    RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                        .fill(AppTheme.surface.opacity(0.72))
                )
                .glassEffect(.regular, in: .rect(cornerRadius: cornerRadius))
                .overlay(
                    RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                        .stroke(AppTheme.border, lineWidth: 1)
                )
        } else {
            self
                .background(
                    RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                        .fill(.ultraThinMaterial)
                        .overlay(
                            RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                                .fill(AppTheme.surface.opacity(0.55))
                        )
                )
                .overlay(
                    RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                        .stroke(AppTheme.border, lineWidth: 1)
                )
        }
    }

    @ViewBuilder
    func iosGlassCapsule(selected: Bool = false) -> some View {
        if #available(iOS 26.0, *) {
            self
                .background(
                    Capsule()
                        .fill(selected ? AppTheme.accent.opacity(0.24) : AppTheme.surfaceSoft.opacity(0.58))
                )
                .glassEffect(.regular, in: .capsule)
                .overlay(
                    Capsule()
                        .stroke(selected ? AppTheme.accent : AppTheme.border, lineWidth: selected ? 1.5 : 1)
                )
        } else {
            self
                .background(
                    Capsule()
                        .fill(selected ? AppTheme.accent.opacity(0.24) : AppTheme.surfaceSoft.opacity(0.75))
                )
                .overlay(
                    Capsule()
                        .stroke(selected ? AppTheme.accent : AppTheme.border, lineWidth: selected ? 1.5 : 1)
                )
        }
    }
}

struct MobilePillButtonStyle: ButtonStyle {
    var selected: Bool = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 14, weight: selected ? .semibold : .medium))
            .foregroundStyle(selected ? Color.white : AppTheme.textPrimary.opacity(0.9))
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .background(
                Capsule()
                    .fill(selected ? AppTheme.accent.opacity(0.28) : AppTheme.surfaceSoft.opacity(0.78))
            )
            .overlay(
                Capsule()
                    .stroke(selected ? AppTheme.accent : AppTheme.border, lineWidth: selected ? 1.5 : 1)
            )
            .scaleEffect(configuration.isPressed ? 0.96 : 1.0)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

struct MobileActionButtonStyle: ButtonStyle {
    var prominent: Bool = false
    var destructive: Bool = false

    func makeBody(configuration: Configuration) -> some View {
        let fg: Color = (prominent && !destructive)
            ? Color.black.opacity(0.92)
            : (destructive ? AppTheme.danger : Color.white)
        let bg: AnyShapeStyle = destructive
            ? AnyShapeStyle(AppTheme.danger.opacity(0.18))
            : prominent
                ? AnyShapeStyle(AppTheme.accentGradient)
                : AnyShapeStyle(AppTheme.surfaceSoft.opacity(0.88))

        configuration.label
            .font(.system(size: 15, weight: .semibold))
            .foregroundStyle(fg)
            .padding(.horizontal, 18)
            .padding(.vertical, 11)
            .background(Capsule().fill(bg))
            .overlay(
                Capsule()
                    .stroke(destructive ? AppTheme.danger.opacity(0.5) : AppTheme.border, lineWidth: prominent ? 0 : 1)
            )
            .scaleEffect(configuration.isPressed ? 0.96 : 1.0)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}
