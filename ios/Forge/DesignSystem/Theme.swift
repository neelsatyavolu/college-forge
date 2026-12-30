import SwiftUI
import UIKit

/// Forge's look on iOS: "Highlight" (DESIGN.md). Cool white paper, navy ink, and one stroke of highlighter on the
/// thing that matters now. Every color has a light and a dark value; the names match public/styles.css.
enum Theme {
    // MARK: Planes

    /// The page.
    static let canvas = Color(light: 0xFFFFFF, dark: 0x10131F)
    /// Cards, wells, and fields on the page.
    static let plane = Color(light: 0xF4F5FA, dark: 0x191D2E)
    /// Pressed, selected, chips and progress tracks.
    static let raised = Color(light: 0xE7E9F3, dark: 0x272C42)
    /// Menus, dialogs and toasts.
    static let float = Color(light: 0xFFFFFF, dark: 0x20253A)

    // MARK: Text

    /// Titles, values, links and the primary button.
    static let ink = Color(light: 0x171C3A, dark: 0xF2F4FC)
    static let body = Color(light: 0x3B415C, dark: 0xCBD0E2)
    static let mute = Color(light: 0x5F6580, dark: 0x9BA2BB)
    /// Disabled things only.
    static let faint = Color(light: 0xA3A8BF, dark: 0x5B6284)

    /// Text and icons on a solid ink fill.
    static let onPrimary = Color(light: 0xFFFFFF, dark: 0x171C3A)

    // MARK: Lines

    static let line = Color(light: 0xE0E3EE, dark: 0x292E44)
    /// Checkbox outlines and link underlines.
    static let lineStrong = Color(light: 0xC4C9DC, dark: 0x474E6B)

    // MARK: The highlighter

    /// The one accent: the next thing, today, something unopened, "you", and matched text (DESIGN.md). Always a fill
    /// behind `onMark`, never a text color, a border or a button.
    static var mark: Color { MarkerChoice.current.color }
    static let onMark = Color(light: 0x171C3A, dark: 0x171C3A)

    // MARK: State, always beside a word

    static let good = Color(light: 0x1B7A4B, dark: 0x62C794)
    static let warn = Color(light: 0x8F5A00, dark: 0xE3B04B)
    static let bad = Color(light: 0xC0322B, dark: 0xF2887F)

    /// The scattergram's waitlist blue, as on the website: it has to stay apart from the admit green.
    static let waitlisted = Color(light: 0x5B7FD6, dark: 0x8EA7E8)

    // MARK: Layout

    enum Spacing {
        static let xxs: CGFloat = 4
        static let xs: CGFloat = 8
        static let sm: CGFloat = 12
        static let md: CGFloat = 16
        static let lg: CGFloat = 24
        static let xl: CGFloat = 32
        /// The space between the page's edge and its content.
        static let gutter: CGFloat = 20
    }

    /// One radius per kind of thing, growing with size.
    enum Radius {
        static let logo: CGFloat = 6
        static let control: CGFloat = 8
        static let well: CGFloat = 12
        static let card: CGFloat = 14
        static let sheet: CGFloat = 20
    }

    /// Opaque system bars in the app's face, for what UIKit still draws.
    @MainActor
    static func configureAppearance() {
        let bar = UINavigationBarAppearance()
        bar.configureWithOpaqueBackground()
        bar.backgroundColor = UIColor(canvas)
        bar.shadowColor = .clear
        let ink = UIColor(ink)
        bar.largeTitleTextAttributes = [.font: ForgeFonts.uiFont(.sans, style: .title1, weight: .semibold), .foregroundColor: ink]
        bar.titleTextAttributes = [.font: ForgeFonts.uiFont(.sans, style: .headline, weight: .semibold), .foregroundColor: ink]
        let proxy = UINavigationBar.appearance()
        proxy.standardAppearance = bar
        proxy.scrollEdgeAppearance = bar
        proxy.compactAppearance = bar
        UITextField.appearance(whenContainedInInstancesOf: [UISearchBar.self]).font = ForgeFonts.uiFont(.sans, style: .callout, weight: .regular)
    }
}

// MARK: Marker color

