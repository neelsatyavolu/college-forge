import Foundation
import Observation

/// GET /api/rankings/pay: colleges by published federal pay, overall or in one major (lib/federal-data.ts payRanking).
struct PayRankingResponse: Decodable, Sendable {
    /// The major asked for; nil for all graduates.
    let major: String?
    let note: String
    let majors: [ForgeRankingMajor]
    let rows: [PayRankingRow]
}

struct PayRankingRow: Decodable, Sendable, Identifiable, Hashable {
    let rank: Int
    let id: Int
    let name: String
    let logo: String?
    let state: String
    let pay: Int
    /// Graduates behind the figure; only with a major.
    let graduates: Int?
    /// Part of the major is withheld at this college, so the figure covers only some of its graduates.
    let partial: Bool
    /// Name and place as search compares them, worked out once: the list is long.
    let searchKey: String

    private enum CodingKeys: String, CodingKey { case rank, id, name, logo, city, state, pay, graduates, partial }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        rank = try c.decode(Int.self, forKey: .rank)
        id = try c.decode(Int.self, forKey: .id)
        name = try c.decode(String.self, forKey: .name)
        logo = try c.decodeIfPresent(String.self, forKey: .logo)
        state = try c.decode(String.self, forKey: .state)
        pay = try c.decode(Int.self, forKey: .pay)
        graduates = try c.decodeIfPresent(Int.self, forKey: .graduates)
        partial = try c.decodeIfPresent(Bool.self, forKey: .partial) ?? false
        let city = try c.decodeIfPresent(String.self, forKey: .city) ?? ""
        searchKey = OfficialRankingMatch.nameKey("\(name) \(city) \(state)")
    }

    /// "CA", or "CA · 240 graduates measured" with a major, plus ", some withheld" when partial.
    var detail: String {
        guard let graduates else { return state }
        return "\(state) · \(graduates.formatted()) \(graduates == 1 ? "graduate" : "graduates") measured\(partial ? ", some withheld" : "")"
    }
}

enum PayRanking {
    /// Rows shown before "Show all".
    static let firstRows = 100

    static func filter(_ rows: [PayRankingRow], query: String) -> [PayRankingRow] {
        let q = OfficialRankingMatch.nameKey(query)
        return q.isEmpty ? rows : rows.filter { $0.searchKey.contains(q) }
    }

    static func request(major: String?) -> APIRequest {
        APIRequest("GET", "/api/rankings/pay", query: major.map { [URLQueryItem(name: "major", value: $0)] } ?? [])
    }
}

/// The Pay list for the major picked. Kept while the student looks at other lists.
@MainActor
@Observable
final class PayRankingModel {
    var major: String?
    private(set) var response: PayRankingResponse?
    private(set) var error: APIError?

    /// True while the rows shown belong to another major.
    var isStale: Bool { response != nil && response?.major != major }

    func load(api: APIClient) async {
        error = nil
        guard response == nil || isStale else { return }
        let asked = major
        do {
            let next = try await api.decode(PayRankingResponse.self, from: PayRanking.request(major: asked))
            if asked == major { response = next }
        } catch {
            let apiError = APIError.wrap(error)
            if apiError != .cancelled, asked == major { self.error = apiError }
        }
    }
}
