import AVFoundation
import SwiftUI
import UIKit

struct QrScannerSheet: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: AppStore

    @State private var manualCode: String = ""
    @State private var torchOn: Bool = false
    @State private var isSubmitting: Bool = false
    @State private var statusMessage: String? = nil
    @State private var statusIsError: Bool = false
    @State private var cameraAuthorized: Bool = true

    var body: some View {
        NavigationStack {
            VStack(spacing: 20) {
                if !store.isLoggedIn {
                    VStack(spacing: 14) {
                        Image(systemName: "person.crop.circle.badge.exclamationmark")
                            .font(.system(size: 46))
                            .foregroundStyle(AppTheme.gold)
                        Text("请先在「我的」页登录账号后再扫码授权电视登录")
                            .font(.headline)
                            .multilineTextAlignment(.center)
                            .foregroundStyle(AppTheme.textPrimary)
                        Button("前往登录") {
                            store.selectedTab = .settings
                            dismiss()
                        }
                        .buttonStyle(MobileActionButtonStyle(prominent: true))
                    }
                    .padding(32)
                    Spacer()
                } else {
                    ZStack {
                        if cameraAuthorized {
                            CameraQrRepresentable(torchOn: torchOn) { scanned in
                                handleScanned(scanned)
                            }
                            .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                        } else {
                            RoundedRectangle(cornerRadius: 22, style: .continuous)
                                .fill(AppTheme.surface)
                                .overlay {
                                    VStack(spacing: 10) {
                                        Image(systemName: "camera.fill")
                                            .font(.system(size: 36))
                                            .foregroundStyle(AppTheme.textMuted)
                                        Text("未授予相机权限，可在下方手动输入 6 位配对码")
                                            .font(.subheadline)
                                            .foregroundStyle(AppTheme.textMuted)
                                            .multilineTextAlignment(.center)
                                            .padding(.horizontal, 24)
                                    }
                                }
                        }

                        RoundedRectangle(cornerRadius: 18, style: .continuous)
                            .stroke(AppTheme.accent, lineWidth: 2.5)
                            .frame(width: 210, height: 210)
                            .allowsHitTesting(false)
                    }
                    .frame(height: 300)
                    .padding(.horizontal, 20)

                    HStack(spacing: 12) {
                        TextField("或手动输入 6 位配对码", text: $manualCode)
                            .textInputAutocapitalization(.characters)
                            .autocorrectionDisabled()
                            .padding(.horizontal, 14)
                            .padding(.vertical, 11)
                            .background(RoundedRectangle(cornerRadius: 12).fill(AppTheme.surfaceSoft))
                            .foregroundStyle(AppTheme.textPrimary)

                        Button(isSubmitting ? "授权中" : "确认授权") {
                            handleScanned(manualCode)
                        }
                        .buttonStyle(MobileActionButtonStyle(prominent: true))
                        .disabled(isSubmitting || manualCode.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                    .padding(.horizontal, 20)

                    if let msg = statusMessage {
                        Text(msg)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(statusIsError ? AppTheme.danger : AppTheme.accent)
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 20)
                    }

                    Text("对准 Apple TV 或 Android TV 上「手机扫码登录」的二维码，自动完成免密授权")
                        .font(.caption)
                        .foregroundStyle(AppTheme.textMuted)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 24)

                    Spacer()
                }
            }
            .padding(.top, 16)
            .background(AppTheme.bgGradient.ignoresSafeArea())
            .navigationTitle("扫一扫登录电视")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button(torchOn ? "关灯" : "手电") {
                        torchOn.toggle()
                    }
                    .disabled(!cameraAuthorized || !store.isLoggedIn)
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("关闭") { dismiss() }
                }
            }
        }
        .onAppear {
            let status = AVCaptureDevice.authorizationStatus(for: .video)
            if status == .denied || status == .restricted {
                cameraAuthorized = false
            } else if status == .notDetermined {
                AVCaptureDevice.requestAccess(for: .video) { granted in
                    DispatchQueue.main.async {
                        cameraAuthorized = granted
                    }
                }
            }
        }
    }

    private func handleScanned(_ raw: String) {
        guard !isSubmitting else { return }
        guard let code = QrCodeHelper.extractPairCode(from: raw) else {
            statusIsError = true
            statusMessage = "未识别到有效的 6 位配对码"
            return
        }
        manualCode = code
        isSubmitting = true
        statusIsError = false
        statusMessage = "正在授权配对码 \(code)..."
        Haptics.light()
        Task {
            do {
                try await ApiClient.shared.confirmDevicePairCode(code: code)
                Haptics.success()
                statusIsError = false
                statusMessage = "授权成功！电视端已自动登录"
                try? await Task.sleep(nanoseconds: 1_200_000_000)
                dismiss()
            } catch {
                statusIsError = true
                statusMessage = "授权失败：\(error.localizedDescription)"
                isSubmitting = false
            }
        }
    }
}

private struct CameraQrRepresentable: UIViewControllerRepresentable {
    let torchOn: Bool
    let onCode: (String) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onCode: onCode)
    }

    func makeUIViewController(context: Context) -> QrScannerVC {
        let vc = QrScannerVC()
        vc.onCode = { code in
            context.coordinator.handle(code)
        }
        return vc
    }

    func updateUIViewController(_ uiViewController: QrScannerVC, context: Context) {
        uiViewController.setTorch(torchOn)
    }

    final class Coordinator {
        let onCode: (String) -> Void
        private var lastCode = ""
        private var lastTime = Date.distantPast
        init(onCode: @escaping (String) -> Void) { self.onCode = onCode }

        func handle(_ code: String) {
            if code == lastCode && Date().timeIntervalSince(lastTime) < 3.0 { return }
            lastCode = code
            lastTime = Date()
            onCode(code)
        }
    }
}

private final class QrScannerVC: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    var onCode: ((String) -> Void)?
    private let session = AVCaptureSession()
    private var previewLayer: AVCaptureVideoPreviewLayer?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        guard let device = AVCaptureDevice.default(for: .video),
              let input = try? AVCaptureDeviceInput(device: device),
              session.canAddInput(input) else { return }
        session.addInput(input)

        let output = AVCaptureMetadataOutput()
        guard session.canAddOutput(output) else { return }
        session.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: .main)
        output.metadataObjectTypes = [.qr]

        let preview = AVCaptureVideoPreviewLayer(session: session)
        preview.videoGravity = .resizeAspectFill
        preview.frame = view.bounds
        view.layer.addSublayer(preview)
        previewLayer = preview

        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            self?.session.startRunning()
        }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        previewLayer?.frame = view.bounds
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        setTorch(false)
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            self?.session.stopRunning()
        }
    }

    func setTorch(_ on: Bool) {
        guard let device = AVCaptureDevice.default(for: .video), device.hasTorch else { return }
        try? device.lockForConfiguration()
        device.torchMode = on ? .on : .off
        device.unlockForConfiguration()
    }

    func metadataOutput(
        _ output: AVCaptureMetadataOutput,
        didOutput metadataObjects: [AVMetadataObject],
        from connection: AVCaptureConnection
    ) {
        guard let obj = metadataObjects.first as? AVMetadataMachineReadableCodeObject,
              let val = obj.stringValue else { return }
        onCode?(val)
    }
}
