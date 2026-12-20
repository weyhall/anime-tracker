import SwiftUI
import AVFoundation

struct DanmakuOverlayView: View {
    let player: AVPlayer
    let comments: [DanmakuComment]
    let enabled: Bool
    let opacity: Double

    private let laneCount = 10
    private let scrollDuration: Double = 8.5
    private let fixedDuration: Double = 4.0

    var body: some View {
        if enabled && !comments.isEmpty {
            TimelineView(.animation(minimumInterval: 1.0 / 30.0)) { _ in
                Canvas { context, size in
                    let curTime = player.currentTime().seconds
                    guard curTime.isFinite, curTime >= 0 else { return }

                    let windowStart = curTime - scrollDuration
                    let windowEnd = curTime + 0.1
                    let laneHeight = max(44.0, (size.height * 0.68) / Double(laneCount))

                    var drawn = 0
                    for comment in comments {
                        if comment.time < windowStart { continue }
                        if comment.time > windowEnd { break }
                        let elapsed = curTime - comment.time
                        let color = colorFromHex(comment.colorHex).opacity(opacity)

                        let resolved = context.resolve(
                            Text(comment.text)
                                .font(.system(size: 32, weight: .bold))
                                .foregroundStyle(color)
                        )

                        if comment.mode == 4 || comment.mode == 5 {
                            guard elapsed >= 0, elapsed <= fixedDuration else { continue }
                            let row = comment.id % 3
                            let y = comment.mode == 5
                                ? (48.0 + Double(row) * 44.0)
                                : (size.height - 140.0 - Double(row) * 44.0)
                            let textSize = resolved.measure(in: size)
                            let x = (size.width - textSize.width) / 2.0
                            drawShadowedText(context: &context, resolved: resolved, at: CGPoint(x: x, y: y), opacity: opacity)
                        } else {
                            let progress = elapsed / scrollDuration
                            guard progress >= 0.0, progress <= 1.05 else { continue }
                            let textSize = resolved.measure(in: size)
                            let x = size.width - progress * (size.width + textSize.width + 60.0)
                            let lane = comment.id % laneCount
                            let y = 44.0 + Double(lane) * laneHeight
                            drawShadowedText(context: &context, resolved: resolved, at: CGPoint(x: x, y: y), opacity: opacity)
                        }

                        drawn += 1
                        if drawn >= 45 { break }
                    }
                }
            }
            .allowsHitTesting(false)
            .ignoresSafeArea()
        }
    }

    private func drawShadowedText(
        context: inout GraphicsContext,
        resolved: GraphicsContext.ResolvedText,
        at point: CGPoint,
        opacity: Double
    ) {
        var shadowCtx = context
        shadowCtx.addFilter(.shadow(color: .black.opacity(0.85 * opacity), radius: 2, x: 1, y: 1))
        shadowCtx.draw(resolved, at: point, anchor: .topLeading)
    }

    private func colorFromHex(_ hex: String) -> Color {
        let cleaned = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        guard cleaned.count == 6, let val = UInt64(cleaned, radix: 16) else {
            return .white
        }
        let r = Double((val >> 16) & 0xff) / 255.0
        let g = Double((val >> 8) & 0xff) / 255.0
        let b = Double(val & 0xff) / 255.0
        return Color(red: r, green: g, blue: b)
    }
}
