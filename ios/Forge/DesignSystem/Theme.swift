import SwiftUI
import UIKit

/// Forge's look on iOS, taken from the web hub's live theme (public/hub/quad.css): warm paper and navy ink by
/// day, deep navy by night, one accent the student picks (blue by default) for actions and links.
/// Every color adapts to dark mode.
enum Theme {
    // MARK: Surfaces and text

    /// Page background (--canvas).
    static let canvas = Color(light: 0xFAF7EF, dark: 0x101727)
    /// Grouped sections and sidebars (--surface-soft).
    static let surface = Color(light: 0xF4F1E9, dark: 0x172135)
    /// Cards on the canvas (--surface-card).
    static let card = Color(light: 0xFFFDF8, dark: 0x1E2B42)
    /// Pressed or selected fills (--surface-cream-strong).
    static let fill = Color(light: 0xEAE7DF, dark: 0x263650)
    static let hairline = Color(light: 0xD5D5CF, dark: 0x354157)

    static let ink = Color(light: 0x192239, dark: 0xF7F5EF)
    static let body = Color(light: 0x333E53, dark: 0xD6DEEE)
    static let muted = Color(light: 0x606777, dark: 0xABB8D0)
    static let mutedSoft = Color(light: 0x666E7D, dark: 0xA0ACC3)

    // MARK: Accents

    /// Actions, links, selection (--workspace-accent), in the accent the student chose in More.
    static var accent: Color { AccentChoice.current.color }
    /// Tinted fills behind accent text (--workspace-accent-soft).
    static var accentSoft: Color { AccentChoice.current.softColor }
    /// The web folds its old coral into the accent, so "needs you now" uses the accent too.
    static var coral: Color { accent }
    static let teal = Color(light: 0x006E65, dark: 0x68D9C6)
    /// Warnings (--warning).
    static let amber = Color(light: 0x8D5B0B, dark: 0xFFC373)
    static let success = Color(light: 0x21704C, dark: 0x6FCE85)
    static let danger = Color(light: 0xB43A3A, dark: 0xF08A8A)

    // MARK: Layout

    enum Spacing {
        static let xxs: CGFloat = 4
        static let xs: CGFloat = 8
        static let sm: CGFloat = 12
        static let md: CGFloat = 16
        static let lg: CGFloat = 24
        static let xl: CGFloat = 32
    }

    /// The web's squared-off corners (--radius-sm/md/lg).
    enum Radius {
        static let small: CGFloat = 4
        static let medium: CGFloat = 5
        static let large: CGFloat = 6
    }

    /// Navigation bar titles in Newsreader, like the web's headings.
    @MainActor
    static func configureAppearance() {
        let appearance = UINavigationBar.appearance()
        appearance.largeTitleTextAttributes = [.font: ForgeFonts.uiFont(.serif, style: .largeTitle, weight: .medium)]
        appearance.titleTextAttributes = [.font: ForgeFonts.uiFont(.serif, style: .headline, weight: .medium)]
    }
}

// MARK: Accent

/// The five accents the web's Settings offers. The web keeps the choice per device (localStorage
/// "cf.accent"); iOS keeps it in UserDefaults under `storageKey`.
enum AccentChoice: String, CaseIterable, Identifiable, Sendable {
    case blue, purple, teal, rose, amber

    static let storageKey = "forgeAccent"

    var id: String { rawValue }
    var label: String { rawValue.capitalized }

    static var current: AccentChoice {
        UserDefaults.standard.string(forKey: storageKey).flatMap(AccentChoice.init(rawValue:)) ?? .blue
    }

    /// --day-ink / --night-ink.
    var hex: (day: UInt32, night: UInt32) {
        switch self {
        case .blue: (0x164AB9, 0x94BAFF)
        case .purple: (0x7035BD, 0xC5A6FF)
        case .teal: (0x006E65, 0x68D9C6)
        case .rose: (0xAD245B, 0xFFA0BC)
        case .amber: (0x945100, 0xFFC373)
        }
    }

    var color: Color { Color(light: hex.day, dark: hex.night) }

    /// Blue has hand-picked soft fills; the others mix 12% of the accent into the card, as the web does.
    var softColor: Color {
        if self == .blue { return Color(light: 0xE7EDFA, dark: 0x1E3256) }
        return Color(
            light: Self.mix(hex.day, 0.12, into: 0xFFFDF8),
            dark: Self.mix(hex.night, 0.12, into: 0x1E2B42)
        )
    }

