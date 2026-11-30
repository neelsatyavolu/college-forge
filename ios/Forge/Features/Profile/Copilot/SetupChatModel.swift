import Foundation
import Observation

/// One message in the setup chat. `board` marks where the research board sits in the thread.
struct SetupChatTurn: Identifiable, Hashable, Sendable {
    let id = UUID()
    var role: String
    var content: String
    var ui: InterviewUI?
    var board = false
}

/// One school on the research board. `round` is the round chosen for it (ED I, EA, RD…).
struct SetupResearchCard: Identifiable, Hashable, Sendable {
    var slug: String
    var name: String
    var stage: String
    var facts: Int
    var note = ""
    var round = ""
    var id: String { slug }
}

/// The answer whose turn failed. "Try again" resends `text`, or reruns the step when `rerun` is set;
/// "Edit answer first" moves `text` into the answer box.
struct SetupRetry: Hashable, Sendable {
    var text: String
    var rerun: SetupChatModel.Step?
}

/// The onboarding interview: the student's own AI asks questions (tiles come from its tool calls), proposes
/// a list, researches each school (on Forge's server, so it keeps going after the app closes), recommends
/// an ED/EA plan, then builds the timeline. With `revisit` it's the open-ended follow-up after setup.
/// Progress lives in the workspace, so closing the app resumes. Port of public/hub/OnboardingChat.jsx.
@MainActor
@Observable
final class SetupChatModel {
    enum Step: Hashable, Sendable { case confirmStrategy }

    /// nil while checking, then whether ChatGPT or Grok is connected.
    private(set) var aiConnected: Bool?
    var turns: [SetupChatTurn] = []
    var busy = false
    var status = ""
    var cards: [SetupResearchCard] = []
    private(set) var finished = false
    /// Interview details the app's `Workspace` doesn't carry (mode, draft list, early plan, rounds).
    private(set) var snapshot: SetupSnapshot?
    var error: String?
    var retry: SetupRetry?
    /// The answer box, here so "Edit answer first" can fill it.
    var draft = ""

    @ObservationIgnored let store: WorkspaceStore
    @ObservationIgnored let ai: MoreAIClient
    @ObservationIgnored let research: SetupResearchRunClient
    @ObservationIgnored let revisit: Bool
    @ObservationIgnored private var started = false
    /// Set when the screen closes: following the server's research stops (the research itself doesn't).
    @ObservationIgnored private(set) var stopped = false
    @ObservationIgnored var researchQueue: [SetupResearchStep] = []
    @ObservationIgnored var researchRunning: Set<String> = []
    @ObservationIgnored var researchFailed: Set<String> = []

    init(store: WorkspaceStore, ai: MoreAIClient, accountEmail: String, revisit: Bool = false) {
        self.store = store
        self.ai = ai
        self.research = SetupResearchRunClient(ai: ai, accountEmail: accountEmail)
        self.revisit = revisit
        turns = Self.turns(from: store.workspace.onboarding.interview)
    }

    var interview: OnboardingInterview? { store.workspace.onboarding.interview }
    var phase: String { interview?.phase ?? "interview" }
    var section: String { interview?.section ?? "basics" }
    var isRevisit: Bool { snapshot?.isRevisit ?? revisit }
    /// A follow-up that ended without a list change waits for the student to go back.
    var revisitDone: Bool { isRevisit && phase == "done" && !busy }
    var composerLocked: Bool { busy || phase == "research" || phase == "plan" || revisitDone }

    /// Turns shown in the thread: messages Forge sent for the student are hidden.
    var shownTurns: [SetupChatTurn] {
        turns.filter { !($0.role == "user" && SetupChat.hidden.contains($0.content)) }
    }

    /// The turn whose tiles can still be answered: the last shown one, if it's the AI's.
    var liveTurnID: UUID? {
        guard phase != "research", let last = shownTurns.last, last.role == "assistant", last.ui != nil else { return nil }
        return last.id
    }

    private var liveUI: InterviewUI? {
        guard let id = liveTurnID else { return nil }
        return turns.first { $0.id == id }?.ui
    }

