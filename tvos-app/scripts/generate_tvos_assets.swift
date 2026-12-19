import Foundation
import AppKit
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

let fm = FileManager.default
let cwd = URL(fileURLWithPath: fm.currentDirectoryPath)
let sourceIconURL = cwd.appendingPathComponent("ios-app/YunzhongTV/Assets.xcassets/AppIcon.appiconset/icon-1024.png")
let assetsRoot = cwd.appendingPathComponent("tvos-app/YunzhongTV/Assets.xcassets")

func ensureDir(_ url: URL) throws {
    try fm.createDirectory(at: url, withIntermediateDirectories: true)
}

func writeJSON(_ obj: Any, to url: URL) throws {
    try ensureDir(url.deletingLastPathComponent())
    let data = try JSONSerialization.data(withJSONObject: obj, options: [.prettyPrinted, .sortedKeys])
    try data.write(to: url)
}

func loadCGImage(at url: URL) -> CGImage? {
    guard let src = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
    return CGImageSourceCreateImageAtIndex(src, 0, nil)
}

func savePNG(_ image: CGImage, to url: URL) throws {
    try ensureDir(url.deletingLastPathComponent())
    guard let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil) else {
        throw NSError(domain: "AssetGen", code: 1, userInfo: [NSLocalizedDescriptionKey: "Failed to create PNG dest: \(url.path)"])
    }
    CGImageDestinationAddImage(dest, image, nil)
    if !CGImageDestinationFinalize(dest) {
        throw NSError(domain: "AssetGen", code: 2, userInfo: [NSLocalizedDescriptionKey: "Failed to write PNG: \(url.path)"])
    }
}

func makeContext(width: Int, height: Int, opaque: Bool) -> CGContext {
    let colorSpace = CGColorSpaceCreateDeviceRGB()
    let bitmapInfo: UInt32 = opaque
        ? CGImageAlphaInfo.noneSkipLast.rawValue
        : CGImageAlphaInfo.premultipliedLast.rawValue
    guard let ctx = CGContext(
        data: nil,
        width: width,
        height: height,
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: colorSpace,
        bitmapInfo: bitmapInfo
    ) else {
        fatalError("Cannot allocate CGContext \(width)x\(height)")
    }
    ctx.interpolationQuality = .high
    return ctx
}

func drawObsidianBackground(in ctx: CGContext, width: Int, height: Int) {
    let w = CGFloat(width)
    let h = CGFloat(height)
    let space = CGColorSpaceCreateDeviceRGB()
    let colors = [
        CGColor(srgbRed: 0.059, green: 0.067, blue: 0.086, alpha: 1.0), // #0F1116
        CGColor(srgbRed: 0.075, green: 0.125, blue: 0.157, alpha: 1.0), // #132028
        CGColor(srgbRed: 0.047, green: 0.090, blue: 0.106, alpha: 1.0)  // #0C171B
    ] as CFArray
    if let grad = CGGradient(colorsSpace: space, colors: colors, locations: [0.0, 0.52, 1.0]) {
        ctx.drawLinearGradient(grad, start: CGPoint(x: 0, y: h), end: CGPoint(x: w, y: 0), options: [])
    }

    // Subtle emerald glow top-left
    let glowColors = [
        CGColor(srgbRed: 0.090, green: 0.812, blue: 0.592, alpha: 0.28),
        CGColor(srgbRed: 0.043, green: 0.773, blue: 0.855, alpha: 0.0)
    ] as CFArray
    if let glow = CGGradient(colorsSpace: space, colors: glowColors, locations: [0.0, 1.0]) {
        let center = CGPoint(x: w * 0.25, y: h * 0.78)
        ctx.drawRadialGradient(glow, startCenter: center, startRadius: 0, endCenter: center, endRadius: max(w, h) * 0.65, options: [])
    }
}

func renderBackLayer(width: Int, height: Int) -> CGImage {
    let ctx = makeContext(width: width, height: height, opaque: true)
    drawObsidianBackground(in: ctx, width: width, height: height)
    return ctx.makeImage()!
}

