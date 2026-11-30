import SwiftUI

/// One student's dashboard for a parent or counselor. The server already cut it to the student's chosen level;
/// sections it left out don't show. Parents only read; counselors can also leave and delete their own notes.
struct ParentDashboardView: View {
    let studentID: String
    @Environment(WorkspaceStore.self) private var store
    @State private var data: ParentDashboardData?
    @State private var error: APIError?

    var body: some View {
        Group {
            if let data {
                ParentDashboardList(data: data, config: store.config, studentID: studentID, update: { self.data = $0 })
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
            data = try await store.api.parentDashboard(id: studentID)
            error = nil
        } catch {
            self.error = APIError.wrap(error)
            data = nil
        }
    }
}

private struct ParentDashboardList: View {
    let data: ParentDashboardData
    let config: AppConfig
    let studentID: String
    let update: (ParentDashboardData) -> Void
    @State private var tab: ParentTab = .progress

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                    Text("\(data.firstName)’s applications")
                        .font(.forgeDisplay(.title))
                        .foregroundStyle(Theme.ink)
                    Text(intro)
                        .font(.subheadline)
                        .foregroundStyle(Theme.body)
                }
                .padding(.vertical, Theme.Spacing.xs)
            }

            if let notes = data.notes {
                CounselorNotesSection(notes: notes, essays: data.essays?.all ?? [], firstName: data.firstName, studentID: studentID, update: update)
            }

            if !apps.isEmpty {
                Section { ParentSummaryStrip(summary: ParentTabsLogic.summary(apps)) }
            }

            Section {
                ParentTabBar(tabs: ParentTabsLogic.tabs(for: data), selection: $tab)
                    .listRowInsets(EdgeInsets(top: 0, leading: Theme.Spacing.md, bottom: 0, trailing: Theme.Spacing.md))
                    .listRowBackground(Color.clear)
            }

            switch tab {
            case .progress: progressSection
            case .portals: ParentPortalsSections(apps: apps, extras: data.extras, name: data.firstName, config: config)
            case .decisions: ParentDecisionsSections(apps: apps, extras: data.extras, name: data.firstName)
            case .dates: ParentDatesSection(rows: ParentTabsLogic.dates(data))
            case .more: listAndAid
            case .profile: profileAndEssays
            }
        }
        .listStyle(.insetGrouped)
        .forgeScreenBackground()
        .onChange(of: ParentTabsLogic.tabs(for: data).map(\.tab)) { _, tabs in
            // A level lowered since: fall back to Progress rather than an empty tab.
            if !tabs.contains(tab) { tab = .progress }
        }
    }

    private var apps: [TrackedApplication] { data.progress.apps }

    @ViewBuilder private var progressSection: some View {
        Section {
            if apps.isEmpty {
                Text("No applications yet.").foregroundStyle(Theme.muted)
            }
            ForEach(apps) { app in
                ParentApplicationRow(app: app, logo: config.resolve(app.logo), odds: data.extras[app.id]?.odds, showsReasons: data.level == "full")
            }
        }
        if !data.progress.flags.isEmpty {
            Section("Needs attention") {
                ForEach(data.progress.flags) { Label($0.text, systemImage: "flag").foregroundStyle(Theme.ink) }
            }
        }
    }

    @ViewBuilder private var listAndAid: some View {
        if let colleges = data.colleges {
            Section("College list") {
                if colleges.isEmpty { Text("No colleges on the list yet.").foregroundStyle(Theme.muted) }
                ForEach(colleges) { college in
                    ForgeRow(title: college.name, subtitle: college.location) {
                        EmptyView()
                    } trailing: {
                        if let tier = college.tier, !tier.label.isEmpty {
                            Badge(text: tier == .safety ? "Likely" : tier.label, tone: tier.tone)
                        }
                    }
                }
            }
        }

        if let aid = data.financialAid {
            Section("Money and letters") {
                LabeledContent("FAFSA", value: aid.fafsaStatus.label)
                LabeledContent("CSS Profile", value: aid.cssStatus.label)
                ForEach(data.scholarships ?? []) { s in
                    LabeledContent { Text(s.status.label) } label: {
                        Text(s.name)
                        if let amount = s.amount, !amount.isEmpty { Text(amount) }
                    }
                }
                ForEach(data.recommendations ?? []) { r in
                    LabeledContent { Text(r.status.label) } label: {
                        Text("Letter: \(r.name)")
                        if let subject = r.subject, !subject.isEmpty { Text(subject) }
                    }
                }
            }
        }
    }

    @ViewBuilder private var profileAndEssays: some View {
        if let profile = data.profile, let applicant = data.applicant {
            Section("Profile") {
                LabeledContent("GPA (weighted)", value: applicant.gpaWeighted)
                LabeledContent("GPA (unweighted)", value: applicant.gpaUnweighted)
                LabeledContent("SAT", value: applicant.sat)
                if !profile.intended.isEmpty { LabeledContent("Intended major", value: profile.intended) }
                if !profile.hs.isEmpty { LabeledContent("High school", value: profile.hs) }
                ForEach(profile.activities.sorted { $0.rank < $1.rank }, id: \.rank) { activity in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(activity.name).font(.body.weight(.medium)).foregroundStyle(Theme.ink)
                        if let desc = activity.desc, !desc.isEmpty {
                            Text(desc).font(.subheadline).foregroundStyle(Theme.muted)
                        }
                    }
                }
            }
        }

        if let essays = data.essays {
            Section("Essays") {
                if essays.all.isEmpty { Text("No essays yet.").foregroundStyle(Theme.muted) }
                ForEach(essays.all) { essay in
                    let draft = data.essayDrafts[essay.id] ?? ""
                    NavigationLink {
                        ParentEssayView(essay: essay, draft: draft, notes: (data.notes ?? []).filter { $0.essayId == essay.id })
                    } label: {
                        ForgeRow(title: essay.label, subtitle: "\(essay.length(of: draft))/\(essay.limit) \(essay.unit)") { EmptyView() }
                    }
                }
            }
        }
    }

    private var intro: String {
        let cycle = data.student.cycle.isEmpty ? "" : "\(data.student.cycle) · "
        return "\(cycle)\(data.firstName) shares \(data.levelLabel): \(data.levelSummary). A decision shows here once \(data.firstName) has opened it."
    }
}

private struct ParentEssayView: View {
    let essay: Essay
    let draft: String
    var notes: [CounselorNote] = []

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Spacing.md) {
                Text(essay.prompt).font(.subheadline).foregroundStyle(Theme.muted)
                Text(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "No draft yet." : draft)
                    .font(.body)
                    .foregroundStyle(Theme.body)
                    .textSelection(.enabled)
                ForEach(notes) { note in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(note.author).font(.caption).foregroundStyle(Theme.muted)
                        Text(note.body).font(.subheadline).foregroundStyle(Theme.body)
                    }
                    .padding(.leading, Theme.Spacing.sm)
                    .overlay(alignment: .leading) { Rectangle().fill(Theme.hairline).frame(width: 2) }
                }
            }
            .padding(Theme.Spacing.md)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .navigationTitle(essay.label)
        .navigationBarTitleDisplayMode(.inline)
        .forgeScreenBackground()
    }
}

/// Counselors: leave the student a note, in general or on an essay they can see, and delete their own.
private struct CounselorNotesSection: View {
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
                    Text(caption(note)).font(.caption).foregroundStyle(Theme.muted)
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
        let essay = note.essayId.flatMap { id in essays.first { $0.id == id }?.label }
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
                            ForEach(essays) { Text($0.label).tag($0.id) }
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
