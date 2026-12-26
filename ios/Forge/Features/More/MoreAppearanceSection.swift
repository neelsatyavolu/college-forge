import SwiftUI

/// Light or dark and the accent color (Appearance in public/hub/Settings.jsx). Like the web, the choices stay on this
/// device; they aren't saved to the workspace. Theme.accent reads the same key.
struct MoreAppearanceSection: View {
    @AppStorage(AccentChoice.storageKey) private var accent = AccentChoice.blue.rawValue
    @AppStorage(AppearanceChoice.storageKey) private var appearance = AppearanceChoice.system

    var body: some View {
        Section {
            Picker("Theme", selection: $appearance) {
                ForEach(AppearanceChoice.allCases) { Text($0.label).tag($0) }
            }
            .pickerStyle(.segmented)
            .onChange(of: appearance) { Haptics.selection() }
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
            Text("Theme and accent color are saved on this iPhone. Automatic follows your iPhone's light or dark setting.")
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
