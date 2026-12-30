import SwiftUI

/// Light or dark and the highlighter color (Appearance in public/hub/Settings.jsx). Like the web, the choices stay on this
/// device; they aren't saved to the workspace. Theme.mark reads the same key.
struct MoreAppearanceSection: View {
    @AppStorage(MarkerChoice.storageKey) private var marker = MarkerChoice.periwinkle.rawValue
    @AppStorage(AppearanceChoice.storageKey) private var appearance = AppearanceChoice.system

    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        Section {
            ForgeSegments(label: "Theme", selection: $appearance, options: AppearanceChoice.allCases.map { ($0, $0.label) })
                .forgeListControl()
            VStack(alignment: .leading, spacing: Theme.Spacing.sm) {
                Text("Highlighter color").font(.forge(.subheadline, weight: .medium)).foregroundStyle(Theme.ink)
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: typeSize.isAccessibilitySize ? 3 : 6), spacing: 10) {
                    ForEach(MarkerChoice.allCases) { choice in
                        MoreMarkerSwatch(choice: choice, selected: marker == choice.rawValue) {
                            Haptics.tap()
                            marker = choice.rawValue
                        }
                        .frame(maxWidth: .infinity)
                    }
                }
            }
            .padding(.vertical, Theme.Spacing.xxs)
        } header: {
            SectionTitle("Appearance")
        } footer: { SectionNote {
            Text("Theme and highlighter color are saved on this iPhone. Automatic follows your iPhone's light or dark setting.")
        } }
    }
}

private struct MoreMarkerSwatch: View {
    let choice: MarkerChoice
    let selected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 6) {
                RoundedRectangle(cornerRadius: 5, style: .continuous)
                    .fill(choice.color)
                    .frame(maxWidth: .infinity)
                    .frame(height: 30)
                    .overlay {
                        if selected {
                            Image(systemName: "checkmark").font(.forge(.footnote, weight: .bold)).foregroundStyle(Theme.onMark)
                        }
                    }
                Text(choice.label)
                    .font(.forge(.caption, weight: selected ? .semibold : .regular))
                    .foregroundStyle(selected ? Theme.ink : Theme.mute)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(choice.label)
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
    }
}
