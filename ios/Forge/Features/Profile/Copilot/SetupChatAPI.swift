import Foundation

/// A research request the server wants run for one school (lib/research-plan.ts `ResearchStep`).
struct SetupResearchStep: Decodable, Hashable, Sendable {
    var slug: String
    var name: String
    var prompt: String
}

/// How far a school's research got, read from the workspace's colleges.
struct SetupResearchState: Hashable, Sendable {
    var slug: String
    var name: String
    var complete: Bool
    var needsReview: Bool
    var facts: Int
    /// The college's chosen round (its `deadline` field, e.g. "ED I").
    var round = ""
}

/// One school's recommended round in the early plan (`UiStrategy.rounds`).
struct SetupRound: Decodable, Hashable, Sendable {
    var school: String
    var round: String
    var deadline: String?
}

/// The early plan saved in the interview, with every school's round.
struct SetupSavedStrategy: Hashable, Sendable {
    var strategy: InterviewStrategy
    var rounds: [SetupRound]
    var confirmed: Bool
}

/// Interview and research details the app's `Workspace` model doesn't carry (`InterviewState` in lib/store.ts),
/// read on their own: the follow-up mode, the saved draft list and early plan, planned rounds and the
/// grading scale.
struct SetupSnapshot: Hashable, Sendable {
    /// "revisit" for the follow-up after setup.
    var mode: String?
    var listDraft: [InterviewSchool] = []
    var edIdea: InterviewEdIdea?
    /// School name → the round the AI plans there (`UiSchool.round`).
    var listRounds: [String: String] = [:]
    var strategy: SetupSavedStrategy?
    var gpaScale: String?
    var research: [SetupResearchState] = []

    var isRevisit: Bool { mode == "revisit" }
}

/// A draft-list school with the round the app's `InterviewSchool` leaves out.
struct SetupDraftSchool: Decodable, Sendable {
    var school: InterviewSchool
    var round: String?

    init(from decoder: any Decoder) throws {
        school = try InterviewSchool(from: decoder)
        let c = try decoder.container(keyedBy: CodingKeys.self)
        round = c.optionalString(.round)
    }

    private enum CodingKeys: String, CodingKey { case round }
}

/// `strategy` with its rounds and whether it was confirmed.
struct SetupStrategyBody: Decodable, Sendable {
    var saved: SetupSavedStrategy

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        saved = SetupSavedStrategy(strategy: try InterviewStrategy(from: decoder), rounds: c.array(.rounds), confirmed: c.bool(.confirmed))
    }

    private enum CodingKeys: String, CodingKey { case rounds, confirmed }
}

/// One step of the timeline build (lib/build-plan.ts `BuildStep`).
struct SetupBuildStep: Decodable, Hashable, Sendable {
    var label: String
    var prompt: String
}

struct SetupBuildPlan: Decodable, Sendable {
    var schools: [SetupBuildStep]?
    var rounds: SetupBuildStep?
    var milestones: SetupBuildStep?
}

/// Calls the setup chat makes besides `/api/ai/chat`.
extension APIClient {
    /// POST /api/ai/research-plan. "start" copies curated research and lists the steps; "attempt" counts one.
    func setupResearchSteps(action: String, slug: String? = nil) async throws -> [SetupResearchStep] {
        struct Reply: Decodable {
            var steps: [Lossy<SetupResearchStep>]?
            var error: String?
        }
        var body: [String: JSONValue] = ["action": .string(action)]
        if let slug { body["slug"] = .string(slug) }
        let reply = try await post("/api/ai/research-plan", body: body, as: Reply.self)
        if let error = reply.error, !error.isEmpty { throw APIError.server(status: 400, message: error) }
        return (reply.steps ?? []).compactMap(\.value)
    }

    /// GET /api/ai/build-plan: the round and milestone requests that finish setup.
    func setupBuildPlan() async throws -> SetupBuildPlan {
        try await get("/api/ai/build-plan")
    }

