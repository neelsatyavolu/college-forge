import Foundation

/// The parts of GET /api/aid the aid estimate uses (app/api/aid/route.ts): the estimate from lib/aid-estimate.ts,
/// the FAFSA / CSS Profile steps (lib/aid-checklist.ts), the student's own aid answers and one "why" line per question.
/// The SAI and net-price math runs on the server, so the phone and the web always show the same numbers.
struct AidEstimateReply: Decodable, Hashable, Sendable {
    var estimate: AidEstimate?
    var checklist: [AidStep]
    /// The student's saved answers, as the strings the form edits ("" when unanswered).
    var details: [String: String]
    var why: [String: String]
}

extension AidEstimateReply {
    private enum CodingKeys: String, CodingKey { case estimate, checklist, details, why }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        estimate = c.optional(AidEstimate.self, .estimate)
        checklist = c.array(.checklist)
        let raw: [String: JSONValue] = c.dictionary(.details)
        details = raw.compactMapValues(AidDetailsDraft.text(of:))
        why = c.dictionary(.why)
    }
}

struct AidRange: Codable, Hashable, Sendable {
    var low: Int
    var high: Int
}

struct AidPell: Codable, Hashable, Sendable {
    /// "yes", "maybe" or "no".
    var eligible: String
    var amount: AidRange
}

/// SaiEstimate plus one row per shortlist school and the budget cap from list preferences.
struct AidEstimate: Decodable, Hashable, Sendable {
    /// "ok", "needs_income", "independent" or "not_applying".
    var status: String
    var awardYear: String
    var sai: AidRange?
    var pell: AidPell?
    var assumptions: [String]
    var source: String
    var schools: [SchoolAidEstimate]
    var budgetCap: Int?
}

extension AidEstimate {
    private enum CodingKeys: String, CodingKey { case status, awardYear, sai, pell, assumptions, source, schools, budgetCap }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        status = c.string(.status)
        awardYear = c.string(.awardYear)
        sai = c.optional(AidRange.self, .sai)
        pell = c.optional(AidPell.self, .pell)
        assumptions = c.array(.assumptions)
        source = c.string(.source)
        schools = c.array(.schools)
        budgetCap = c.optionalInt(.budgetCap)
    }
}

struct SchoolAidEstimate: Decodable, Hashable, Sendable, Identifiable {
    var slug: String
    var name: String
    var coa: Int?
    var netPrice: AidRange?
    /// "full_need", "school_average", "nonresident" or "none".
    var basis: String
    /// "yes", "maybe", "no" or nil.
    var fitsBudget: String?
    var note: String

    var id: String { slug }
}

extension SchoolAidEstimate {
    private enum CodingKeys: String, CodingKey { case slug, name, coa, netPrice, basis, fitsBudget, note }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        slug = c.string(.slug)
        name = c.string(.name)
        coa = c.optionalInt(.coa)
        netPrice = c.optional(AidRange.self, .netPrice)
        basis = c.string(.basis, "none")
        fitsBudget = c.optionalString(.fitsBudget)
        note = c.string(.note)
    }
}

struct AidStepLink: Codable, Hashable, Sendable {
    var label: String
    var url: String
}

struct AidStep: Decodable, Hashable, Sendable, Identifiable {
    var id: String
    var title: String
    var why: String
    var items: [String]
    var links: [AidStepLink]
    var done: Bool
}

extension AidStep {
    private enum CodingKeys: String, CodingKey { case id, title, why, items, links, done }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.string(.id)
        title = c.string(.title)
        why = c.string(.why)
        items = c.array(.items)
        links = c.array(.links)
        done = c.bool(.done)
    }
}

extension APIClient {
    /// GET /api/aid with the estimate, steps and aid answers (the same request Aid by school reads).
    func aidEstimate() async throws -> AidEstimateReply {
        try await get("/api/aid", as: DataEnvelope<AidEstimateReply>.self).data
    }

    /// PATCH /api/workspace {aidProfile}: a value sets an answer, null clears it (lib/aid-profile.ts, form mode).
    func saveAidDetails(_ fields: [String: JSONValue]) async throws {
        _ = try await patch("/api/workspace", body: ["aidProfile": JSONValue.object(fields)], as: DataEnvelope<Workspace>.self)
    }
}
