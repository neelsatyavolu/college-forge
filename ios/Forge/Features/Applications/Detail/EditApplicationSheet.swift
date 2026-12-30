import SwiftUI

/// Edits the fields the web's details form has: round, dates, portal link, notes (and the name).
struct EditApplicationSheet: View {
    let app: TrackedApplication
    @Environment(WorkspaceStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var draft: ApplicationDraft
    @State private var saving = false
    @State private var error: APIError?

    init(app: TrackedApplication) {
        self.app = app
        _draft = State(initialValue: ApplicationDraft(app))
    }

    private var edit: ApplicationEdit? { draft.edit(from: app) }

    var body: some View {
        NavigationStack {
            ForgeList {
                Section(header: SectionTitle("School")) {
                    TextField("Name", text: $draft.name)
                        .textInputAutocapitalization(.words)
                }
                Section(header: SectionTitle("Round and dates")) {
                    Picker("Round", selection: $draft.round) {
                        ForEach(ApplicationRound.all) { round in
                            Text(round == .none && app.roundFromPortal ? "From portal (\(app.round.short))" : round.label).tag(round)
                        }
                    }
                    OptionalDateRow(title: "Deadline", date: $draft.deadline)
                    OptionalDateRow(title: "Submitted", date: $draft.submittedAt)
                    OptionalDateRow(title: "Decision date", date: $draft.decisionDate, hint: estimateHint)
                }
                Section {
                    TextField("https://", text: $draft.portalUrl)
                        .keyboardType(.URL)
                        .textContentType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                } header: {
                    SectionTitle("Portal link")
                } footer: { SectionNote {
                    if app.portalFromEmail {
                        Text("This link came from a forwarded email. Check it goes to the school, then edit and save it before opening it or saving a login.")
                    }
                } }
                Section {
                    TextField("Interview notes, what to send, anything else", text: $draft.notes, axis: .vertical)
                        .lineLimit(4...12)
                } header: {
                    SectionTitle("Notes")
                } footer: { SectionNote {
                    if draft.notes.count > ApplicationDraft.notesLimit - 200 {
                        Text("\(draft.notes.count) of \(ApplicationDraft.notesLimit) characters")
                            .foregroundStyle(draft.notes.count > ApplicationDraft.notesLimit ? Theme.bad : Theme.mute)
                    }
                } }
                Section(header: SectionTitle("Decision note")) {
                    DecisionNoteField(school: app.name, text: $draft.decisionNote)
                }
                if let message = draft.validationError, edit != nil {
                    Section { Text(message).foregroundStyle(Theme.bad) }
                }
            }
            .forgeBar("Edit application")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ForgeBarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ForgeBarItem(placement: .confirmationAction) {
                    if saving {
                        ProgressView()
                    } else {
                        Button("Save", action: save).disabled(edit == nil || draft.validationError != nil)
                    }
                }
            }
            .interactiveDismissDisabled(edit != nil)
            .errorAlert($error)
        }
    }

    private var estimateHint: String? {
        guard let date = app.expectedDecision, date.estimated else { return nil }
        return "Last year: \(ForgeDates.short(date.date))"
    }

    private func save() {
        guard let edit else { return dismiss() }
        saving = true
        Task {
            defer { saving = false }
            do {
                try await store.updateApplication(id: app.id, edit)
                Haptics.success()
                dismiss()
            } catch {
                self.error = APIError.wrap(error)
                Haptics.error()
            }
        }
    }
}
