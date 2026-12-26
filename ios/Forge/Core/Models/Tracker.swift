import Foundation

/// GET /api/applications `data` (lib/tracker-service.ts `viewTracker`): every application the student tracks.
struct TrackerView: Codable, Hashable, Sendable {
    /// The workspace revision this snapshot came from; newer responses have a higher number.
    var revision: Int
    /// Automatic portal checks, on `schedule`.
    var autocheck: Bool
    /// Email the student when a check finds something new.
    var emails: Bool
    /// Open (unresolved) flags.
    var flags: [TrackerFlag]
    var apps: [TrackedApplication]
    /// When automatic checks run. Nil from a server older than the schedule.
    var schedule: CheckSchedule?

    static let empty = TrackerView(revision: -1, autocheck: true, emails: true, flags: [], apps: [])

    func app(id: String) -> TrackedApplication? { apps.first { $0.id == id } }
}

extension TrackerView {
    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        revision = c.int(.revision)
        autocheck = c.bool(.autocheck, true)
        emails = c.bool(.emails, true)
        flags = c.array(.flags)
        apps = c.array(.apps)
        schedule = c.optional(CheckSchedule.self, .schedule)
    }
}

/// One application as the server presents it (`viewApp`): derived dates, decision state, never a password.
struct TrackedApplication: Codable, Hashable, Sendable, Identifiable {
    var id: String
    /// Catalog id, or nil for a school added by name.
    var collegeId: String?
    /// The shortlist slug this application belongs to.
    var slug: String?
    /// The student took the school off the college list but kept this application.
    var offList: Bool = false
    /// Nothing saved yet (Not started, no login, notes or follow-ups): removing it also removes the list school.
    var untouched: Bool = false
    var name: String
    /// Site-relative logo path ("/logos/mit.png"); resolve with `AppConfig.resolve(_:)`.
    var logo: String?
    var portalName: String
    var portalUrl: String
    var status: AppStatus
    var statusLabel: String
    var stage: AppStage
    /// The student's round, or the portal's when the student set none.
    var round: ApplicationRound
    var roundFromPortal: Bool
    /// yyyy-mm-dd or "".
    var deadline: String
    var decisionDate: KeyDate?
    /// The next date worth knowing (deadline while working, then decision). Nil once a decision is posted.
    var nextDate: KeyDate?
    var decision: DecisionView
    var portal: PortalSnapshot?
    /// Required checklist items the portal shows as missing.
    var missing: [String]
    /// Mid-year items the portal lists before Jan 5 ("Senior Grades"): not missing yet, shown as not due.
    /// Empty from servers that predate it.
    var notDueYet: [String] = []
    var submittedAt: String
    /// Open follow-ups, soonest first.
    var followUps: [FollowUp]
    var lastFailure: PortalFailure?
    var notes: String
    var decisionNote: String
    var login: PortalLogin?
    /// Send or withhold SAT/ACT scores here, with the sourced policy and Forge's suggestion.
    var testingPlan: TestingPlanView?
    /// The saved letter for the revealed decision, nil while hidden or when no letter was captured.
    var letter: DecisionLetterMeta? = nil
    /// Letters for earlier decisions the student opened, newest first.
    var letterHistory: [DecisionLetterMeta] = []
    /// Milliseconds since 1970.
    var lastChecked: Double?
    var updatedAt: Double
    /// The school's aid offer as the student entered it (see `AidOffer`). Set with `ApplicationEdit.aidOffer`.
    var aidOffer: AidOffer?
    /// Visits, sessions, interviews and contact, by date (lib/interest-log.ts).
    var interest: [InterestEvent] = []
    var interestSignal: InterestSignal?
    /// A forwarded set-up email left a PIN, link or password to finish with (`.setupDetails`).
    var setupWaiting: Bool = false
    /// The portal link came from a forwarded email and the student hasn't saved it: never offer it as a link.
    var portalFromEmail: Bool = false
    /// Where this app's chance estimate is saved in `Workspace.admissionOdds`: the shortlist slug the server
    /// matched to it, or "app:<id>" (lib/tracker-service.ts). Nil from servers that predate it.
    var oddsKey: String? = nil
    /// How this school's portal wants you to sign in ("Sign in with your NYU NetID…"), from the catalog; nil when none.
    var howToLogIn: String? = nil

    var lastCheckedDate: Date? { lastChecked.map(Date.init(milliseconds:)) }
}

extension TrackedApplication {
    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.string(.id)
        collegeId = c.optionalString(.collegeId)
        slug = c.optionalString(.slug)
        offList = c.bool(.offList)
        untouched = c.bool(.untouched)
        name = c.string(.name)
        logo = c.optionalString(.logo)
        portalName = c.string(.portalName, "Applicant portal")
        portalUrl = c.string(.portalUrl)
        status = c.value(.status, .planning)
        statusLabel = c.string(.statusLabel, status.label)
        stage = c.value(.stage, status.stage)
        round = c.value(.round, .none)
        roundFromPortal = c.bool(.roundFromPortal)
        deadline = c.string(.deadline)
        decisionDate = c.optional(KeyDate.self, .decisionDate)
        nextDate = c.optional(KeyDate.self, .nextDate)
        decision = c.value(.decision, DecisionView())
        portal = c.optional(PortalSnapshot.self, .portal)
        missing = c.array(.missing)
        notDueYet = c.array(.notDueYet)
        submittedAt = c.string(.submittedAt)
        followUps = c.array(.followUps)
        lastFailure = c.optional(PortalFailure.self, .lastFailure)
        notes = c.string(.notes)
        decisionNote = c.string(.decisionNote)
        login = c.optional(PortalLogin.self, .login)
        testingPlan = c.optional(TestingPlanView.self, .testingPlan)
        letter = c.optional(DecisionLetterMeta.self, .letter)
        letterHistory = c.array(.letterHistory)
        lastChecked = c.optionalDouble(.lastChecked)
        updatedAt = c.double(.updatedAt)
        aidOffer = c.optional(AidOffer.self, .aidOffer)
        interest = c.array(.interest)
        interestSignal = c.optional(InterestSignal.self, .interestSignal)
        setupWaiting = c.bool(.setupWaiting)
        portalFromEmail = c.bool(.portalFromEmail)
        oddsKey = c.optionalString(.oddsKey)
        howToLogIn = c.optionalString(.howToLogIn).flatMap { $0.isEmpty ? nil : $0 }
    }
}

