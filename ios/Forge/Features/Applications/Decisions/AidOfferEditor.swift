import SwiftUI

/// Enter, change or remove a school's aid offer from the Decision board (AidOfferEditor in
/// public/hub/DecisionBoard.jsx). Amounts are per year; the server checks them.
struct AidOfferEditor: View {
    let schoolId: String
    let schoolName: String
    let offer: AidOffer?
    /// Called after a save or removal went through.
    let onSaved: () -> Void

    @Environment(WorkspaceStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var draft: DecisionsAidOfferDraft
    @State private var busy = false
    @State private var error: APIError?

    init(schoolId: String, schoolName: String, offer: AidOffer?, onSaved: @escaping () -> Void) {
        self.schoolId = schoolId
        self.schoolName = schoolName
        self.offer = offer
        self.onSaved = onSaved
        _draft = State(initialValue: DecisionsAidOfferDraft(offer))
    }

    var body: some View {
        NavigationStack {
            ForgeList {
                Section {
                    amount("Cost of attendance per year", hint: "Tuition, housing, food and fees", text: $draft.costOfAttendance)
                    amount("Grants and scholarships per year", hint: "Money you don’t pay back", text: $draft.grants)
                    amount("Loans per year", hint: "Federal and school loans", text: $draft.loans)
                    amount("Work-study per year", hint: nil, text: $draft.workStudy)
                }
                Section {
                    TextField("Notes", text: $draft.notes, prompt: Text("Conditions, renewal rules"), axis: .vertical)
                        .lineLimit(2...6)
                        .onChange(of: draft.notes) { _, v in if v.count > 2000 { draft.notes = String(v.prefix(2000)) } }
                } header: {
                    SectionTitle("Notes")
                }
                if offer != nil {
                    Section {
                        Button("Remove", role: .destructive) { save(nil) }
                    }
                }
            }
            .disabled(busy)
            .forgeBar("Aid offer")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ForgeBarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ForgeBarItem(placement: .confirmationAction) {
                    if busy { ProgressView() } else { Button("Save offer") { save(draft.fields) } }
                }
            }
            .errorAlert($error)
        }
        .accessibilityLabel("Aid offer for \(schoolName)")
    }

    private func amount(_ label: String, hint: String?, text: Binding<String>) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.forge(.footnote, weight: .medium)).foregroundStyle(Theme.mute)
            TextField("$0", text: text)
                .keyboardType(.numbersAndPunctuation)
                .font(.forge(.body, weight: .medium)).monospacedDigit()
                .onChange(of: text.wrappedValue) { _, v in if v.count > 20 { text.wrappedValue = String(v.prefix(20)) } }
            if let hint { Text(hint).font(.forge(.caption)).foregroundStyle(Theme.mute) }
        }
    }

    private func save(_ fields: [String: String]?) {
        busy = true
        Task {
            defer { busy = false }
            do {
                try await store.saveAidOffer(fields, forApplication: schoolId)
                Haptics.success()
                onSaved()
                dismiss()
            } catch {
                self.error = APIError.wrap(error)
                Haptics.error()
            }
        }
    }
}
