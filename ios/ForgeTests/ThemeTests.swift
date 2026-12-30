import SwiftUI
import Testing
import UIKit
@testable import Forge

@MainActor
struct ThemeTests {
    @Test func bundledFacesAreRegistered() {
        for name in ["HankenGrotesk-Regular", "GeistMono-Regular"] {
            #expect(UIFont(name: name, size: 17) != nil, "\(name) is not registered (UIAppFonts)")
        }
    }

    @Test func uiKitFontsUseTheWebFaces() {
        #expect(ForgeFonts.uiFont(.sans, style: .body, weight: .regular).familyName == "Hanken Grotesk")
        #expect(ForgeFonts.uiFont(.mono, style: .body, weight: .regular).familyName == "Geist Mono")
    }

    /// The faces are variable fonts, so a heavier weight has to reach the wght axis: bold text sets wider.
    @Test func swiftUIWeightReachesVariableFonts() {
        func width(_ font: Font) -> CGFloat {
            let renderer = ImageRenderer(content: Text("Forge admissions 2027").font(font).fixedSize())
            return renderer.uiImage?.size.width ?? 0
        }
        #expect(width(.forge(.body, weight: .bold)) > width(.forge(.body, weight: .regular)))
        #expect(width(.forgeTitle(.title, weight: .bold)) > width(.forgeTitle(.title, weight: .regular)))
    }

    /// The marker's colors are DESIGN.md's, and every one keeps ink text readable on it.
    @Test func markerColorsMatchTheDesign() {
        let expected: [MarkerChoice: UInt32] = [
            .periwinkle: 0xC3CFFF, .blue: 0x94DCF7, .purple: 0xD2B9FF, .teal: 0x86E5CB, .rose: 0xFFB0CA, .amber: 0xFFC58A,
        ]
        #expect(MarkerChoice.allCases == [.periwinkle, .blue, .purple, .teal, .rose, .amber])
        for choice in MarkerChoice.allCases {
            #expect(choice.hex.light == expected[choice])
            #expect(contrast(UIColor(choice.color), UIColor(Theme.onMark), .light) >= 7)
            #expect(contrast(UIColor(choice.color), UIColor(Theme.onMark), .dark) >= 7)
        }
    }

    @Test func textTokensAreReadableInBothThemes() {
        for style in [UIUserInterfaceStyle.light, .dark] {
            for text in [Theme.ink, Theme.body, Theme.mute, Theme.good, Theme.warn, Theme.bad] {
                for ground in [Theme.canvas, Theme.plane] {
                    #expect(contrast(UIColor(text), UIColor(ground), style) >= 4.5)
                }
            }
        }
    }

    @Test func inkFillsKeepTheirTextReadable() {
        for style in [UIUserInterfaceStyle.light, .dark] {
            #expect(contrast(UIColor(Theme.onPrimary), UIColor(Theme.ink), style) >= 7)
        }
    }

    private func contrast(_ a: UIColor, _ b: UIColor, _ style: UIUserInterfaceStyle) -> Double {
        func luminance(_ color: UIColor) -> Double {
            var (r, g, b, alpha): (CGFloat, CGFloat, CGFloat, CGFloat) = (0, 0, 0, 0)
            color.resolvedColor(with: UITraitCollection(userInterfaceStyle: style)).getRed(&r, green: &g, blue: &b, alpha: &alpha)
            let linear = [r, g, b].map { c in c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }
            return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
        }
        let (x, y) = (luminance(a), luminance(b))
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }

    @Test func markerDefaultsToPeriwinkleAndKeepsAStoredChoice() {
        let key = MarkerChoice.storageKey
        let saved = UserDefaults.standard.string(forKey: key)
        defer { UserDefaults.standard.set(saved, forKey: key) }
        UserDefaults.standard.removeObject(forKey: key)
        #expect(MarkerChoice.current == .periwinkle)
        UserDefaults.standard.set("rose", forKey: key)
        #expect(MarkerChoice.current == .rose)
        // Yellow was the default once; a phone that saved it gets the new default.
        UserDefaults.standard.set("yellow", forKey: key)
        #expect(MarkerChoice.current == .periwinkle)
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