    /// The quick-start form is the live question, so the answer box steps aside.
    var formLive: Bool {
        if case .question(let q)? = liveUI { return q.kind == "intake" }
        return false
    }

    /// The saved draft list, shown again when the AI answered a list question in words.
    var standingList: [InterviewSchool]? {
        guard phase == "list", !busy, let draft = snapshot?.listDraft, !draft.isEmpty else { return nil }
        switch liveUI {
        case .list?, .question?: return nil
        default: return draft
        }
    }

    /// The saved early plan, shown again when the last reply has no buttons to confirm it.
    var standingStrategy: SetupSavedStrategy? {
        guard phase == "strategy", !busy, let saved = snapshot?.strategy else { return nil }
        switch liveUI {
        case .strategy?, .question?: return nil
        default: return saved
        }
    }

    static func turns(from interview: OnboardingInterview?) -> [SetupChatTurn] {
        (interview?.transcript ?? []).map { SetupChatTurn(role: $0.role, content: $0.content, ui: $0.ui) }
    }

    // MARK: Start

    func checkAI() async {
        do {
            let s = try await ai.status()
            aiConnected = s.codexConnected || s.grokConnected
        } catch {
            aiConnected = false
            self.error = APIError.wrap(error).message
        }
    }

    /// Starts or resumes the interview once the AI is connected.
    func startIfReady() async {
        guard aiConnected == true, !started else { return }
        started = true
        do {
            await reloadSnapshot()
            if SetupChat.startsFresh(revisit: revisit, saved: interview.map { ($0.phase, snapshot?.mode) }) {
                try await store.postAction("start-interview", fields: revisit ? ["mode": .string("revisit")] : [:])
                turns = []
                await reloadSnapshot()
            }
            switch phase {
            case "research": await runResearch()
            case "plan": await runPlan()
            default:
                if interview?.transcript.isEmpty ?? true { await send(revisit ? SetupChat.revisitKickoff : SetupChat.kickoff) }
            }
        } catch {
            started = false
            self.error = APIError.wrap(error).message
        }
    }

    /// The screen closed.
    func stop() {
        stopped = true
    }

    /// Refreshes the workspace and the interview details read alongside it.
    func reload() async {
        await store.refresh()
        await reloadSnapshot()
    }

    private func reloadSnapshot() async {
        if let next = try? await store.api.setupSnapshot() { snapshot = next }
    }

    // MARK: Sending

    /// Sends one student message and streams the reply. Returns true when the reply arrived.
    @discardableResult
    func send(_ raw: String) async -> Bool {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !busy, !text.isEmpty else { return false }
        error = nil
        retry = nil
        busy = true
        status = "Thinking…"
        let before = turns
        let history = before + [SetupChatTurn(role: "user", content: text)]
        turns = history + [SetupChatTurn(role: "assistant", content: "")]
        var shownUI: InterviewUI?
        do {
            let request = history.suffix(SetupChat.historyLimit).map {
                MoreAIClient.ChatTurn(role: $0.role, content: $0.content.isEmpty ? "(shown as tiles)" : $0.content)
            }
            try await stream(Array(request), mode: "onboarding") { [weak self] event in
                guard let self else { return }
                switch event {
                case .status(let message): status = message
                case .delta(let chunk): updateReply { $0.content += chunk }
                default:
                    if let ui = event.ui {
                        shownUI = ui
                        updateReply { $0.ui = ui }
                    }
                }
            }
            await reload()
            busy = false
            status = ""
            // The interview is done but the AI ended its turn without a list: ask for it once.
            if let iv = interview, iv.phase == "list", iv.listDraftCount == 0, !Self.isList(shownUI), text != SetupChat.showList {
                return await send(SetupChat.showList)
            }
            return true
        } catch {
            // Put the thread back as it was, so the last question keeps its tiles, and keep the answer so
            // "Try again" resends exactly it (or the student edits it first).
            self.error = Self.message(error)
            turns = before
            retry = SetupRetry(text: text)
            // A tile may have saved to the profile before the AI failed; fresh data keeps its next save from conflicting.
            await reload()
        }
        busy = false
        status = ""
        return false
    }

    private func updateReply(_ change: (inout SetupChatTurn) -> Void) {
        guard let i = turns.indices.last, turns[i].role == "assistant" else { return }
        change(&turns[i])
    }