    /// `color-mix(in srgb, top share%, bottom)`.
    static func mix(_ top: UInt32, _ share: Double, into bottom: UInt32) -> UInt32 {
        func channel(_ shift: UInt32) -> UInt32 {
            let a = Double((top >> shift) & 0xFF), b = Double((bottom >> shift) & 0xFF)
            return UInt32((a * share + b * (1 - share)).rounded()) << shift
        }
        return channel(16) | channel(8) | channel(0)
    }
}

// MARK: Light and dark

/// Light, dark or the iPhone's own setting. The web keeps its choice per device too (localStorage "cf.theme").
enum AppearanceChoice: String, CaseIterable, Identifiable, Sendable {
    case system, light, dark

    static let storageKey = "forgeAppearance"

    var id: String { rawValue }
    var label: String { self == .system ? "Automatic" : rawValue.capitalized }

    /// Nil follows the iPhone.
    var colorScheme: ColorScheme? {
        switch self {
        case .system: nil
        case .light: .light
        case .dark: .dark
        }
    }
}

// MARK: Typography

/// The web's three faces, bundled in Resources/Fonts: Newsreader for headings, Geist for interface text,
/// Geist Mono for numbers and labels. Sizes follow Dynamic Type.
enum ForgeFonts {
    enum Face {
        case serif, sans, mono
        var family: String {
            switch self {
            case .serif: "Newsreader 16pt"
            case .sans: "Geist"
            case .mono: "Geist Mono"
            }
        }
    }

    /// A UIKit font in `face` at the text style's current size (for UIKit appearance proxies).
    static func uiFont(_ face: Face, style: UIFont.TextStyle, weight: UIFont.Weight) -> UIFont {
        let size = UIFont.preferredFont(forTextStyle: style).pointSize
        let descriptor = UIFontDescriptor(fontAttributes: [
            .family: face.family,
            .traits: [UIFontDescriptor.TraitKey.weight: weight],
        ])
        let font = UIFont(descriptor: descriptor, size: size)
        // An unregistered family falls back to a different one: use the system face instead.
        guard font.familyName == face.family else { return .systemFont(ofSize: size, weight: weight) }
        return font
    }

    /// Default point size of each text style at the Large Dynamic Type setting.
    static func baseSize(_ style: Font.TextStyle) -> CGFloat {
        switch style {
        case .largeTitle: 34
        case .title: 28
        case .title2: 22
        case .title3: 20
        case .headline, .body: 17
        case .callout: 16
        case .subheadline: 15
        case .footnote: 13
        case .caption: 12
        case .caption2: 11
        @unknown default: 17
        }
    }

    static func font(_ face: Face, _ style: Font.TextStyle, weight: Font.Weight) -> Font {
        .custom(face.family, size: baseSize(style), relativeTo: style).weight(weight)
    }
}

extension Font {
    /// Serif display text for screen and card titles (Newsreader). Scales with Dynamic Type.
    static func forgeDisplay(_ style: Font.TextStyle = .largeTitle, weight: Font.Weight = .medium) -> Font {
        ForgeFonts.font(.serif, style, weight: weight)
    }

    /// Interface text (Geist). Scales with Dynamic Type.
    static func forgeSans(_ style: Font.TextStyle = .body, weight: Font.Weight = .regular) -> Font {
        ForgeFonts.font(.sans, style, weight: weight)
    }

    /// Small label above a section ("DUE THIS WEEK"), in Geist Mono like the web's eyebrows.
    static let forgeEyebrow = ForgeFonts.font(.mono, .caption2, weight: .medium)

    /// Numbers that line up in columns (Geist Mono).
    static func forgeNumber(_ style: Font.TextStyle = .body, weight: Font.Weight = .medium) -> Font {
        ForgeFonts.font(.mono, style, weight: weight)
    }
}

// MARK: Colors

extension Color {
    /// A color that switches with the interface style. Hex is 0xRRGGBB.
    init(light: UInt32, dark: UInt32) {
        self.init(uiColor: UIColor { traits in
            UIColor(hex: traits.userInterfaceStyle == .dark ? dark : light)
        })
    }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(
            red: CGFloat((hex >> 16) & 0xFF) / 255,
            green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255,
            alpha: 1
        )
    }

    /// Parses "#RRGGBB" (catalog brand colors). Nil for anything else.
    convenience init?(css: String) {
        var s = css.trimmingCharacters(in: .whitespaces)
        if s.hasPrefix("#") { s.removeFirst() }
        guard s.count == 6, let value = UInt32(s, radix: 16) else { return nil }
        self.init(hex: value)
    }
}