/// A deadline or decision date. `estimated` means it comes from last cycle's timing.
struct KeyDate: Codable, Hashable, Sendable {
    /// yyyy-mm-dd.
    var date: String
    /// "Deadline" or "Decision".
    var kind: String
    var estimated: Bool
    /// The exact release moment ("2027-03-26T23:00:00Z") when the school gave a time and zone (decision dates).
    var at: String? = nil
    /// Research projected the date from past cycles rather than finding it announced.
    var projected = false
}

extension KeyDate {
    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        date = c.string(.date)
        kind = c.string(.kind)
        estimated = c.bool(.estimated)
        at = c.optionalString(.at)
        projected = c.bool(.projected)
    }
}

/// Whether a decision is posted and whether the student has opened it.
struct DecisionView: Codable, Hashable, Sendable {
    var state: DecisionState = .none
    /// The portal's words for the outcome, once revealed and only when it names one.
    var portalText = ""
    /// The outcome the server read from the letter or the portal's words. Only set once revealed; nil when
    /// unclear (and from older servers).
    var result: AppStatus? = nil
    /// The server sent `result` (even as "" for unclear). False only from older servers, where the app
    /// falls back to `DecisionLogic.guess`.
    var hasServerResult = false
}

extension DecisionView {
    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        state = c.value(.state, .none)
        portalText = c.string(.portalText)
        result = c.optionalString(.result).flatMap { $0.isEmpty ? nil : AppStatus(rawValue: $0) }
        hasServerResult = c.optionalString(.result) != nil
    }
}

struct DecisionState: OpenEnum {
    let rawValue: String
    init(rawValue: String) { self.rawValue = rawValue }
    /// Nothing yet.
    static let none = Self(rawValue: "none")
    /// The portal posted a decision the student hasn't opened. Reveal with `.reveal(id:)`.
    static let hidden = Self(rawValue: "hidden")
    static let revealed = Self(rawValue: "revealed")
    /// The student recorded an outcome status themselves.
    static let recorded = Self(rawValue: "recorded")
}

/// What the last portal check saw. Before a reveal, decision words are already stripped by the server.
struct PortalSnapshot: Codable, Hashable, Sendable {
    var checkedAt: Double
    var ok: Bool
    var error: String
    var statusText: String
    /// Words saying an update or decision was posted; "" if none.
    var update: String
    var checklist: [PortalItem]
    /// Why a failed check failed ("signin", "mfa", "sso", "not_slate", "unreachable", "other"); nil when the
    /// server doesn't say.
    var code: String? = nil
    /// The check stopped at Duo, so a push the student approves can finish it.
    var duo = false

    var checkedDate: Date { Date(milliseconds: checkedAt) }
}

extension PortalSnapshot {
    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        checkedAt = c.double(.checkedAt)
        // Shared views only carry good checks and drop `ok`, so only an explicit false is a failure.
        ok = c.bool(.ok, true)
        error = c.string(.error)
        statusText = c.string(.statusText)
        update = c.string(.update)
        checklist = c.array(.checklist)
        code = c.optionalString(.code)
        duo = c.bool(.duo)
    }
}

struct PortalItem: Codable, Hashable, Sendable {
    var item: String
    var status: String
    var date: String
    var done: Bool
    var optional: Bool
}

extension PortalItem {
    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        item = c.string(.item)
        status = c.string(.status)
        date = c.string(.date)
        done = c.bool(.done)
        optional = c.bool(.optional)
    }
}

/// The latest check that failed after an earlier one worked.
struct PortalFailure: Codable, Hashable, Sendable {
    var at: Double
    var error: String
    /// The check stopped at Duo (see `PortalSnapshot.duo`).
    var duo = false
}

extension PortalFailure {
    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        at = c.double(.at)
        error = c.string(.error)
        duo = c.bool(.duo)
    }
}

/// Whether a portal login is saved. The password itself never leaves the server.
struct PortalLogin: Codable, Hashable, Sendable {
    var username: String
    var hasPassword: Bool
    /// "master" when the school uses the student's master login; nil means its own.
    var source: String?

    var isMaster: Bool { source == "master" }
}

extension PortalLogin {
    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        username = c.string(.username)
        hasPassword = c.bool(.hasPassword)
        source = c.optionalString(.source)
    }
}

struct FollowUp: Codable, Hashable, Sendable, Identifiable {
    var id: String
    var text: String
    /// yyyy-mm-dd or "".
    var due: String
    var done: Bool
    var createdAt: Double
}

extension FollowUp {
    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.string(.id)
        text = c.string(.text)
        due = c.string(.due)
        done = c.bool(.done)
        createdAt = c.double(.createdAt)
    }
}

/// Something that needs attention across applications.
struct TrackerFlag: Codable, Hashable, Sendable, Identifiable {
    var id: String
    var text: String
    /// Which applications it affects, in words.
    var scope: String
    var createdAt: Double
}

extension TrackerFlag {
    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.string(.id)
        text = c.string(.text)
        scope = c.string(.scope)
        createdAt = c.double(.createdAt)
    }
}
