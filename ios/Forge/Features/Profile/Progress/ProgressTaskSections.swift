import SwiftUI

/// "Letters still missing" (web: LettersPanel.jsx LetterTasks). Asked and Sent update the recommender;
/// Dismiss hides a portal nudge on this device.
struct LetterTasksSection: View {
    @Environment(WorkspaceStore.self) private var store
    @Environment(Router.self) private var router
    /// Dismissed nudge ids as JSON, each prefixed with the workspace's draft key.
    @AppStorage("forge.letterNudgesHidden") private var hiddenJSON = "[]"
    @State private var busy: String?
    @State private var error: APIError?

    var body: some View {
        let hidden = hiddenIDs
        let tasks = ProgressTasks.letterTasks(store.workspace.recommendations, apps: store.applications, today: ForgeDates.today())
            .filter { $0.kind != .nudge || !hidden.contains(hiddenKey($0)) }
        if !tasks.isEmpty {
            Section {
                ForEach(tasks) { row($0) }
            } header: {
                HStack {
                    SectionTitle("Letters still missing").errorAlert($error, title: "Couldn't save")
                    Spacer()
                    Button("Recs & aid") {
                        router.selectedTab = .applications
                        router.applicationsPath.append(ApplicationsDestination.lettersAid)
                    }.buttonStyle(.forgeLink)
                    .font(.forge(.subheadline))
                    
                }
            }
        }
    }

    private func row(_ t: ProgressTasks.LetterTask) -> some View {
        HStack(spacing: Theme.Spacing.sm) {
            VStack(alignment: .leading, spacing: 2) {
                Text(t.text).foregroundStyle(Theme.ink)
                if !t.due.isEmpty {
                    Text((t.overdue ? "overdue · " : t.kind == .ask ? "ask by " : "due ") + ForgeDates.short(t.due))
                        .font(.forge(.footnote, weight: .regular)).monospacedDigit()
                        .foregroundStyle(t.overdue ? Theme.bad : Theme.mute)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            action(t)
        }
    }

    @ViewBuilder private func action(_ t: ProgressTasks.LetterTask) -> some View {
        switch t.kind {
        case .ask:
            button(t, title: "Asked") { $0.status = .asked; $0.askedAt = ForgeDates.today() }
        case .thank:
            button(t, title: "Sent") { $0.thankYouSent = true }
        case .nudge:
            Button("Dismiss") { dismiss(t) }
                .buttonStyle(.forgeLink)
                .font(.forge(.subheadline))
        }
    }

    private func button(_ t: ProgressTasks.LetterTask, title: String, change: @escaping (inout Recommendation) -> Void) -> some View {
        Button(busy == t.id ? "Saving…" : title) { save(t, change) }
            .buttonStyle(.forgeSmallQuiet)
            .disabled(busy != nil)
    }

    private func save(_ t: ProgressTasks.LetterTask, _ change: (inout Recommendation) -> Void) {
        guard var rec = store.workspace.recommendations.first(where: { $0.id == t.recId }) else { return }
        change(&rec)
        let row = rec
        busy = t.id
        Task {
            defer { busy = nil }
            do {
                try await store.patch(.with { $0.recommendation = row }) { ws in
                    if let i = ws.recommendations.firstIndex(where: { $0.id == row.id }) { ws.recommendations[i] = row }
                }
                Haptics.success()
            } catch {
                self.error = APIError.wrap(error)
                Haptics.error()
            }
        }
    }

    private func hiddenKey(_ t: ProgressTasks.LetterTask) -> String {
        "\(store.workspace.draftStorageKey):\(t.recId):\(t.appId ?? ""):\(t.due)"
    }

    private var hiddenIDs: Set<String> {
        Set((try? JSONDecoder().decode([String].self, from: Data(hiddenJSON.utf8))) ?? [])
    }

    private func dismiss(_ t: ProgressTasks.LetterTask) {
        let next = hiddenIDs.union([hiddenKey(t)]).sorted()
        if let data = try? JSONEncoder().encode(next) { hiddenJSON = String(decoding: data, as: UTF8.self) }
    }
}

/// "Interviews": coming up, and thank-you notes owed (web: InterestLog.jsx InterviewsAhead).
struct InterviewsAheadSection: View {
    @Environment(WorkspaceStore.self) private var store
    @Environment(Router.self) private var router

    var body: some View {
        let today = ForgeDates.today()
        let (ahead, owed) = ProgressTasks.interviews(store.applications, today: today)
        if !ahead.isEmpty || !owed.isEmpty {
            Section(header: SectionTitle("Interviews")) {
                if !ahead.isEmpty {
                    GroupLabel(text: "Coming up")
                    ForEach(ahead) { row($0, note: ForgeDates.relative($0.event.date)) }
                }
                if !owed.isEmpty {
                    GroupLabel(text: "Thank-you notes owed")
                    ForEach(owed) { row($0, note: "Interviewed; no thank-you sent yet") }
                }
            }
        }
    }

    private func row(_ r: ProgressTasks.Interview, note: String) -> some View {
        Button { router.openApplication(id: r.appId) } label: {
            HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.md) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(ForgeDates.short(r.event.date)).font(.forge(.subheadline, weight: .medium)).monospacedDigit()
                    let time = ProgressTasks.time(r.event.time)
                    if !time.isEmpty { Text(time).font(.forge(.caption, weight: .regular)).monospacedDigit().foregroundStyle(Theme.mute) }
                }
                .frame(minWidth: 64, alignment: .leading)
                VStack(alignment: .leading, spacing: 2) {
                    Text(r.school + ((r.event.who ?? "").isEmpty ? "" : " · \(r.event.who ?? "")")).foregroundStyle(Theme.ink)
                    Text(note).font(.forge(.footnote)).foregroundStyle(Theme.mute)
                }
            }
        }
        .tint(Theme.ink)
        .accessibilityElement(children: .combine)
    }
}

/// "Score sends": official SAT/ACT reports still to order (web: ProgressView.jsx).
struct ScoreSendsSection: View {
    @Environment(WorkspaceStore.self) private var store
    @Environment(Router.self) private var router

    var body: some View {
        let sends = ProgressTasks.scoreSends(store.applications)
        if !sends.isEmpty {
            Section {
                ForEach(sends) { app in
                    Button { router.openApplication(id: app.id) } label: {
                        HStack {
                            Text(app.name).foregroundStyle(Theme.ink)
                            Spacer()
                            if !app.deadline.isEmpty {
                                Text("application due \(ForgeDates.short(app.deadline))")
                                    .font(.forge(.footnote, weight: .regular)).monospacedDigit()
                                    .foregroundStyle(Theme.mute)
                            }
                        }
                    }
                    .tint(Theme.ink)
                }
            } header: {
                SectionTitle("Score sends · \(sends.count)")
            } footer: { SectionNote {
                Text("Official SAT/ACT reports to order from College Board or ACT. Record the date on each school once it's sent.")
            } }
        }
    }
}
