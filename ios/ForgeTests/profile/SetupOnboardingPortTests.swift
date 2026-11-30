import Foundation
import Testing
@testable import Forge

@Suite("Setup chat: quick-start form, grading scale and drafts")
struct SetupIntakePortTests {
    private func string(_ v: JSONValue?) -> String? {
        if case .string(let s)? = v { return s }
        return nil
    }

    private func applicant(_ built: SetupIntakeForm.Built) -> [String: JSONValue] {
        if case .object(let o)? = built.patch["applicant"] { return o }
        return [:]
    }

    @Test func fourPointScaleSavesGPAsDirectly() {
        var f = SetupIntakeForm()
        f.gpaScale = "4.0"
        f.gpaUnweighted = "3.85"
        f.gpa10 = "3.9"
        let built = f.build()
        let a = applicant(built)
        #expect(string(a["gpaScale"]) == "4.0")
        #expect(string(a["gpaUnweighted"]) == "3.85")
        #expect(a["gpaByYear"] != nil)
        #expect(built.said.contains("Grading scale: 4.0"))
        #expect(!built.said.contains { $0.hasPrefix("GPA as my school reports it") })
        #expect(!built.blanks.contains("GPA"))
    }

    @Test func otherScalesGoToTheAIAsTyped() {
        var f = SetupIntakeForm()
        f.gpaScale = "4.33"
        f.gpaUnweighted = "4.05"
        f.gpa11 = "4.1"
        let built = f.build()
        let a = applicant(built)
        #expect(string(a["gpaScale"]) == "4.33")
        #expect(a["gpaUnweighted"] == nil)
        #expect(a["gpaByYear"] == nil)
        let raw = built.said.first { $0.hasPrefix("GPA as my school reports it") }
        #expect(raw == "GPA as my school reports it (4.33 (A+ above 4.0) scale): unweighted 4.05, 11th grade 4.1. Please convert to 4.0 unweighted before saving.")
        #expect(!built.blanks.contains("GPA"))
    }

    @Test func unknownAndOtherScalesAskTheStudent() {
        var f = SetupIntakeForm()
        f.gpaUnweighted = "92"
        #expect(f.build().said.contains { $0.contains("(scale not given; please ask me): unweighted 92") })
        f.gpaScale = "other"
        let built = f.build()
        #expect(applicant(built)["gpaScale"] == nil)
        #expect(built.said.contains { $0.contains("(a different scale; please ask me which)") })
        f.gpaScale = ""
        #expect(applicant(f.build())["gpaScale"] == nil)
    }

    @Test func weightedGPAUnderSixIsSavedOnAnyScale() {
        var f = SetupIntakeForm()
        f.gpaScale = "100-point"
        f.gpaWeighted = "4.5"
        let built = f.build()
        #expect(string(applicant(built)["gpaWeighted"]) == "4.5")
        #expect(!built.said.contains { $0.hasPrefix("GPA as my school reports it") })
    }

    @Test func scaleIsPrefilledFromTheWorkspace() {
        #expect(SetupIntakeForm(workspace: .empty, gpaScale: "4.33").gpaScale == "4.33")
        #expect(SetupIntakeForm(workspace: .empty, gpaScale: "5.0").gpaScale == "other")
        #expect(SetupIntakeForm(workspace: .empty, gpaScale: nil).gpaScale == nil)
    }

    @Test func budgetNotSureReadsPlainly() {
        var f = SetupIntakeForm()
        f.budget = "unsure"
        #expect(f.build().said.contains("Budget: not sure"))
    }

    @Test func savedMessageLeadsWithUploads() {
        var f = SetupIntakeForm()
        f.name = "Test Student"
        let built = f.build()
        let both = built.message(files: ["transcript.pdf", "resume.md"])
        #expect(both.hasPrefix("I uploaded transcript.pdf, resume.md. They have my grades"))
        #expect(both.contains("fill in what you can.\n\nI filled in the quick start:\n- Name: Test Student"))
        let onlyFiles = SetupIntakeForm().build().message(files: ["a.pdf"])
        #expect(!onlyFiles.contains("quick start"))
        #expect(built.message == built.message(files: []))
        #expect(built.message.hasPrefix("I filled in the quick start:"))
    }

