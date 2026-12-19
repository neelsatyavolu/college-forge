import SwiftUI

/// A school's logo in a small square (the web's SchoolMark), falling back to initials while loading or when
/// there is none. Pass a site-relative path through `AppConfig.resolve(_:)` (or use `init(name:path:)`).
struct SchoolLogo: View {
    let name: String
    let url: URL?
    var size: CGFloat = 40
    /// Brand color for the initials, if known (catalog `colors.first`).
    var tint: Color?
    /// Decision views show logos that fill their square with colour edge to edge instead of padded on white.
    var bleedsFilledTiles = false

    @State private var loaded: UIImage?

    var body: some View {
        Group {
            if let image = loaded ?? url.flatMap({ LogoCache.shared.cached($0) }) {
                let bleed = bleedsFilledTiles && LogoTile.fillsSquare(image)
                Image(uiImage: image).resizable().scaledToFit().padding(bleed ? 0 : size * 0.08)
                    .background(bleed ? Color.clear : Color.white)
            } else {
                monogram
            }
        }
        .task(id: url) {
            loaded = nil
            guard let url else { return }
            let image = await LogoCache.shared.image(for: url)
            guard !Task.isCancelled else { return }
            withAnimation(.easeOut(duration: 0.2)) { loaded = image }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: Theme.Radius.small, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Theme.Radius.small, style: .continuous).strokeBorder(Theme.hairline, lineWidth: 0.5))
        .accessibilityHidden(true)
    }

    private var monogram: some View {
        ZStack {
            tint.map { $0.opacity(0.14) } ?? Theme.surface
            Text(Self.initials(for: name))
                .font(.custom(ForgeFonts.Face.sans.family, size: size * 0.32).weight(.semibold))
                .foregroundStyle(tint ?? Theme.muted)
                .minimumScaleFactor(0.5)
        }
    }

    /// "Massachusetts Institute of Technology" → "MI"; "UCLA" → "UC"; "Rice University" → "RU".
    static func initials(for name: String) -> String {
        let skip: Set<String> = ["of", "the", "at", "and", "&", "in"]
        let words = name.split(whereSeparator: { $0 == " " || $0 == "-" || $0 == "," })
            .map(String.init)
            .filter { !skip.contains($0.lowercased()) }
        if words.count == 1 { return String(words[0].prefix(2)).uppercased() }
        return words.prefix(2).compactMap(\.first).map(String.init).joined().uppercased()
    }
}

/// Whether a logo image is a solid coloured tile, like Case Western's blue square (web `fillsSquare`).
enum LogoTile {
    /// True when all four corners, sampled at 8×8, are opaque and not near-white.
    static func fillsSquare(_ image: UIImage) -> Bool {
        guard let cg = image.cgImage else { return false }
        let side = 8
        var px = [UInt8](repeating: 0, count: side * side * 4)
        let drew = px.withUnsafeMutableBytes { buffer -> Bool in
            guard let ctx = CGContext(
                data: buffer.baseAddress, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side * 4,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            ) else { return false }
            ctx.interpolationQuality = .medium
            ctx.draw(cg, in: CGRect(x: 0, y: 0, width: side, height: side))
            return true
        }
        guard drew else { return false }
        let corners = [0, side - 1, side * (side - 1), side * side - 1]
        return corners.allSatisfy { i in
            let (r, g, b, a) = (px[i * 4], px[i * 4 + 1], px[i * 4 + 2], px[i * 4 + 3])
            return a > 245 && min(r, g, b) < 235
        }
    }
}

extension SchoolLogo {
    /// Resolves a site-relative logo path against the configured server.
    init(name: String, path: String?, config: AppConfig, size: CGFloat = 40, tint: Color? = nil, bleedsFilledTiles: Bool = false) {
        self.init(name: name, url: config.resolve(path), size: size, tint: tint, bleedsFilledTiles: bleedsFilledTiles)
    }
}

#Preview {
    HStack(spacing: 12) {
        SchoolLogo(name: "Rice University", url: nil)
        SchoolLogo(name: "Massachusetts Institute of Technology", url: nil, size: 56, tint: .red)
        SchoolLogo(name: "UCLA", url: nil, size: 28)
    }
    .padding()
}
