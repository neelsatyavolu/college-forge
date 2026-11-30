import Foundation

// The data behind a shortlist school's own page (public/hub/SchoolDetail.jsx): the personalized numbers from
// GET /api/workspace/school (lib/school-detail.ts) and the workspace fields Core's models don't keep.

/// One sourced fact from setup research (lib/school-research.ts `ResearchFact`).
struct CollegesResearchFact: Decodable, Hashable, Sendable {
    var key = ""
    var value = ""
    var sourceUrl = ""
    var checkedAt = ""
    /// Admissions cycle the fact describes, e.g. "2026-27".
    var cycle = ""
    /// The source is not the school's own site or a government/CDS document.
    var thirdParty = false

    private enum CodingKeys: String, CodingKey { case key, value, sourceUrl, checkedAt, cycle, thirdParty }

    init(key: String, value: String, sourceUrl: String = "", cycle: String = "", thirdParty: Bool = false) {
        self.key = key
        self.value = value
        self.sourceUrl = sourceUrl
        self.cycle = cycle
        self.thirdParty = thirdParty
    }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        key = c.string(.key)
        value = c.string(.value)
        sourceUrl = c.string(.sourceUrl)
        checkedAt = c.string(.checkedAt)
        cycle = c.string(.cycle)
        thirdParty = c.bool(.thirdParty)
    }
}

struct CollegesResearch: Decodable, Hashable, Sendable {
    var checkedAt = ""
    var needsReview = false
    var facts: [CollegesResearchFact] = []

    private enum CodingKeys: String, CodingKey { case checkedAt, needsReview, facts }

    init(checkedAt: String = "", needsReview: Bool = false, facts: [CollegesResearchFact]) {
        self.checkedAt = checkedAt
        self.needsReview = needsReview
        self.facts = facts
    }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        checkedAt = c.string(.checkedAt)
        needsReview = c.bool(.needsReview)
        facts = c.array(.facts)
    }
}

/// A deadline with the published date it was projected from, for a later-cycle student.
struct CollegesSchoolDeadline: Decodable, Hashable, Sendable {
    var plan = ""
    var date = ""
    var projectedFrom: String?

    private enum CodingKeys: String, CodingKey { case plan, date, projectedFrom }

    init(plan: String, date: String, projectedFrom: String? = nil) {
        self.plan = plan
        self.date = date
        self.projectedFrom = projectedFrom
    }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        plan = c.string(.plan)
        date = c.string(.date)
        projectedFrom = c.optionalString(.projectedFrom)
    }
}

/// The parts of a list school that Core's `College` doesn't decode.
struct CollegesSchoolExtras: Decodable, Hashable, Sendable {
    var slug = ""
    var research: CollegesResearch?
    var netPriceForYou: String?
    /// "yes" or "no".
    var supplementsNeeded: String?
    var deadlines: [CollegesSchoolDeadline] = []

    private enum CodingKeys: String, CodingKey { case slug, research, netPriceForYou, supplementsNeeded, deadlines }

    init(slug: String, research: CollegesResearch? = nil, netPriceForYou: String? = nil, supplementsNeeded: String? = nil, deadlines: [CollegesSchoolDeadline] = []) {
        self.slug = slug
        self.research = research
        self.netPriceForYou = netPriceForYou
        self.supplementsNeeded = supplementsNeeded
        self.deadlines = deadlines
    }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        slug = c.string(.slug)
        research = c.optional(CollegesResearch.self, .research)
        netPriceForYou = c.optionalString(.netPriceForYou)
        supplementsNeeded = c.optionalString(.supplementsNeeded)
        deadlines = c.array(.deadlines)
    }
}

/// What the student said about money and merit aid (lib/store.ts `listPrefs`, `interview.meritInterest`).
struct CollegesMoneyPrefs: Hashable, Sendable {
    var needAid: Bool?
    /// "lt30", "30-48", "48-75", "75-110" or "gt110".
    var incomeBracket: String?
    /// "lt15", "15-30", "30-50", "50plus" or "unsure".
    var budget: String?
    /// "yes", "no" or "unsure".
    var meritInterest: String?
}

/// Only the workspace fields the school page needs beyond Core's `Workspace`, as `EssaysMetadataSnapshot` does.
struct CollegesSchoolSnapshot: Decodable, Sendable {
    var colleges: [String: CollegesSchoolExtras] = [:]
    var prefs = CollegesMoneyPrefs()
    /// "final" or "draft", by essay id.
    var essayStatus: [String: String] = [:]

    private enum CodingKeys: String, CodingKey { case colleges, onboarding, essayStatus }
    private enum OnboardingKeys: String, CodingKey { case listPrefs, interview }
    private enum PrefKeys: String, CodingKey { case needAid, incomeBracket, budget }
    private enum InterviewKeys: String, CodingKey { case meritInterest }