    @Test func draftsRoundTripPerWorkspace() throws {
        let defaults = try #require(UserDefaults(suiteName: "setup-intake-draft-tests"))
        defer { defaults.removePersistentDomain(forName: "setup-intake-draft-tests") }
        var f = SetupIntakeForm()
        f.hs = "Example High"
        f.gpaScale = "4.33"
        let draft = SetupIntakeDraft(form: f, files: [SetupAttachedFile(name: "t.pdf", slot: "grades")])
        draft.save("ws-a", defaults: defaults)
        #expect(SetupIntakeDraft.load("ws-a", defaults: defaults) == draft)
        #expect(SetupIntakeDraft.load("ws-b", defaults: defaults) == nil)
        SetupIntakeDraft.clear("ws-a", defaults: defaults)
        #expect(SetupIntakeDraft.load("ws-a", defaults: defaults) == nil)
        #expect(SetupIntakeDraft.key("") == "forge.setup.intake-draft.local")
    }

    @Test func attachedFilesStayWithTheirBox() {
        var files = SetupIntakeDraft.adding(["t.pdf"], slot: "grades", to: [])
        files = SetupIntakeDraft.adding(["resume.pdf", "t.pdf"], slot: "activities", to: files)
        #expect(files == [SetupAttachedFile(name: "resume.pdf", slot: "activities"), SetupAttachedFile(name: "t.pdf", slot: "activities")])
        #expect(SetupIntakeDraft.title(slot: "grades", files: files, fallback: "Or upload") == "Or upload")
        #expect(SetupIntakeDraft.title(slot: "activities", files: files, fallback: "x") == "Attached resume.pdf, t.pdf. Add more?")
    }
}

@Suite("Setup chat: rich text")
struct SetupRichTests {
    private func links(_ s: AttributedString) -> [(text: String, url: URL)] {
        s.runs.compactMap { run in run.link.map { (String(s[run.range].characters), $0) } }
    }

    @Test func boldAndWebLinksRender() {
        let out = SetupRich.render("**3.49 unweighted** see [Example ED II](https://apply.example.edu/ed)")
        #expect(String(out.characters) == "3.49 unweighted see Example ED II")
        #expect(out.runs.contains { $0.inlinePresentationIntent?.contains(.stronglyEmphasized) == true })
        #expect(links(out).map(\.text) == ["Example ED II"])
    }

    @Test func otherSchemesStayText() {
        let out = SetupRich.render("[tap](javascript:alert(1)) and [mail](mailto:a@example.com)")
        #expect(links(out).isEmpty)
    }

    @Test func bareAddressesShowTheSiteName() {
        let out = SetupRich.render("Deadlines: https://www.admissions.example.edu/dates. Done")
        #expect(String(out.characters) == "Deadlines: admissions.example.edu. Done")
        #expect(links(out).first?.url.absoluteString == "https://www.admissions.example.edu/dates")
    }

    @Test func listsBecomeBullets() {
        let out = SetupRich.render("Plan:\n- Apply ED\n* Write essays")
        #expect(String(out.characters) == "Plan:\n• Apply ED\n• Write essays")
    }
}

@Suite("Setup chat: follow-up, board, rounds and plan")
struct SetupFlowLogicTests {
    @Test func whenToStartFresh() {
        #expect(SetupChat.startsFresh(revisit: false, saved: nil))
        #expect(SetupChat.startsFresh(revisit: false, saved: ("done", nil)))
        #expect(!SetupChat.startsFresh(revisit: false, saved: ("list", nil)))
        #expect(SetupChat.startsFresh(revisit: false, saved: ("interview", "revisit")))
        #expect(SetupChat.startsFresh(revisit: true, saved: ("interview", nil)))
        #expect(!SetupChat.startsFresh(revisit: true, saved: ("research", "revisit")))
        #expect(SetupChat.startsFresh(revisit: true, saved: ("done", "revisit")))
    }

    @Test func followUpLabelAndHiddenKickoff() {
        #expect(SetupChat.stepLabel(phase: "interview", section: "money", revisit: true) == "Update your plan")
        #expect(SetupChat.stepLabel(phase: "interview", section: "money") == "Money")
        #expect(SetupChat.stepLabel(phase: "research", section: "money", revisit: true) == "Research")
        #expect(SetupChat.hidden.contains(SetupChat.revisitKickoff))
    }

