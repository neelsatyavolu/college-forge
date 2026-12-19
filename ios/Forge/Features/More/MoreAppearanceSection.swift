import SwiftUI

/// Accent color (AccentPicker in public/hub/Settings.jsx). Like the web, the choice stays on this device; it isn't
/// saved to the workspace. Theme.accent reads the same key.
struct MoreAppearanceSection: View {
    @AppStorage(AccentChoice.storageKey) private var accent = AccentChoice.blue.rawValue

    var body: some View {
        Section {
            HStack(spacing: 0) {
                ForEach(AccentChoice.allCases) { choice in
                    MoreAccentSwatch(choice: choice, selected: accent == choice.rawValue) {
                        Haptics.tap()
                        accent = choice.rawValue
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            .padding(.vertical, Theme.Spacing.xxs)
        } header: {
            Text("Appearance")
        } footer: {
            Text("Accent color. Saved on this iPhone. Light and dark follow your iPhone's setting.")
        }
    }
}

private struct MoreAccentSwatch: View {
    let choice: AccentChoice
    let selected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: Theme.Spacing.xxs) {
                Circle()
                    .fill(choice.color)
                    .frame(width: 32, height: 32)
                    .overlay {
                        if selected {
                            Image(systemName: "checkmark").font(.forgeSans(.footnote).weight(.bold)).foregroundStyle(Theme.canvas)
                        }
                    }
                    .padding(3)
                    .overlay(Circle().strokeBorder(selected ? choice.color : .clear, lineWidth: 2))
                Text(choice.label).font(.forgeSans(.caption)).foregroundStyle(selected ? Theme.ink : Theme.muted)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(choice.label)
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
    }
}