    /// Research progress per school. The app's `College` model doesn't carry research, so this reads it alone.
    func setupResearchStates() async throws -> [SetupResearchState] {
        try await setupSnapshot().research
    }

    /// GET /api/workspace, read for what `Workspace` leaves out (see `SetupSnapshot`).
    func setupSnapshot() async throws -> SetupSnapshot {
        let raw: SetupSnapshotBody = try await get("/api/workspace")
        return raw.snapshot
    }

    /// PATCH /api/workspace with a raw body, for fields `WorkspacePatch` doesn't model (the quick-start form).
    func setupPatch(_ body: [String: JSONValue]) async throws {
        _ = try await patch("/api/workspace", body: body, as: DataEnvelope<Workspace>.self)
    }
}

extension MoreAIClient {
    /// Streams one `/api/ai/chat` request with the student's provider choice, calling `onEvent` for each event.
    /// Throws on an error event or a stream that ends before `done`.
    @MainActor
    func setupStream(_ messages: [ChatTurn], mode: String?, onEvent: (SetupChatEvent) -> Void) async throws {
        let prefs = MoreAIPreferences.load()
        let provider = prefs.preferred.flatMap { $0.canConnect ? $0 : nil }
        var model: String?
        if let provider, let s = try? await status() { model = prefs.model(for: provider, in: s) }
        let bytes = try await chat(messages, provider: provider, model: model, mode: mode)
        var failure: String?
        var finished = false
        for try await line in bytes.lines {
            guard let event = SetupChatEvent.parse(line) else { continue }
            if case .error(let message) = event { failure = message }
            if case .done = event { finished = true }
            onEvent(event)
        }
        if let failure { throw MoreChatError(failure) }
        if !finished { throw MoreChatError("The connection ended before the reply finished.") }
    }
}

/// The parts of `GET /api/workspace` that `SetupSnapshot` reads. Anything unreadable is left out.
struct SetupSnapshotBody: Decodable, Sendable {
    var snapshot: SetupSnapshot

    private struct Entry: Decodable {
        struct Research: Decodable {
            var complete: Bool?
            var needsReview: Bool?
            var facts: [JSONValue]?
        }
        var slug: String
        var name: String?
        var short: String?
        var deadline: String?
        var research: Research?
    }

    private struct Interview: Decodable {
        var mode: String?
        var listDraft: [Lossy<SetupDraftSchool>]?
        var edIdea: Lossy<InterviewEdIdea>?
        var strategy: Lossy<SetupStrategyBody>?
    }

    private struct Onboarding: Decodable { var interview: Lossy<Interview>? }
    private struct Applicant: Decodable { var gpaScale: String? }

    private enum CodingKeys: String, CodingKey { case colleges, onboarding, applicant }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let colleges: [Entry] = c.array(.colleges)
        let iv = c.optional(Onboarding.self, .onboarding)?.interview?.value
        let draft = (iv?.listDraft ?? []).compactMap(\.value)
        var snap = SetupSnapshot()
        snap.mode = iv?.mode
        snap.listDraft = draft.map(\.school)
        snap.listRounds = Dictionary(draft.compactMap { d in d.round.flatMap { $0.isEmpty ? nil : (d.school.name, $0) } }, uniquingKeysWith: { a, _ in a })
        snap.edIdea = iv?.edIdea?.value
        snap.strategy = iv?.strategy?.value?.saved
        snap.gpaScale = c.optional(Applicant.self, .applicant)?.gpaScale
        snap.research = colleges.map { e in
            SetupResearchState(
                slug: e.slug,
                name: (e.short?.isEmpty == false ? e.short : e.name) ?? e.slug,
                complete: e.research?.complete == true,
                needsReview: e.research?.needsReview == true,
                facts: e.research?.facts?.count ?? 0,
                round: e.deadline ?? ""
            )
        }
        snapshot = snap
    }
}
