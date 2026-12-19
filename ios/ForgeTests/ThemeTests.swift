import SwiftUI
import Testing
import UIKit
@testable import Forge

@MainActor
struct ThemeTests {
    @Test func bundledFacesAreRegistered() {
        for name in ["Newsreader16pt-Regular", "Geist-Regular", "GeistMono-Regular"] {
            #expect(UIFont(name: name, size: 17) != nil, "\(name) is not registered (UIAppFonts)")
        }
    }

    @Test func uiKitFontsUseTheWebFaces() {
        #expect(ForgeFonts.uiFont(.serif, style: .headline, weight: .medium).familyName == "Newsreader 16pt")
        #expect(ForgeFonts.uiFont(.sans, style: .body, weight: .regular).familyName == "Geist")
        #expect(ForgeFonts.uiFont(.mono, style: .body, weight: .regular).familyName == "Geist Mono")
    }

    /// The faces are variable fonts, so a heavier weight has to reach the wght axis: bold text sets wider.
    @Test func swiftUIWeightReachesVariableFonts() {
        func width(_ font: Font) -> CGFloat {
            let renderer = ImageRenderer(content: Text("Forge admissions 2027").font(font).fixedSize())
            return renderer.uiImage?.size.width ?? 0
        }
        #expect(width(.forgeSans(.body, weight: .bold)) > width(.forgeSans(.body, weight: .regular)))
        #expect(width(.forgeDisplay(.title, weight: .bold)) > width(.forgeDisplay(.title, weight: .regular)))
    }

    @Test func accentMixMatchesCSSColorMix() {
        // color-mix(in srgb, #7035bd 12%, #fffdf8)
        #expect(AccentChoice.mix(0x7035BD, 0.12, into: 0xFFFDF8) == 0xEEE5F1)
        #expect(AccentChoice.mix(0x000000, 0, into: 0x123456) == 0x123456)
    }

    @Test func accentDefaultsToBlue() {
        let key = AccentChoice.storageKey
        let saved = UserDefaults.standard.string(forKey: key)
        defer { UserDefaults.standard.set(saved, forKey: key) }
        UserDefaults.standard.removeObject(forKey: key)
        #expect(AccentChoice.current == .blue)
        UserDefaults.standard.set("rose", forKey: key)
        #expect(AccentChoice.current == .rose)
        UserDefaults.standard.set("chartreuse", forKey: key)
        #expect(AccentChoice.current == .blue)
    }

    @Test func solidTilesBleedAndWhiteLogosDoNot() {
        func image(_ color: UIColor) -> UIImage {
            UIGraphicsImageRenderer(size: CGSize(width: 40, height: 40)).image { ctx in
                color.setFill()
                ctx.fill(CGRect(x: 0, y: 0, width: 40, height: 40))
            }
        }
        #expect(LogoTile.fillsSquare(image(UIColor(hex: 0x0A304E))))
        #expect(!LogoTile.fillsSquare(image(.white)))
        #expect(!LogoTile.fillsSquare(image(.clear)))
    }
}
