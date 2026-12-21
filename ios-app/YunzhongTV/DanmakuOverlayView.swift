import SwiftUI
import AVFoundation

struct DanmakuOverlayView: View {
    let player: AVPlayer
    let comments: [DanmakuComment]
    let enabled: Bool
    let opacity: Double
    var isPlaying: Bool = true

    private let scrollDuration: Double = 7.2
    private let fixedDuration: Double = 3.8

    var body: some View {
        if enabled && !comments.isEmpty {
            TimelineView(.animation(minimumInterval: 1.0 / 30.0, paused: !isPlaying)) { _ in
                Canvas { context, size in
                    let curTime = player.currentTime().seconds
                    guard curTime.isFinite, curTime >= 0 else { return }

                    let isLandscape = size.width > size.height
                    let fontSize: CGFloat = isLandscape ? 19 : 15
                    let laneHeight: CGFloat = isLandscape ? 26 : 21
                    let laneCount = max(4, min(10, Int((size.height * 0.62) / laneHeight)))
                    let windowStart = curTime - scrollDuration
                    let windowEnd = curTime + 0.1

                    var drawn = 0
                    for comment in comments {
                        if comment.time < windowStart { continue }
                        if comment.time > windowEnd { break }
                        let elapsed = curTime - comment.time
                        let color = colorFromHex(comment.colorHex).opacity(opacity)

                        let resolved = context.resolve(
                            Text(comment.text)
                                .font(.system(size: fontSize, weight: .bold))
                                .foregroundColor(color)
                        )

                        if comment.mode == 4 || comment.mode == 5 {
                            guard elapsed >= 0, elapsed <= fixedDuration else { continue }
                            let row = comment.id % 3
                            let y = comment.mode == 5
                                ? (18.0 + Double(row) * Double(laneHeight))
                                : (size.height - 64.0 - Double(row) * Double(laneHeight))
                            let textSize = resolved.measure(in: size)
                            let x = (size.width - textSize.width) / 2.0
                            drawShadowedText(context: &context, resolved: resolved, at: CGPoint(x: x, y: y), opacity: opacity)
                        } else {
                            let progress = elapsed / scrollDuration
                            guard progress >= 0.0, progress <= 1.08 else { continue }
                            let textSize = resolved.measure(in: size)
                            let x = size.width - progress * (size.width + textSize.width + 40.0)
                            let lane = comment.id % laneCount
                            let y = 14.0 + Double(lane) * Double(laneHeight)
                            drawShadowedText(context: &context, resolved: resolved, at: CGPoint(x: x, y: y), opacity: opacity)
                        }

                        drawn += 1
                        if drawn >= 40 { break }
                    }
                }
            }
            .allowsHitTesting(false)
        }
    }

    private func drawShadowedText(
        context: inout GraphicsContext,
        resolved: GraphicsContext.ResolvedText,
        at point: CGPoint,
        opacity: Double
    ) {
        var shadowCtx = context
        shadowCtx.addFilter(.shadow(color: .black.opacity(0.85 * opacity), radius: 1.5, x: 1, y: 1))
        shadowCtx.draw(resolved, at: point, anchor: .topLeading)
    }

    private func colorFromHex(_ hex: String) -> Color {
        let cleaned = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        guard cleaned.count == 6, let val = UInt64(cleaned, radix: 16) else {
            return .white
        }
        return Color(
            red: Double((val >> 16) & 0xff) / 255.0,
            green: Double((val >> 8) & 0xff) / 255.0,
            blue: Double(val & 0xff) / 255.0
        )
    }
}
