import SwiftUI
import CoreImage.CIFilterBuiltins
import UIKit

struct QrLoginSheet: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: AppStore

    let serverUrl: String
    let onSuccess: (UserInfo) -> Void

    @State private var payload: DevicePairCodePayload? = nil
    @State private var qrImage: UIImage? = nil
    @State private var statusText: String = "正在生成配对二维码..."
    @State private var errorText: String? = nil
    @State private var secondsLeft: Int = 300
    @State private var pollTask: Task<Void, Never>? = nil

    var body: some View {
        NavigationStack {
            HStack(spacing: 64) {
                VStack(spacing: 18) {
                    ZStack {
                        RoundedRectangle(cornerRadius: 28, style: .continuous)
                            .fill(Color.white)
                            .frame(width: 360, height: 360)
                        if let qrImage = qrImage {
                            Image(uiImage: qrImage)
                                .interpolation(.none)
                                .resizable()
                                .scaledToFit()
                                .frame(width: 316, height: 316)
                        } else {
                            ProgressView()
                                .scaleEffect(1.5)
                                .tint(.black)
                        }
                    }

                    if let p = payload {
                        Text(p.code)
                            .font(.system(size: 38, weight: .heavy, design: .monospaced))
                            .tracking(6)
                            .foregroundStyle(AppTheme.accent)
                            .padding(.horizontal, 28)
                            .padding(.vertical, 10)
                            .background(Capsule().fill(AppTheme.accent.opacity(0.16)))
                    }
                }

                VStack(alignment: .leading, spacing: 22) {
                    Text("手机扫码免密登录")
                        .font(.system(size: 40, weight: .bold))
                        .foregroundStyle(AppTheme.textPrimary)

                    Text("1. 使用手机相机或微信扫描左侧二维码\n2. 在打开的页面确认授权（未登录时可直接在手机登录）\n3. 电视端将在数秒内自动完成登录并同步云端片单与直播源")
                        .font(.system(size: 24))
                        .foregroundStyle(AppTheme.textMuted)
                        .lineSpacing(10)

                    HStack(spacing: 14) {
                        if errorText == nil {
                            ProgressView().tint(AppTheme.accent)
                        }
                        Text(errorText ?? "\(statusText)（剩余 \(secondsLeft)s）")
                            .font(.system(size: 22, weight: .medium))
                            .foregroundStyle(errorText == nil ? AppTheme.accent : AppTheme.danger)
                    }

                    HStack(spacing: 18) {
                        Button("刷新二维码") {
                            startPairing()
                        }
                        .buttonStyle(GlassActionButtonStyle(prominent: true))

                        Button("取消") {
                            pollTask?.cancel()
                            dismiss()
                        }
                        .buttonStyle(GlassActionButtonStyle())
                    }
                    .padding(.top, 8)
                }
                .frame(maxWidth: 680, alignment: .leading)
            }
            .padding(60)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(AppTheme.bgGradient.ignoresSafeArea())
            .navigationTitle("扫码登录")
        }
        .onAppear {
            startPairing()
        }
        .onDisappear {
            pollTask?.cancel()
        }
    }

    private func startPairing() {
        pollTask?.cancel()
        payload = nil
        qrImage = nil
        errorText = nil
        statusText = "正在生成配对二维码..."
        secondsLeft = 300

        pollTask = Task {
            do {
                let p = try await ApiClient.shared.requestDevicePairCode(serverUrl: serverUrl)
                guard !Task.isCancelled else { return }
                payload = p
                qrImage = generateQRCode(from: p.pairUrl)
                secondsLeft = p.expiresIn
                statusText = "等待手机扫码确认"

                let deadline = Date().addingTimeInterval(TimeInterval(p.expiresIn))
                while !Task.isCancelled && Date() < deadline {
                    try? await Task.sleep(nanoseconds: 2_500_000_000)
                    guard !Task.isCancelled else { return }
                    secondsLeft = max(0, Int(deadline.timeIntervalSinceNow))
                    if let user = try await ApiClient.shared.pollDevicePairCode(serverUrl: serverUrl, token: p.token) {
                        store.refreshAuthState()
                        store.saveCurrentAccountProfile()
                        await store.syncIptvFromCloud()
                        onSuccess(user)
                        dismiss()
                        return
                    }
                }
                if !Task.isCancelled {
                    errorText = "二维码已过期，请点击刷新"
                }
            } catch {
                if !Task.isCancelled && !(error is CancellationError) {
                    errorText = error.localizedDescription
                }
            }
        }
    }

    private func generateQRCode(from string: String) -> UIImage? {
        let context = CIContext()
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(string.utf8)
        filter.correctionLevel = "M"
        guard let outputImage = filter.outputImage else { return nil }
        let scaled = outputImage.transformed(by: CGAffineTransform(scaleX: 12, y: 12))
        guard let cgImage = context.createCGImage(scaled, from: scaled.extent) else { return nil }
        return UIImage(cgImage: cgImage)
    }
}