func renderFrontLayer(width: Int, height: Int, icon: CGImage?) -> CGImage {
    let ctx = makeContext(width: width, height: height, opaque: false)
    ctx.clear(CGRect(x: 0, y: 0, width: width, height: height))
    if let icon = icon {
        let size = CGFloat(min(width, height)) * 0.66
        let rect = CGRect(
            x: (CGFloat(width) - size) / 2.0,
            y: (CGFloat(height) - size) / 2.0,
            width: size,
            height: size
        )
        let corner = size * 0.22
        let path = CGPath(roundedRect: rect, cornerWidth: corner, cornerHeight: corner, transform: nil)
        ctx.saveGState()
        ctx.addPath(path)
        ctx.clip()
        ctx.draw(icon, in: rect)
        ctx.restoreGState()
    }
    return ctx.makeImage()!
}

func renderTopShelf(width: Int, height: Int, icon: CGImage?) -> CGImage {
    let ctx = makeContext(width: width, height: height, opaque: true)
    drawObsidianBackground(in: ctx, width: width, height: height)
    let w = CGFloat(width)
    let h = CGFloat(height)

    // Extra cyan accent glow right side
    let space = CGColorSpaceCreateDeviceRGB()
    let glowColors = [
        CGColor(srgbRed: 0.043, green: 0.773, blue: 0.855, alpha: 0.22),
        CGColor(srgbRed: 0.043, green: 0.773, blue: 0.855, alpha: 0.0)
    ] as CFArray
    if let glow = CGGradient(colorsSpace: space, colors: glowColors, locations: [0.0, 1.0]) {
        let center = CGPoint(x: w * 0.76, y: h * 0.30)
        ctx.drawRadialGradient(glow, startCenter: center, startRadius: 0, endCenter: center, endRadius: h * 0.95, options: [])
    }

    if let icon = icon {
        let size = h * 0.42
        let rect = CGRect(x: (w - size) / 2.0, y: (h - size) / 2.0 + h * 0.06, width: size, height: size)
        let corner = size * 0.22
        let path = CGPath(roundedRect: rect, cornerWidth: corner, cornerHeight: corner, transform: nil)
        ctx.saveGState()
        ctx.addPath(path)
        ctx.clip()
        ctx.draw(icon, in: rect)
        ctx.restoreGState()
    }

    // Draw crisp centered title below icon via NSGraphicsContext
    let nsCtx = NSGraphicsContext(cgContext: ctx, flipped: false)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = nsCtx

    let titleFontSize = h * 0.075
    let titleAttrs: [NSAttributedString.Key: Any] = [
        .font: NSFont.systemFont(ofSize: titleFontSize, weight: .bold),
        .foregroundColor: NSColor(srgbRed: 0.95, green: 0.97, blue: 0.99, alpha: 1.0)
    ]
    let title = "云中TV · Apple TV" as NSString
    let titleSize = title.size(withAttributes: titleAttrs)
    title.draw(at: NSPoint(x: (w - titleSize.width) / 2.0, y: h * 0.16), withAttributes: titleAttrs)

    let subAttrs: [NSAttributedString.Key: Any] = [
        .font: NSFont.systemFont(ofSize: h * 0.032, weight: .medium),
        .foregroundColor: NSColor(srgbRed: 0.090, green: 0.812, blue: 0.592, alpha: 0.92)
    ]
    let sub = "tvOS 27 原生客户端 · 追番 · 影视 · 云端 IPTV" as NSString
    let subSize = sub.size(withAttributes: subAttrs)
    sub.draw(at: NSPoint(x: (w - subSize.width) / 2.0, y: h * 0.095), withAttributes: subAttrs)

    NSGraphicsContext.restoreGraphicsState()
    return ctx.makeImage()!
}

