import Foundation

/// GET /api/rankings/forge: the one Forge ranking, scored on the student's majors (lib/forge-list.ts ForgeListView).
struct ForgeRankingResponse: Decodable, Sendable {
    let generated: String
    /// How many colleges are ranked; a row outside them has `listed` false.
    let count: Int
    /// False when there is nowhere to save picks; then majors are tried with `?majors=`.
    let workspace: Bool
    let majors: [ForgeRankingMajor]
    let picks: ForgeRankingPicks
    /// Best first.
    let rows: [ForgeRankingRow]
    /// The student's applications in ranking order.
    let mine: [ForgeRankingMine]
    /// What to paste into an AI agent to set majors school by school; nil without applications or from an older server.
    var majorsPrompt: String?

    func row(_ id: Int) -> ForgeRankingRow? { rows.first { $0.id == id } }

    /// Majors for one school only narrow the ones picked overall, and are only kept on a workspace.
    func canPickMajors(at row: ForgeRankingRow) -> Bool {
        workspace && !picks.majors.isEmpty && !row.offers.isEmpty
    }

    func majorLabel(_ key: String) -> String { majors.first { $0.key == key }?.label ?? key }

    /// "Economics, Computer science", or `none` for an empty list.
    func majorList(_ keys: [String], none: String) -> String {
        keys.isEmpty ? none : keys.map(majorLabel).joined(separator: ", ")
    }
}

struct ForgeRankingMajor: Decodable, Hashable, Sendable, Identifiable {
    let key: String
    let label: String
    /// "CS"; the Pay list leaves it out.
    var short: String?
    var id: String { key }
}

struct ForgeRankingPicks: Decodable, Hashable, Sendable {
    let majors: [String]
    /// College Scorecard id → the majors that count at that school instead.
    let schoolMajors: [String: [String]]
    /// "picked", "intended" (from the profile) or "none".
    let source: String
}

struct ForgeRankingMine: Decodable, Hashable, Sendable {
    let appId: String
    let name: String
    let round: String
    /// A row's id; nil when Forge has no data for the school.
    let school: Int?
    /// "admitted", "committed", or nil.
    let outcome: String?
}

struct ForgeRankingRow: Decodable, Hashable, Sendable, Identifiable {
    /// Another picked major it offers, and the career place that major would give it.
    struct Also: Decodable, Hashable, Sendable {
        let major: String
        let career: Int
    }

    /// Places among the ranked schools, 1 is best.
    struct Parts: Decodable, Hashable, Sendable {
        let career: Int
        let campus: Int?
        let published: Int?
    }

    struct Pillars: Decodable, Hashable, Sendable {
        let pay: Int
        let job: Int
        let rich: Int
        let growth: Int
    }

    struct Niche: Decodable, Hashable, Sendable {
        let campus: String?
        let dorms: String?
        let food: String?
        let url: String?
    }

    let id: Int
    let name: String
    let logo: String?
    let city: String
    let state: String
    let rank: Int
    /// False outside the ranking: `rank` is then the place it would take.
    let listed: Bool
    /// The likely range, best and worst.
    let range: [Int]
    let score: Double
    /// The major it is scored on; nil for all its majors together.
    let major: String?
    /// Best first; nil from an older server.
    var also: [Also]?
    let offersNone: Bool
    let parts: Parts
    let pillars: Pillars
    let ownMajors: [String]?
    /// Median pay 1, 4, 5 and 7 years out.
    let pay: [Int]
    /// Positions in `pay` that are estimates.
    let est: [Int]
    /// Shares 1 and 5 years out.
    let work: [Double]
    let above: [Double]
    let workEst: Bool
    let top: Int
    let usn: Int?
    let lac: Int?
    let forbes: Int?
    let niche: Niche?
    let top1: Double?
    /// Majors this school offers.
    let offers: [String]
}

enum ForgeRankingRequest {
    private struct Targets: Encodable { let targets: [String] }
    private struct SchoolMajors: Encodable { let schoolMajors: [String: [String]] }

    /// `trying` ranks on those majors without saving them.
    static func list(trying majors: [String]? = nil) -> APIRequest {
        APIRequest("GET", "/api/rankings/forge", query: majors.map { [URLQueryItem(name: "majors", value: $0.joined(separator: ","))] } ?? [])
    }

    /// The majors that count everywhere; an empty list means no major in particular.
    static func save(majors: [String]) throws -> APIRequest {
        try .json("PUT", "/api/rankings/me", Targets(targets: majors))
    }

    /// The majors that count at one school; an empty list goes back to the shared ones.
    static func save(majors: [String], school: Int) throws -> APIRequest {
        try .json("PUT", "/api/rankings/me", SchoolMajors(schoolMajors: [String(school): majors]))
    }
}

extension APIClient {
    func forgeRanking(trying majors: [String]? = nil) async throws -> ForgeRankingResponse {
        try await decode(ForgeRankingResponse.self, from: ForgeRankingRequest.list(trying: majors))
    }

    func saveRankingMajors(_ request: APIRequest) async throws {
        struct Reply: Decodable { let saved: Bool }
        guard try await decode(Reply.self, from: request).saved else {
            throw APIError.server(status: 200, message: "Couldn’t save your majors.")
        }
    }
}