/// The highlighter colors in More, light enough for ink on top in both themes. The web keeps the choice per device
/// (localStorage "cf.accent"); iOS keeps it in UserDefaults under `storageKey`.
/// A stored color that is no longer offered, such as the old yellow, reads as periwinkle.
enum MarkerChoice: String, CaseIterable, Identifiable, Sendable {
    case periwinkle, blue, purple, teal, rose, amber

    static let storageKey = "forgeAccent"

    var id: String { rawValue }
    var label: String { rawValue.capitalized }

    static var current: MarkerChoice {
        UserDefaults.standard.string(forKey: storageKey).flatMap(MarkerChoice.init(rawValue:)) ?? .periwinkle
    }

    var hex: (light: UInt32, dark: UInt32) {
        switch self {
        case .periwinkle: (0xC3CFFF, 0xA9B9FF)
        case .blue: (0x94DCF7, 0x94DCF7)
        case .purple: (0xD2B9FF, 0xD2B9FF)
        case .teal: (0x86E5CB, 0x86E5CB)
        case .rose: (0xFFB0CA, 0xFFB0CA)
        case .amber: (0xFFC58A, 0xFFC58A)
        }
    }

    var color: Color { Color(light: hex.light, dark: hex.dark) }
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

/// Hanken Grotesk for everything; Geist Mono only for text someone copies letter by letter (links, tokens, codes).
/// Both are bundled in Resources/Fonts and follow Dynamic Type.
enum ForgeFonts {
    enum Face {
        case sans, mono
        var family: String {
            switch self {
            case .sans: "Hanken Grotesk"
            case .mono: "Geist Mono"
            }
        }
    }

    /// A UIKit font in `face` at the text style's current size (for UIKit appearance proxies).
    static func uiFont(_ face: Face, style: UIFont.TextStyle, weight: UIFont.Weight) -> UIFont {
        let base = baseSize(style)
        let descriptor = UIFontDescriptor(fontAttributes: [
            .family: face.family,
            .traits: [UIFontDescriptor.TraitKey.weight: weight],
        ])
        let font = UIFont(descriptor: descriptor, size: base)
        // An unregistered family falls back to a different one: use the system face instead.
        let resolved = font.familyName == face.family ? font : .systemFont(ofSize: base, weight: weight)
        return UIFontMetrics(forTextStyle: style).scaledFont(for: resolved)
    }

    private static func baseSize(_ style: UIFont.TextStyle) -> CGFloat {
        switch style {
        case .largeTitle: baseSize(Font.TextStyle.largeTitle)
        case .title1: baseSize(Font.TextStyle.title)
        case .title2: baseSize(Font.TextStyle.title2)
        case .title3: baseSize(Font.TextStyle.title3)
        case .callout: baseSize(Font.TextStyle.callout)
        case .subheadline: baseSize(Font.TextStyle.subheadline)
        case .footnote: baseSize(Font.TextStyle.footnote)
        case .caption1, .caption2: baseSize(Font.TextStyle.caption)
        default: baseSize(Font.TextStyle.body)
        }
    }

    /// Default point size of each text style at the Large Dynamic Type setting (DESIGN.md, Type).
    static func baseSize(_ style: Font.TextStyle) -> CGFloat {
        switch style {
        case .largeTitle: 28
        case .title: 26
        case .title2: 22
        case .title3: 19
        case .headline, .body: 16
        case .callout, .subheadline: 15
        case .footnote: 13
        case .caption, .caption2: 12
        @unknown default: 16
        }
    }

    static func font(_ face: Face, _ style: Font.TextStyle, weight: Font.Weight) -> Font {
        .custom(face.family, size: baseSize(style), relativeTo: style).weight(weight)
    }
}

extension Font {
    /// Interface text. Scales with Dynamic Type.
    static func forge(_ style: Font.TextStyle = .body, weight: Font.Weight = .regular) -> Font {
        ForgeFonts.font(.sans, style, weight: weight)
    }

    /// Screen, section and card titles.
    static func forgeTitle(_ style: Font.TextStyle = .title3, weight: Font.Weight = .semibold) -> Font {
        ForgeFonts.font(.sans, style, weight: weight)
    }

    /// Text someone copies letter by letter: links, tokens, recovery codes, forwarding addresses.
    static func forgeCode(_ style: Font.TextStyle = .footnote, weight: Font.Weight = .regular) -> Font {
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