func writeImageStack(at stackURL: URL, sizes: [(scale: String, width: Int, height: Int)], icon: CGImage?) throws {
    let stackContents: [String: Any] = [
        "info": ["author": "xcode", "version": 1],
        "layers": [
            ["filename": "Front.imagestacklayer"],
            ["filename": "Back.imagestacklayer"]
        ]
    ]
    try writeJSON(stackContents, to: stackURL.appendingPathComponent("Contents.json"))

    for layerName in ["Front", "Back"] {
        let layerURL = stackURL.appendingPathComponent("\(layerName).imagestacklayer")
        try writeJSON(["info": ["author": "xcode", "version": 1]], to: layerURL.appendingPathComponent("Contents.json"))

        let imgSetURL = layerURL.appendingPathComponent("Content.imageset")
        var imagesMeta: [[String: Any]] = []
        for spec in sizes {
            let fileName = "\(layerName.lowercased())-\(spec.width)x\(spec.height).png"
            let img = layerName == "Back"
                ? renderBackLayer(width: spec.width, height: spec.height)
                : renderFrontLayer(width: spec.width, height: spec.height, icon: icon)
            try savePNG(img, to: imgSetURL.appendingPathComponent(fileName))
            imagesMeta.append([
                "filename": fileName,
                "idiom": "tv",
                "scale": spec.scale
            ])
        }
        try writeJSON([
            "images": imagesMeta,
            "info": ["author": "xcode", "version": 1]
        ], to: imgSetURL.appendingPathComponent("Contents.json"))
    }
}

func writeTopShelfSet(at setURL: URL, sizes: [(scale: String, width: Int, height: Int)], icon: CGImage?) throws {
    var imagesMeta: [[String: Any]] = []
    for spec in sizes {
        let fileName = "topshelf-\(spec.width)x\(spec.height).png"
        let img = renderTopShelf(width: spec.width, height: spec.height, icon: icon)
        try savePNG(img, to: setURL.appendingPathComponent(fileName))
        imagesMeta.append([
            "filename": fileName,
            "idiom": "tv",
            "scale": spec.scale
        ])
    }
    try writeJSON([
        "images": imagesMeta,
        "info": ["author": "xcode", "version": 1]
    ], to: setURL.appendingPathComponent("Contents.json"))
}

do {
    if fm.fileExists(atPath: assetsRoot.path) {
        try fm.removeItem(at: assetsRoot)
    }
    try ensureDir(assetsRoot)

    let icon = loadCGImage(at: sourceIconURL)
    if icon == nil {
        print("Warning: Could not load source icon at \(sourceIconURL.path), using obsidian placeholder.")
    }

    try writeJSON(["info": ["author": "xcode", "version": 1]], to: assetsRoot.appendingPathComponent("Contents.json"))

    let brandURL = assetsRoot.appendingPathComponent("App Icon & Top Shelf Image.brandassets")
    let brandContents: [String: Any] = [
        "assets": [
            [
                "filename": "App Icon - App Store.imagestack",
                "idiom": "tv",
                "role": "primary-app-icon",
                "size": "1280x768"
            ],
            [
                "filename": "App Icon.imagestack",
                "idiom": "tv",
                "role": "primary-app-icon",
                "size": "400x240"
            ],
            [
                "filename": "Top Shelf Image Wide.imageset",
                "idiom": "tv",
                "role": "top-shelf-image-wide",
                "size": "2320x720"
            ],
            [
                "filename": "Top Shelf Image.imageset",
                "idiom": "tv",
                "role": "top-shelf-image",
                "size": "1920x720"
            ]
        ],
        "info": ["author": "xcode", "version": 1]
    ]
    try writeJSON(brandContents, to: brandURL.appendingPathComponent("Contents.json"))

    try writeImageStack(
        at: brandURL.appendingPathComponent("App Icon.imagestack"),
        sizes: [
            ("1x", 400, 240),
            ("2x", 800, 480)
        ],
        icon: icon
    )

    try writeImageStack(
        at: brandURL.appendingPathComponent("App Icon - App Store.imagestack"),
        sizes: [
            ("1x", 1280, 768)
        ],
        icon: icon
    )

    try writeTopShelfSet(
        at: brandURL.appendingPathComponent("Top Shelf Image.imageset"),
        sizes: [
            ("1x", 1920, 720),
            ("2x", 3840, 1440)
        ],
        icon: icon
    )

    try writeTopShelfSet(
        at: brandURL.appendingPathComponent("Top Shelf Image Wide.imageset"),
        sizes: [
            ("1x", 2320, 720),
            ("2x", 4640, 1440)
        ],
        icon: icon
    )

    print("Generated tvOS Assets.xcassets at \(assetsRoot.path)")
} catch {
    fputs("Asset generation failed: \(error)\n", stderr)
    exit(1)
}