    init(colleges: [CollegesSchoolExtras] = [], prefs: CollegesMoneyPrefs = CollegesMoneyPrefs(), essayStatus: [String: String] = [:]) {
        self.colleges = Dictionary(colleges.map { ($0.slug, $0) }, uniquingKeysWith: { first, _ in first })
        self.prefs = prefs
        self.essayStatus = essayStatus
    }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let list: [CollegesSchoolExtras] = c.array(.colleges)
        colleges = Dictionary(list.map { ($0.slug, $0) }, uniquingKeysWith: { first, _ in first })
        essayStatus = c.dictionary(.essayStatus)
        guard let onboarding = try? c.nestedContainer(keyedBy: OnboardingKeys.self, forKey: .onboarding) else { return }
        if let p = try? onboarding.nestedContainer(keyedBy: PrefKeys.self, forKey: .listPrefs) {
            prefs.needAid = p.optionalBool(.needAid)
            prefs.incomeBracket = p.optionalString(.incomeBracket)
            prefs.budget = p.optionalString(.budget)
        }
        if let i = try? onboarding.nestedContainer(keyedBy: InterviewKeys.self, forKey: .interview) {
            prefs.meritInterest = i.optionalString(.meritInterest)
        }
    }
}

/// GET /api/workspace/school?slug= (lib/school-detail.ts `SchoolInsights`).
struct CollegesSchoolInsights: Decodable, Hashable, Sendable {
    struct Fit: Decodable, Hashable, Sendable {
        var tier: CollegeTier?
        var label = ""
        var reasons: [String] = []
        var cautions: [String] = []

        private enum CodingKeys: String, CodingKey { case tier, label, reasons, cautions }

        init(from decoder: any Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            tier = c.optional(CollegeTier.self, .tier)
            label = c.string(.label)
            reasons = c.array(.reasons)
            cautions = c.array(.cautions)
        }
    }

    /// The student's SAT or GPA against the school's numbers.
    struct Comparison: Decodable, Hashable, Sendable {
        var label = ""
        var yours: Double = 0
        /// "1350–1520 middle 50%" or "3.9 average (unweighted)".
        var theirs = ""
        /// "below", "within" or "above".
        var position = ""
        var fromAct = false

        private enum CodingKeys: String, CodingKey { case label, yours, theirs, position, fromAct }

        init(from decoder: any Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            label = c.string(.label)
            yours = c.double(.yours)
            theirs = c.string(.theirs)
            position = c.string(.position)
            fromAct = c.bool(.fromAct)
        }
    }

    struct Switching: Decodable, Hashable, Sendable {
        var major = ""
        var label = ""
        var level = 0

        private enum CodingKeys: String, CodingKey { case major, label, level }

        init(from decoder: any Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            major = c.string(.major)
            label = c.string(.label)
            level = c.int(.level)
        }
    }

    struct MajorFit: Decodable, Hashable, Sendable {
        var intended = ""
        /// Nil when Forge has no data for the school.
        var offered: Bool?
        var switching: [Switching] = []
        var checked = false

        private enum CodingKeys: String, CodingKey { case intended, offered, switching, checked }

        init(from decoder: any Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            intended = c.string(.intended)
            offered = c.optionalBool(.offered)
            switching = c.array(.switching)
            checked = c.bool(.checked)
        }
    }

    struct ExploreLink: Decodable, Hashable, Sendable {
        var slug = ""
        var state: String?

        private enum CodingKeys: String, CodingKey { case slug, state }

        init(from decoder: any Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            slug = c.string(.slug)
            state = c.optionalString(.state)
        }
    }

    var slug = ""
    var logo: String?
    var setting: String?
    var fit: Fit?
    var comparisons: [Comparison] = []
    var major: MajorFit?
    var explore: ExploreLink?

    private enum CodingKeys: String, CodingKey { case slug, logo, setting, fit, comparisons, major, explore }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        slug = c.string(.slug)
        logo = c.optionalString(.logo)
        setting = c.optionalString(.setting)
        fit = c.optional(Fit.self, .fit)
        comparisons = c.array(.comparisons)
        major = c.optional(MajorFit.self, .major)
        explore = c.optional(ExploreLink.self, .explore)
    }
}

extension APIClient {
    /// The personalized numbers for one school on the student's own list.
    func schoolInsights(slug: String) async throws -> CollegesSchoolInsights {
        try await get("/api/workspace/school", query: [URLQueryItem(name: "slug", value: slug)], as: DataEnvelope<CollegesSchoolInsights>.self).data
    }

    /// The list's research facts, prices and money preferences, which Core's `Workspace` leaves out.
    func schoolSnapshot() async throws -> CollegesSchoolSnapshot {
        try await get("/api/workspace")
    }
}
