import SwiftUI

/// The Decision board, pushed from Decisions: the student's priorities, the AI's picks side by side, then every
/// offer in order of fit. The student can ask for new picks and enter each school's aid offer.
struct DecisionBoardView: View {
    @Environment(WorkspaceStore.self) private var store
    @Environment(SessionModel.self) private var session
    @State private var model = DecisionBoardModel()
    @State private var running = false
    @State private var progress = ""
    @State private var pickError: String?
    @State private var editingAid: DecisionBoardResponse.School?

    private var board: DecisionBoardResponse? { model.board }

    var body: some View {
        List { content }
            .listStyle(.insetGrouped)
            .listSectionSpacing(.compact)
            .navigationTitle("Decision board")
            .navigationBarTitleDisplayMode(.inline)
            .forgeScreenBackground()
            .refreshable { await load() }
            .task(id: reloadKey) { await load() }
            .toolbar {
                if let board, board.schools.contains(where: \.pickable) {
                    ToolbarItem(placement: .primaryAction) {
                        Button(board.picks == nil ? "Get picks" : "Refresh") { Task { await getPicks() } }
                            .disabled(running)
                    }
                }
            }
            .sheet(item: $editingAid) { school in
                AidOfferEditor(schoolId: school.id, schoolName: school.name, offer: school.aidOffer) { Task { await load() } }
            }
            .alert("Couldn’t get picks", isPresented: Binding(get: { pickError != nil }, set: { if !$0 { pickError = nil } })) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(pickError ?? "")
            }
    }

    @ViewBuilder private var content: some View {
        if let board {
            if running {
                Section { Label(progress.isEmpty ? "Comparing your offers…" : progress, systemImage: "sparkles").foregroundStyle(Theme.muted) }
            }
            if board.schools.isEmpty {
                ContentUnavailableView("No offers yet", systemImage: "envelope.open", description: Text("When you record an admission, the school shows up here."))
                    .listRowBackground(Color.clear)
            }
            if let weights = model.weights, let priorities = board.priorities, board.schools.contains(where: \.pickable) {
                DecisionWeightsSection(priorities: priorities, weights: weights, defaults: board.defaults, failed: model.saveFailed) {
                    model.change($0, api: store.api)
                }
            }
            if let picks = board.picks { picksSection(picks, board: board) }
            schools(board.schools.filter(\.pickable), title: "Your offers", footer: judged(board), board: board)
            schools(board.schools.filter { !$0.pickable }, title: "Waitlisted and deferred", footer: "Shown here but never scored or picked.", board: board)
        } else if model.error != nil {
            ContentUnavailableView {
                Label("Couldn’t load the board", systemImage: "exclamationmark.triangle")
            } description: {
                Text("Check your connection and try again.")
            } actions: {
                Button("Try again") { Task { await load() } }
            }
            .listRowBackground(Color.clear)
        } else {
            ProgressView().frame(maxWidth: .infinity).listRowBackground(Color.clear)
        }
    }

    @ViewBuilder private func schools(_ schools: [DecisionBoardResponse.School], title: String, footer: String, board: DecisionBoardResponse) -> some View {
        if !schools.isEmpty {
            Section {
                ForEach(schools) { school in
                    DecisionBoardSchoolRow(school: school, priorities: board.priorities ?? [], config: store.config) { editingAid = school }
                }
            } header: {
                ApplicationsSectionHeader(title: title, count: schools.count, tone: nil)
            } footer: {
                Text(footer)
            }
        }
    }

    @ViewBuilder private func picksSection(_ picks: DecisionBoardResponse.Picks, board: DecisionBoardResponse) -> some View {
        Section {
            if board.stale {
                Label("Your priorities, offers or notes changed since these picks. Refresh them to include that.", systemImage: "clock.arrow.circlepath")
                    .font(.forgeSans(.footnote))
                    .foregroundStyle(Theme.coral)
            }
            ForEach(Array(picks.picks.enumerated()), id: \.element.appId) { index, pick in
                VStack(alignment: .leading, spacing: Theme.Spacing.xxs) {
                    Text("\(index + 1). \(name(pick.appId, in: board))").font(.forgeDisplay(.title3)).foregroundStyle(Theme.ink)
                    Text(pick.headline).font(.forgeSans(.subheadline).weight(.medium)).foregroundStyle(Theme.ink)
                    Text(pick.why).font(.forgeSans(.subheadline)).foregroundStyle(Theme.body)
                    if !pick.watchOut.isEmpty {
                        Text("Watch out: \(pick.watchOut)").font(.forgeSans(.footnote)).foregroundStyle(Theme.muted)
                    }
                }
                .padding(.vertical, Theme.Spacing.xxs)
                .accessibilityElement(children: .combine)
            }
            if !picks.summary.isEmpty {
                Text(picks.summary).font(.forgeSans(.subheadline)).foregroundStyle(Theme.ink)
            }
        } header: {
            ApplicationsSectionHeader(title: picks.picks.count > 1 ? "Your two best picks" : "Your best pick", count: nil, tone: nil)
        }
        if picks.picks.count == 2 {
            let a = name(picks.picks[0].appId, in: board), b = name(picks.picks[1].appId, in: board)
            Section {
                ForEach(Array(compareRows(picks, board: board).enumerated()), id: \.offset) { _, row in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(row.label).font(.forgeSans(.caption).weight(.semibold)).foregroundStyle(Theme.muted)
                        ViewThatFits(in: .horizontal) {
                            HStack(alignment: .top, spacing: Theme.Spacing.md) {
                                cell(a, row.a).frame(maxWidth: .infinity, alignment: .leading)
                                cell(b, row.b).frame(maxWidth: .infinity, alignment: .leading)
                            }
                            VStack(alignment: .leading, spacing: 4) { cell(a, row.a); cell(b, row.b) }
                        }
                    }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("\(row.label). \(a): \(row.a.isEmpty ? "none" : row.a). \(b): \(row.b.isEmpty ? "none" : row.b).")
                }
            } header: {
                ApplicationsSectionHeader(title: "Side by side", count: nil, tone: nil)
            }
        }
    }

    private func cell(_ school: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(school).font(.forgeSans(.caption2)).foregroundStyle(Theme.mutedSoft)
            Text(value.isEmpty ? "—" : value).font(.forgeSans(.subheadline)).foregroundStyle(Theme.body)
        }
    }

    private func compareRows(_ picks: DecisionBoardResponse.Picks, board: DecisionBoardResponse) -> [DecisionBoardResponse.Row] {
        let schools = picks.picks.map { p in board.schools.first { $0.id == p.appId } }
        guard let first = schools[0], let second = schools[1] else { return picks.rows }
        let switching: (DecisionBoardResponse.School) -> String = { $0.switch.map { "\($0.major): \($0.label)" }.joined(separator: "; ") }
        return picks.rows + [
            .init(label: "Forge rank", a: first.rankText, b: second.rankText),
            .init(label: "Yearly cost", a: first.costText, b: second.costText),
            .init(label: "Switching", a: switching(first), b: switching(second)),
        ]
    }

    private func judged(_ board: DecisionBoardResponse) -> String {
        (board.targets.isEmpty ? "" : "Judged for \(board.targets.joined(separator: ", ")). ") + "Only you see this."
    }

    private func name(_ id: String, in board: DecisionBoardResponse) -> String {
        board.schools.first { $0.id == id }?.name ?? "A school no longer on the board"
    }

    private var reloadKey: [String] {
        store.applications.map { "\($0.id)|\($0.status.rawValue)|\($0.notes)|\($0.aidOffer?.updatedAt ?? 0)" }
    }

    private func load() async { await model.load(api: store.api) }

    private func getPicks() async {
        running = true
        defer { running = false; progress = "" }
        let before = board?.picks?.madeAt
        guard let email = session.user?.email, !email.isEmpty else {
            pickError = "Sign in again to use your connected AI."
            return
        }
        do {
            let plan = try await store.api.decisionPlan()
            let ai = MoreAIClient(api: store.api, accountEmail: email)
            try await ai.decisionRunPicks(plan.step.prompt, provider: MoreAIPreferences.load().preferred) { message in
                await MainActor.run { progress = message }
            }
            try await model.reload(api: store.api)
            if board?.picks == nil || board?.picks?.madeAt == before {
                pickError = "The AI didn’t save picks. Picks need ChatGPT or Grok connected in More › AI."
            } else {
                Haptics.success()
            }
        } catch {
            let apiError = APIError.wrap(error)
            guard apiError != .cancelled else { return }
            pickError = apiError.localizedDescription
        }
    }
}
