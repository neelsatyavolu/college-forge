import SwiftUI

/// Counselors: leave the student a note, in general or on an essay they can see, and delete their own.
struct CounselorNotesSection: View {
    let notes: [CounselorNote]
    let essays: [Essay]
    let firstName: String
    let studentID: String
    let update: (ParentDashboardData) -> Void
    @Environment(WorkspaceStore.self) private var store
    @State private var writing = false
    @State private var busy = false
    @State private var error: APIError?

    var body: some View {
        Section {
            Button {
                writing = true
            } label: {
                HStack {
                    Label("Leave \(firstName) a note", systemImage: "square.and.pencil")
                    Spacer()
                    if busy { ProgressView() }
                }
            }
            .disabled(busy)
            ForEach(notes) { note in
                VStack(alignment: .leading, spacing: 4) {
                    Text(caption(note)).font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
                    Text(note.body).foregroundStyle(Theme.body)
                }
                .padding(.vertical, 2)
                .swipeActions {
                    if note.mine { Button("Delete", role: .destructive) { run { try await store.api.deleteCounselorNote(studentID: studentID, noteID: note.id) } } }
                }
            }
        } header: {
            Text("Notes")
        } footer: {
            Text("\(firstName) sees your notes in Forge. Swipe to delete one you wrote.")
        }
        .sheet(isPresented: $writing) {
            CounselorNoteSheet(firstName: firstName, essays: essays) { body, essayID in
                // The sheet keeps the draft until the server has it.
                let saved = try await store.api.leaveCounselorNote(studentID: studentID, body: body, essayID: essayID)
                update(saved)
                Haptics.success()
            }
            .presentationDetents([.medium, .large])
        }
        .errorAlert($error)
    }

    private func caption(_ note: CounselorNote) -> String {
        let date = Date(milliseconds: note.createdAt).formatted(date: .abbreviated, time: .omitted)
        let essay = note.essayId.flatMap { id in essays.first { $0.id == id }.map(ParentLevelSections.title) }
        return [note.author, date, essay].compactMap { $0 }.joined(separator: " · ")
    }

    private func run(_ call: @escaping () async throws -> ParentDashboardData) {
        busy = true
        Task {
            do {
                update(try await call())
                Haptics.success()
            } catch {
                self.error = APIError.wrap(error)
                Haptics.error()
            }
            busy = false
        }
    }
}

private struct CounselorNoteSheet: View {
    let firstName: String
    let essays: [Essay]
    let send: (String, String?) async throws -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var essayID = ""
    @State private var sending = false
    @State private var error: APIError?

    /// The server counts UTF-16 units, like JavaScript's length.
    private static let limit = 4000

    private var trimmed: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextEditor(text: $text)
                        .frame(minHeight: 140)
                } footer: {
                    let used = trimmed.utf16.count
                    Text(used > Self.limit ? "Too long by \(used - Self.limit) characters." : "\(firstName) sees it in Forge.")
                        .foregroundStyle(used > Self.limit ? Theme.danger : Theme.muted)
                }
                if !essays.isEmpty {
                    Section {
                        Picker("About", selection: $essayID) {
                            Text("General note").tag("")
                            ForEach(essays) { Text(ParentLevelSections.title($0)).tag($0.id) }
                        }
                    }
                }
            }
            .navigationTitle("Note for \(firstName)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if sending {
                        ProgressView()
                    } else {
                        Button("Send") { Task { await submit() } }
                            .disabled(trimmed.isEmpty || trimmed.utf16.count > Self.limit)
                    }
                }
            }
            .interactiveDismissDisabled(sending || !trimmed.isEmpty)
            .errorAlert($error)
        }
    }

    private func submit() async {
        sending = true
        defer { sending = false }
        do {
            try await send(trimmed, essayID.isEmpty ? nil : essayID)
            dismiss()
        } catch {
            self.error = APIError.wrap(error)
            Haptics.error()
        }
    }
}