    private static func isList(_ ui: InterviewUI?) -> Bool {
        if case .list = ui { return true }
        return false
    }

    func stream(_ messages: [MoreAIClient.ChatTurn], mode: String?, onEvent: (SetupChatEvent) -> Void) async throws {
        try await ai.setupStream(messages, mode: mode, onEvent: onEvent)
    }

    static func message(_ error: any Error) -> String {
        (error as? MoreChatError)?.message ?? APIError.wrap(error).message
    }

    /// Moves the failed answer into the answer box.
    func editRetry() {
        guard let retry else { return }
        draft = retry.text
        self.retry = nil
        error = nil
    }

    // MARK: List

    func approve(keep: [String], drop: [String]) async {
        guard !busy else { return }
        busy = true
        error = nil
        retry = nil
        do {
            try await store.postAction("apply-list", fields: [
                "keep": .array(keep.map(JSONValue.string)), "drop": .array(drop.map(JSONValue.string)),
            ])
            turns += [
                SetupChatTurn(role: "user", content: "Let's research these \(keep.count) schools."),
                SetupChatTurn(role: "assistant", content: "", board: true),
            ]
            await reload()
            busy = false
            await runResearch()
        } catch {
            self.error = Self.message(error)
            busy = false
        }
    }

    func revise(note: String, dropped: [String]) async {
        await send(SetupChat.reviseMessage(note, dropped: dropped))
    }

    // MARK: Plan

    /// After the student confirms the strategy: save it, then build rounds and the timeline.
    func confirmStrategy() async {
        guard await send(SetupChat.confirm) else {
            retry = SetupRetry(text: SetupChat.confirm, rerun: .confirmStrategy)
            return
        }
        do {
            try await store.postAction("set-interview-phase", fields: ["phase": .string("plan"), "strategyConfirmed": .bool(true)])
        } catch {
            self.error = Self.message(error)
            retry = SetupRetry(text: SetupChat.confirm, rerun: .confirmStrategy)
            return
        }
        await runPlan()
    }

    /// Looks up missing deadlines and essay prompts (three schools at a time; one failing doesn't stop the
    /// rest), then sets rounds and builds the timeline, then finishes setup.
    func runPlan() async {
        busy = true
        error = nil
        do {
            let plan = try await store.api.setupBuildPlan()
            lookupQueue = plan.schools ?? []
            lookupTotal = lookupQueue.count
            lookupDone = 0
            async let a: Void = lookupWorker()
            async let b: Void = lookupWorker()
            async let c: Void = lookupWorker()
            _ = await (a, b, c)
            if let rounds = plan.rounds {
                status = "Setting your application rounds…"
                try await stream([.init(role: "user", content: rounds.prompt)], mode: nil) { _ in }
            }
            if let milestones = plan.milestones {
                status = "Building your timeline…"
                try await stream([.init(role: "user", content: milestones.prompt)], mode: nil) { _ in }
            }
            try await store.postAction("finish-onboarding")
            await store.refreshApplications()
            finished = true
        } catch {
            self.error = Self.message(error)
        }
        busy = false
        status = ""
    }

    @ObservationIgnored private var lookupQueue: [SetupBuildStep] = []
    @ObservationIgnored private var lookupTotal = 0
    @ObservationIgnored private var lookupDone = 0

    /// Takes schools off the lookup queue until it's empty.
    private func lookupWorker() async {
        while !lookupQueue.isEmpty {
            let step = lookupQueue.removeFirst()
            status = SetupChat.lookupStatus(done: lookupDone, total: lookupTotal, label: step.label)
            // The hub's Rebuild retries a school that fails here.
            try? await stream([.init(role: "user", content: step.prompt)], mode: nil) { _ in }
            lookupDone += 1
        }
    }

    /// What "Try again" does for the current phase.
    func tryAgain() async {
        switch phase {
        case "research": await runResearch()
        case "plan": await runPlan()
        default:
            guard let retry else { error = nil; return }
            switch retry.rerun {
            case .confirmStrategy?: await confirmStrategy()
            case nil: await send(retry.text)
            }
        }
    }
}
