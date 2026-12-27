import SwiftUI

/// Picks the majors that count, for every college or for one. Nothing picked is a choice of its own (`noneLabel`).
struct RankingMajorsSheet: View {
    let title: String
    let note: String
    let noneLabel: String
    let majors: [ForgeRankingMajor]
    let selected: [String]
    let onSave: ([String]) async throws -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var picked: [String]?
    @State private var saving = false
    @State private var error: APIError?

    private var current: [String] { picked ?? selected }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: Theme.Spacing.md) {
                    Text(note).font(.forgeSans(.subheadline)).foregroundStyle(Theme.muted)
                    FlowLayout(spacing: Theme.Spacing.xs) {
                        chip(noneLabel, isOn: current.isEmpty) { picked = [] }
                        ForEach(majors) { major in
                            chip(major.label, isOn: current.contains(major.key)) { picked = toggled(major.key) }
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(Theme.Spacing.md)
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if saving { ProgressView() } else { Button("Save") { Task { await save() } } }
                }
            }
            .forgeScreenBackground()
            .errorAlert($error)
        }
        .interactiveDismissDisabled(saving)
        .presentationDragIndicator(.visible)
    }

    /// Kept in the list's own order, whatever order they were tapped in.
    private func toggled(_ key: String) -> [String] {
        let next = current.contains(key) ? current.filter { $0 != key } : current + [key]
        return majors.map(\.key).filter(next.contains)
    }

    private func chip(_ label: String, isOn: Bool, action: @escaping () -> Void) -> some View {
        Button {
            Haptics.selection()
            action()
        } label: {
            Text(label)
                .font(.forgeSans(.subheadline).weight(isOn ? .semibold : .regular))
                .padding(.horizontal, Theme.Spacing.sm)
                .padding(.vertical, 7)
                .foregroundStyle(isOn ? Theme.canvas : Theme.body)
                .background(isOn ? Theme.accent : Theme.fill, in: Capsule())
        }
        .buttonStyle(.plain)
        .disabled(saving)
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }

    private func save() async {
        saving = true
        defer { saving = false }
        do {
            try await onSave(current)
            Haptics.success()
            dismiss()
        } catch {
            let apiError = APIError.wrap(error)
            guard apiError != .cancelled else { return }
            self.error = apiError
            Haptics.error()
        }
    }
}
