import SwiftUI

/// The optional aid questions that sharpen the estimate (AidDetailsForm in AidEstimate.jsx). Saves all twelve at once;
/// a skipped question clears its saved answer.
struct AidDetailsForm: View {
    let saved: [String: String]
    let why: [String: String]
    let onSave: (AidDetailsDraft) async -> Bool
    @Environment(\.dismiss) private var dismiss
    @State private var draft: AidDetailsDraft
    @State private var saving = false

    init(saved: [String: String], why: [String: String], onSave: @escaping (AidDetailsDraft) async -> Bool) {
        self.saved = saved
        self.why = why
        self.onSave = onSave
        _draft = State(initialValue: AidDetailsDraft(saved: saved))
    }

    var body: some View {
        NavigationStack {
            ForgeList {
                Section {
                    Text("Every question is optional; skip any you don't know. These stay in your workspace: parents, counselors and share links don't see them. Never enter a Social Security number or FSA ID here.")
                        .font(.forge(.subheadline)).foregroundStyle(Theme.body)
                }
                ForEach(AidDetailField.all) { field in
                    Section {
                        input(for: field)
                    } footer: { SectionNote {
                        if let line = why[field.key] { Text(line) }
                    } }
                }
                if let problem = draft.problem {
                    Section { Text(problem).foregroundStyle(Theme.bad) }
                }
            }
            .disabled(saving)
            .forgeBar("Aid details")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ForgeBarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ForgeBarItem(placement: .confirmationAction) {
                    Button(saving ? "Saving…" : "Save") { save() }
                        .disabled(saving || !draft.isDirty(comparedTo: saved) || draft.problem != nil)
                }
            }
        }
    }

    @ViewBuilder
    private func input(for field: AidDetailField) -> some View {
        switch field.kind {
        case .number:
            HStack(spacing: Theme.Spacing.sm) {
                Text(field.label).fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                TextField(field.key == "parentAgi" ? "e.g. 85000" : "Skip", text: $draft[field.key])
                    .keyboardType(.numberPad)
                    .textFieldStyle(.plain)
                    .multilineTextAlignment(.trailing)
                    .font(.forge(weight: .medium)).monospacedDigit()
                    .frame(width: 96)
                    .accessibilityLabel(field.label)
            }
        case .choice(let options):
            Picker(field.label, selection: $draft[field.key]) {
                Text("Skip").tag("")
                ForEach(options, id: \.value) { Text($0.label).tag($0.value) }
            }
        }
    }

    private func save() {
        saving = true
        Task {
            if await onSave(draft) { dismiss() }
            saving = false
        }
    }
}
