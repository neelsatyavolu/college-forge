import SwiftUI

/// A writing coach's view of one student (public/hub/CoachEssays.jsx): every essay with its draft, read-only,
/// and a comment box per essay. Comments show up beside that essay in the student's Essays tab.
struct ParentCoachEssaysView: View {
    let studentID: String
    @Environment(WorkspaceStore.self) private var store
    @State private var data: ParentCoachData?
    @State private var error: APIError?

    var body: some View {
        Group {
            if let data {
                ParentCoachEssayList(data: data, studentID: studentID) { self.data = $0 }
                    .refreshable { await load() }
            } else if let error {
                ErrorStateView(error: error) { await load() }
            } else {
                LoadingView(label: "Loading…")
            }
        }
        .task { await load() }
    }

    private func load() async {
        do {
            data = try await store.api.parentCoachEssays(id: studentID)
            error = nil
        } catch {
            if data == nil { self.error = APIError.wrap(error) }
        }
    }
}

private struct ParentCoachEssayList: View {
    let data: ParentCoachData
    let studentID: String
    let update: (ParentCoachData) -> Void

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                    Text("\(data.name)’s essays")
                        .font(.forgeDisplay(.title))
                        .foregroundStyle(Theme.ink)
                    Text(intro).font(.forgeSans(.subheadline)).foregroundStyle(Theme.body)
                }
                .padding(.vertical, Theme.Spacing.xs)
            }
            let groups = data.groups
            if groups.isEmpty {
                Section { Text("No essays yet.").foregroundStyle(Theme.muted) }
            }
            ForEach(groups) { group in
                Section("\(group.title) · \(group.items.count)") {
                    ForEach(group.items) { essay in
                        NavigationLink {
                            ParentCoachEssayDetail(essayID: essay.id, initial: data, studentID: studentID, update: update)
                        } label: {
                            row(essay)
                        }
                    }
                }
            }
        }
        .listStyle(.insetGrouped)
        .forgeScreenBackground()
    }

    private var intro: String {
        let cycle = data.student.cycle.isEmpty ? "" : "\(data.student.cycle) · "
        return "\(cycle)You’re \(data.name)’s writing coach. You see their essays and drafts, read-only, and your comments show up beside each essay in \(data.name)’s Forge."
    }

    private func row(_ essay: Essay) -> some View {
        let comments = data.comments(on: essay).count
        let meta = [
            "\(essay.length(of: data.draft(essay)))/\(essay.limit) \(essay.unit)",
            data.statusLabel(essay),
            comments == 0 ? "" : "\(comments) comment\(comments == 1 ? "" : "s")",
        ].filter { !$0.isEmpty }.joined(separator: " · ")
        return VStack(alignment: .leading, spacing: 2) {
            Text(essay.label).font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
            Text(meta).font(.forgeSans(.subheadline).monospacedDigit()).foregroundStyle(Theme.muted)
        }
        .padding(.vertical, 2)
    }
}

/// One essay: the prompt, the draft, this coach's comments and a box for a new one.
private struct ParentCoachEssayDetail: View {
    let essayID: String
    let studentID: String
    let update: (ParentCoachData) -> Void
    @Environment(WorkspaceStore.self) private var store
    @State private var data: ParentCoachData
    @State private var text = ""
    @State private var busy = false
    @State private var error: APIError?
    @State private var deleting: CounselorNote?

    /// The server counts UTF-16 units, like JavaScript's length.
    private static let limit = 4000

    init(essayID: String, initial: ParentCoachData, studentID: String, update: @escaping (ParentCoachData) -> Void) {
        self.essayID = essayID
        self.studentID = studentID
        self.update = update
        _data = State(initialValue: initial)
    }

    private var essay: Essay? { data.essays.all.first { $0.id == essayID } }
    private var trimmed: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        Group {
            if let essay {
                form(essay)
            } else {
                EmptyStateView(systemImage: "doc.text", title: "Essay not shared", message: "This essay isn’t shared with you anymore.")
            }
        }
        .navigationTitle(essay?.label ?? "Essay")
        .navigationBarTitleDisplayMode(.inline)
        .forgeScreenBackground()
        .errorAlert($error)
        .confirmationDialog("Delete this comment?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), titleVisibility: .visible) {
            Button("Delete", role: .destructive) {
                if let note = deleting { run { try await store.api.deleteCoachComment(studentID: studentID, noteID: note.id) } }
            }
        }
    }

    private func form(_ essay: Essay) -> some View {
        let draft = data.draft(essay)
        return List {
            Section {
                Text(essay.prompt).font(.forgeSans(.subheadline)).foregroundStyle(Theme.muted)
            } footer: {
                Text([("\(essay.length(of: draft))/\(essay.limit) \(essay.unit)"), data.statusLabel(essay)].filter { !$0.isEmpty }.joined(separator: " · "))
            }
            Section("Draft") {
                Text(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "No draft yet." : draft)
                    .foregroundStyle(Theme.body)
                    .textSelection(.enabled)
            }
            let comments = data.comments(on: essay)
            if !comments.isEmpty {
                Section("Your comments · \(comments.count)") {
                    ForEach(comments) { note in comment(note) }
                }
            }
            Section {
                TextField("Leave a comment for your student on this essay", text: $text, axis: .vertical)
                    .lineLimit(3...10)
                    .accessibilityLabel("Comment on \(essay.label)")
                Button {
                    run { try await store.api.postCoachComment(studentID: studentID, essayID: essay.id, body: trimmed) } after: { text = "" }
                } label: {
                    HStack {
                        Text(busy ? "Saving…" : "Post comment")
                        Spacer()
                        if busy { ProgressView() }
                    }
                }
                .disabled(busy || trimmed.isEmpty || trimmed.utf16.count > Self.limit)
            } footer: {
                if trimmed.utf16.count > Self.limit {
                    Text("Too long by \(trimmed.utf16.count - Self.limit) characters.").foregroundStyle(Theme.danger)
                }
            }
        }
        .listStyle(.insetGrouped)
    }

    private func comment(_ note: CounselorNote) -> some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xxs) {
            Text(note.body).foregroundStyle(Theme.body).textSelection(.enabled)
            Text(Date(milliseconds: note.createdAt).formatted(.dateTime.month(.abbreviated).day()))
                .font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
        }
        .padding(.vertical, 2)
        .swipeActions {
            Button("Delete", role: .destructive) { deleting = note }
        }
        .contextMenu {
            Button("Delete", systemImage: "trash", role: .destructive) { deleting = note }
        }
    }

    private func run(_ call: @escaping () async throws -> ParentCoachData, after: (() -> Void)? = nil) {
        busy = true
        Task {
            do {
                let next = try await call()
                data = next
                update(next)
                after?()
                Haptics.success()
            } catch {
                self.error = APIError.wrap(error)
                Haptics.error()
            }
            busy = false
        }
    }
}