    private func strategyTurn() throws -> SetupChatTurn {
        let s = try JSONDecoder().decode(InterviewStrategy.self, from: Data(#"{"ed":"A","ea":[],"reasons":"r"}"#.utf8))
        return SetupChatTurn(role: "assistant", content: "Plan", ui: .strategy(s))
    }

    @Test func boardSitsAtItsMarkerOrBeforeThePlan() throws {
        let a = SetupChatTurn(role: "assistant", content: "Hi")
        let marker = SetupChatTurn(role: "assistant", content: "", board: true)
        #expect(SetupChat.boardIndex([a, marker, try strategyTurn()]) == 1)
        #expect(SetupChat.boardIndex([a, try strategyTurn()]) == 1)
        #expect(SetupChat.boardIndex([a]) == 1)
    }

    @Test func roundsGroupByRoundInDeadlineOrder() {
        let rounds = [
            SetupRound(school: "C", round: "RD", deadline: "2027-01-05"),
            SetupRound(school: "A", round: "EA", deadline: "2026-11-01"),
            SetupRound(school: "D", round: "RD", deadline: nil),
            SetupRound(school: "B", round: "ED I", deadline: "2026-11-01"),
            SetupRound(school: "E", round: "RD", deadline: "2027-01-01"),
        ]
        let groups = SetupChat.roundGroups(rounds)
        #expect(groups.map(\.round) == ["EA", "ED I", "RD"])
        #expect(groups[2].schools.map(\.school) == ["E", "C", "D"])
        #expect(SetupChat.shortDate("2026-11-01") == "Nov 1")
        #expect(SetupChat.shortDate("soon") == "")
        #expect(SetupChat.shortDate(nil) == "")
    }

    @Test func researchSummaryAndCardDetail() {
        let cards = [
            SetupResearchCard(slug: "a", name: "A", stage: "done", facts: 12, round: "ED I"),
            SetupResearchCard(slug: "b", name: "B", stage: "done", facts: 0, note: "3 facts saved"),
            SetupResearchCard(slug: "c", name: "C", stage: "needs_review", facts: 2),
        ]
        #expect(SetupChat.researchSummary(cards) == "2 schools verified, 1 to double-check later.")
        #expect(SetupChat.researchSummary([cards[0]]) == "1 school verified.")
        #expect(SetupChat.cardDetail(cards[0]) == "12 facts saved · ED I")
        #expect(SetupChat.cardDetail(cards[1]) == "3 facts saved")
        #expect(SetupChat.cardDetail(SetupResearchCard(slug: "d", name: "D", stage: "queued", facts: 0)) == "")
    }

    @Test func lookupStatusCountsSchools() {
        #expect(SetupChat.lookupStatus(done: 2, total: 5, label: "Example College") == "Adding deadlines and essay prompts: 2 of 5 done · Example College")
    }
}

@Suite("Setup chat: workspace snapshot and server research")
struct SetupResearchRunTests {
    @Test func snapshotReadsInterviewExtras() throws {
        let json = #"""
        {"applicant":{"name":"Test Student","gpaScale":"4.33"},
         "colleges":[{"slug":"example-u","name":"Example University","short":"Example","deadline":"ED I","research":{"complete":true,"facts":[1,2,3]}},
                     {"slug":"sample","name":"Sample College"},{"name":"no slug"}],
         "onboarding":{"interview":{"phase":"strategy","mode":"revisit",
           "listDraft":[{"name":"Example University","tier":"reach","round":"ED I"},{"name":"Sample College","tier":"likely"}],
           "edIdea":{"school":"Example University","reason":"Best fit"},
           "strategy":{"ed":"Example University","ea":["Sample College"],"reasons":"Because","confirmed":false,
             "rounds":[{"school":"Example University","round":"ED I","deadline":"2026-11-01"},{"school":"Sample College","round":"EA"},{"bad":1}]}}}}
        """#
        let snap = try JSONDecoder().decode(SetupSnapshotBody.self, from: Data(json.utf8)).snapshot
        #expect(snap.isRevisit)
        #expect(snap.gpaScale == "4.33")
        #expect(snap.listDraft.map(\.name) == ["Example University", "Sample College"])
        #expect(snap.listRounds == ["Example University": "ED I"])
        #expect(snap.edIdea?.school == "Example University")
        #expect(snap.strategy?.strategy.ea == ["Sample College"])
        #expect(snap.strategy?.rounds.count == 2)
        #expect(snap.strategy?.confirmed == false)
        #expect(snap.research.map(\.slug) == ["example-u", "sample"])
        #expect(snap.research.first?.name == "Example")
        #expect(snap.research.first?.round == "ED I")
        #expect(snap.research.first?.facts == 3)
        #expect(snap.research.first?.complete == true)
    }

    @Test func snapshotWithoutInterview() throws {
        let snap = try JSONDecoder().decode(SetupSnapshotBody.self, from: Data(#"{"colleges":[],"onboarding":{"completed":true}}"#.utf8)).snapshot
        #expect(!snap.isRevisit)
        #expect(snap.listDraft.isEmpty)
        #expect(snap.strategy == nil)
    }

    @Test func runViewDecodesCardsWithRounds() throws {
        let json = #"{"active":false,"finished":true,"error":"","cards":[{"slug":"a","name":"A","stage":"done","facts":9,"round":"EA"},{"slug":"b","name":"B","stage":"queued","facts":0,"round":""},{"name":"no slug"}]}"#
        let view = try JSONDecoder().decode(SetupRunView.self, from: Data(json.utf8))
        #expect(view.finished)
        #expect(view.cards.count == 2)
        #expect(view.cards.first?.round == "EA")
        #expect(view.stuck == 1)
    }

    @Test func startBodyCarriesProviderAndModels() {
        var prefs = MoreAIPreferences()
        #expect(SetupResearchRunClient.startBody(prefs) == ["action": .string("start")])
        prefs.preferred = .codex
        prefs.models = [.codex: "gpt-test", .grok: "grok-test"]
        let body = SetupResearchRunClient.startBody(prefs)
        #expect(body["provider"] == .string("codex"))
        #expect(body["codexModel"] == .string("gpt-test"))
        #expect(body["grokModel"] == .string("grok-test"))
        prefs.preferred = .opencode
        #expect(SetupResearchRunClient.startBody(prefs)["provider"] == nil)
    }

    private func client(_ transport: MockTransport, keychain: Keychain) -> SetupResearchRunClient {
        let api = APIClient(config: testConfig, transport: transport, tokens: TokenManager(store: MemoryTokenStore(nil)) { _ in throw APIError.signedOut })
        return SetupResearchRunClient(ai: MoreAIClient(api: api, accountEmail: "setup-tests@example.com"), accountEmail: "setup-tests@example.com", keychain: keychain)
    }

    @Test func serverWithoutBackgroundResearchFallsBack() async throws {
        let keychain = Keychain(service: "co.xanom.forge.tests.setup-run")
        let transport = MockTransport { _ in (503, .json(#"{"error":"Background research isn't set up.","fallback":true}"#)) }
        #expect(try await client(transport, keychain: keychain).start() == .fallback)
        #expect(transport.requests.first?.jsonBody?["action"] as? String == "start")
    }

    @Test func startAndPollReadTheRun() async throws {
        let keychain = Keychain(service: "co.xanom.forge.tests.setup-run")
        let transport = MockTransport { _ in (200, .json(#"{"active":true,"finished":false,"error":"","cards":[{"slug":"a","name":"A","stage":"searching","facts":0,"round":"RD"}]}"#)) }
        let c = client(transport, keychain: keychain)
        guard case .running(let view) = try await c.start() else { Issue.record("not running"); return }
        #expect(view.active)
        #expect(view.cards.first?.stage == "searching")
        _ = try await c.poll()
        #expect(transport.requests.last?.httpMethod == "GET")
        #expect(transport.requests.last?.url?.path() == "/api/ai/research-run")
    }

    @Test func bindingCookieIsKeptAndForgotten() {
        let url = URL(string: "https://forge.example/api/ai/research-run")!
        let set = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil,
                                  headerFields: ["Set-Cookie": "forge_research_bind=abc123; Path=/api/ai/research-run; HttpOnly; Max-Age=86400"])!
        #expect(SetupResearchBinding.change(in: set) == .some("abc123"))
        let other = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: ["Set-Cookie": "codex_session_0=x; Path=/"])!
        #expect(SetupResearchBinding.change(in: other) == nil)
        let gone = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil,
                                   headerFields: ["Set-Cookie": "forge_research_bind=; Path=/api/ai/research-run; Expires=Thu, 01 Jan 1970 00:00:00 GMT"])!
        #expect(SetupResearchBinding.change(in: gone) == .some(nil))

        // Unsigned simulator builds can't always write the Keychain; then only the parsing above is checked.
        let keychain = Keychain(service: "co.xanom.forge.tests.setup-bind")
        guard keychain.set(Data("probe".utf8), for: "probe") else { return }
        keychain.remove("probe")
        let binding = SetupResearchBinding(baseURL: testConfig.baseURL, accountEmail: "setup-tests@example.com", keychain: keychain)
        binding.capture(set)
        #expect(binding.value == "abc123")
        binding.capture(gone)
        #expect(binding.value == nil)
    }
}
