import SwiftUI

enum AppTheme {
    static let background = Color(red: 0.059, green: 0.067, blue: 0.086)   // #0F1116
    static let sidebar = Color(red: 0.071, green: 0.090, blue: 0.129)      // #121721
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
    func tvGlassSurface(cornerRadius: CGFloat = 20) -> some View {
        self
            .background(
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .fill(AppTheme.surface.opacity(0.76))
            )
            .glassEffect(.regular, in: .rect(cornerRadius: cornerRadius))
            .overlay(
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .stroke(AppTheme.border, lineWidth: 1)
            )
    }

    @ViewBuilder
    func tvGlassCapsule(selected: Bool = false) -> some View {
        self
            .background(
                Capsule()
                    .fill(selected ? AppTheme.accent.opacity(0.26) : AppTheme.surfaceSoft.opacity(0.62))
            )
            .glassEffect(.regular, in: .capsule)
            .overlay(
                Capsule()
                    .stroke(selected ? AppTheme.accent : AppTheme.border, lineWidth: selected ? 2 : 1)
            )
    }
}

struct FilterPillButtonStyle: ButtonStyle {
    var selected: Bool = false

    func makeBody(configuration: Configuration) -> some View {
        PillBody(configuration: configuration, selected: selected)
    }

    private struct PillBody: View {
        let configuration: Configuration
        let selected: Bool
        @Environment(\.isFocused) private var isFocused

        var body: some View {
            configuration.label
                .font(.system(size: 24, weight: selected || isFocused ? .semibold : .medium))
                .foregroundStyle(selected || isFocused ? Color.white : AppTheme.textPrimary.opacity(0.9))
                .padding(.horizontal, 26)
                .padding(.vertical, 12)
                .background(
                    Capsule()
                        .fill(
                            isFocused
                                ? AppTheme.accent.opacity(0.85)
                                : selected
                                    ? AppTheme.accent.opacity(0.28)
                                    : AppTheme.surfaceSoft.opacity(0.72)
                        )
                )
                .overlay(
                    Capsule()
                        .stroke(isFocused ? Color.white.opacity(0.9) : selected ? AppTheme.accent : AppTheme.border, lineWidth: isFocused ? 2.5 : 1)
                )
                .scaleEffect(configuration.isPressed ? 0.96 : (isFocused ? 1.06 : 1.0))
                .animation(.easeOut(duration: 0.14), value: isFocused)
                .animation(.easeOut(duration: 0.1), value: configuration.isPressed)
        }
    }
}

struct GlassActionButtonStyle: ButtonStyle {
    var prominent: Bool = false
    var destructive: Bool = false

    func makeBody(configuration: Configuration) -> some View {
        BodyView(configuration: configuration, prominent: prominent, destructive: destructive)
    }

    private struct BodyView: View {
        let configuration: Configuration
        let prominent: Bool
        let destructive: Bool
        @Environment(\.isFocused) private var isFocused

        var body: some View {
            let baseFill: Color = destructive
                ? AppTheme.danger.opacity(isFocused ? 0.92 : 0.25)
                : prominent
                    ? AppTheme.accent.opacity(isFocused ? 1.0 : 0.85)
                    : AppTheme.surfaceSoft.opacity(isFocused ? 0.95 : 0.72)
            let fg: Color = (prominent && !destructive) ? Color.black.opacity(0.92) : (destructive && !isFocused ? AppTheme.danger : Color.white)

            configuration.label
                .font(.system(size: 24, weight: .semibold))
                .foregroundStyle(fg)
                .padding(.horizontal, 30)
                .padding(.vertical, 14)
                .background(
                    Capsule().fill(baseFill)
                )
                .overlay(
                    Capsule().stroke(isFocused ? Color.white.opacity(0.95) : AppTheme.border, lineWidth: isFocused ? 3 : 1)
                )
                .shadow(color: isFocused ? AppTheme.accent.opacity(0.35) : .clear, radius: 14, y: 6)
                .scaleEffect(configuration.isPressed ? 0.96 : (isFocused ? 1.05 : 1.0))
                .animation(.easeOut(duration: 0.14), value: isFocused)
                .animation(.easeOut(duration: 0.1), value: configuration.isPressed)
        }
    }
}
