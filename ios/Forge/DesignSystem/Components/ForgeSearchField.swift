import SwiftUI

/// The app's search box: a well with a magnifier and a clear button.
struct ForgeSearchField: View {
    @Binding var text: String
    let prompt: String
    @FocusState private var focused: Bool

    var body: some View {
        HStack(spacing: Theme.Spacing.xs) {
            Image(systemName: "magnifyingglass")
                .font(.forge(.subheadline, weight: .medium))
                .foregroundStyle(Theme.mute)
                .accessibilityHidden(true)
            TextField(prompt, text: $text, prompt: Text(prompt).foregroundStyle(Theme.mute))
                .font(.forge())
                .foregroundStyle(Theme.ink)
                .focused($focused)
                .submitLabel(.search)
                .autocorrectionDisabled()
                .textInputAutocapitalization(.never)
                .accessibilityLabel(prompt)
                .accessibilityAddTraits(.isSearchField)
            if !text.isEmpty {
                Button { text = "" } label: {
                    Image(systemName: "xmark")
                        .font(.forge(.footnote, weight: .semibold))
                        .foregroundStyle(Theme.mute)
                        .contentShape(Rectangle().inset(by: -14))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Clear search")
            }
        }
        .forgeField()
        .contentShape(Rectangle())
        .onTapGesture { focused = true }
    }
}

extension View {
    /// Pins a search box above this screen's list.
    func forgeSearch(text: Binding<String>, prompt: String) -> some View {
        safeAreaInset(edge: .top, spacing: 0) {
            ForgeSearchField(text: text, prompt: prompt)
                .padding(.horizontal, Theme.Spacing.gutter)
                .padding(.top, Theme.Spacing.xxs)
                .padding(.bottom, Theme.Spacing.xs)
                .background(Theme.canvas)
        }
    }
}
