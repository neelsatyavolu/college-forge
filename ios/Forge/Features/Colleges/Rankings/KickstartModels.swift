import Foundation

/// /data/kickstart-ranking.json (lib/kickstart-ranking.ts KickstartData): colleges ranked on how well they launch careers.
struct KickstartData: Decodable, Sendable {
    let generated: String
    let weights: [String: Double]
    /// Measures that count toward the score this year.
    let used: [String]
    /// Measures shown with their sources but not scored (co-op, funded internships).
    let shown: [String]?
    /// Colleges that publish a usable outcome or internship rate.
    let reporters: Int
    let colleges: [KickstartCollege]
    let unranked: [KickstartUnranked]
}

struct KickstartFigure: Decodable, Hashable, Sendable {
    let value: Double
    let z: Double?
    let url: String?
    let quote: String?
    let classYear: Int?
    let windowMonths: Int?
    let knowledgeRate: Double?
    let estimated: Bool?
    let partial: Bool?
}

struct KickstartSchool: Decodable, Hashable, Sendable {
    let name: String
    let score: Double
    let rank: Int
    let range: [Int]
    let measures: [String: KickstartFigure]
}

struct KickstartCollege: Decodable, Hashable, Sendable, Identifiable {
    let key: String
    let name: String
    let state: String?
    /// "usn" (national) or "lac" (liberal arts).
    let list: String
    let listRank: Int
    let score: Double
    let rank: Int
    let range: [Int]
    let estimated: [String]
    let partial: [String]
    let measures: [String: KickstartFigure]
    let schools: [KickstartSchool]
    var id: String { key }
}

struct KickstartUnranked: Decodable, Hashable, Sendable {
    let key: String
    let name: String
    let reason: String
}

/// Opens one college's Kickstart figures.
struct KickstartDetailRoute: Hashable {
    let college: KickstartCollege
    let weights: [String: Double]
    let used: [String]
    let shown: [String]
}

extension APIClient {
    func kickstartRanking() async throws -> KickstartData {
        try await get("/data/kickstart-ranking.json")
    }
}

/// The wording and figures of app/rankings/KickstartList.tsx.
enum Kickstart {
    /// The measures in card order.
    static let measures = ["quality", "outcome", "internship", "launch", "coop", "funding"]

    /// KICK_LABELS: a measure's name and what it means.
    static func label(_ measure: String) -> (title: String, about: String) {
        switch measure {
        case "quality": ("Job quality", "Federal data: what graduates earn 1 and 4 years out compared with graduates of the same major nationally, averaged over the college's majors. It shows how good the first jobs are without rewarding a college for its mix of majors.")
        case "outcome": ("Career outcomes", "Share of the class employed, in grad school or in service about 6 months after graduating, from the college's first-destination report.")
        case "internship": ("Internships", "Share of graduates who did at least one internship, co-op or practicum.")
        case "launch": ("Working or in school", "Federal data: share of federally aided graduates working or in school one and three years after finishing (the average of the two).")
        case "coop": ("Co-op or required internship", "Whether the college runs a formal co-op or requires an internship (all students = full credit, some schools or an optional co-op = half).")
        case "funding": ("Funded internships", "Whether the college pays for unpaid or low-paid summer internships (guaranteed = full credit, competitive fund = half).")
        default: (measure, "")
        }
    }

    static func percent(_ value: Double?) -> String {
        value.map { "\(round($0 * 100))%" } ?? "—"
    }

    /// Job quality against graduates of the same majors nationally: 1.25 → "+25%", 0.9 → "−10%".
    static func versusMajor(_ value: Double) -> String {
        "\(value >= 1 ? "+" : "−")\(abs(round((value - 1) * 100)))%"
    }

    /// How a figure reads in a card or row: "Est." when estimated, a level for co-op and funding, else a percent.
    static func show(_ measure: String, _ figure: KickstartFigure?) -> String {
        guard let figure else { return "—" }
        if figure.estimated == true { return "Est." }
        switch measure {
        case "quality": return versusMajor(figure.value)
        case "coop", "funding":
            switch figure.value {
            case 1: return "Yes, for everyone"
            case 0.5: return "Some students"
            case 0: return "None found"
            default: return "—"
            }
        default: return percent(figure.value)
        }
    }

    /// Short tags under a college's name.
    static func notes(_ college: KickstartCollege) -> [String] {
        let outcome = college.estimated.contains("outcome") ? "outcome rate estimated"
            : college.partial.contains("outcome") ? "outcome rate partial" : ""
        let federal = college.estimated.contains("launch") || college.estimated.contains("quality") ? "no federal data" : ""
        let count = college.schools.count
        let schools = count > 0 ? "\(count) \(count == 1 ? "school" : "schools") ranked inside" : ""
        return [outcome, federal, schools].filter { !$0.isEmpty }
    }

    /// "National #12" or "Liberal arts #4", after the state.
    static func place(_ college: KickstartCollege) -> String {
        let list = college.list == "lac" ? "Liberal arts #\(college.listRank)" : "National #\(college.listRank)"
        return [college.state, list].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    }

    /// "4–9" when the likely range is wider than the rank itself.
    static func range(_ range: [Int]) -> String? {
        guard range.count == 2, range[0] != range[1] else { return nil }
        return "\(range[0])–\(range[1])"
    }

    /// Logistic approximation of the normal percentile.
    static func percentile(_ z: Double) -> Int {
        round(100 / (1 + exp(-1.7 * z)))
    }

    /// JavaScript's Math.round: halves round up, so -10.5 gives -10.
    static func round(_ x: Double) -> Int { Int((x + 0.5).rounded(.down)) }

    /// normKick: lowercased, accents and punctuation gone, "the"/"at"/"&" normalized.
    static func normalize(_ s: String) -> String {
        s.folding(options: .diacriticInsensitive, locale: nil).lowercased()
            .replacing("&", with: " and ")
            .replacing(/[^a-z0-9]+/, with: " ")
            .replacing(/\b(the|at)\b/, with: " ")
            .split(separator: " ")
            .joined(separator: " ")
    }

    static func filter(_ colleges: [KickstartCollege], query: String) -> [KickstartCollege] {
        let q = normalize(query)
        guard !q.isEmpty else { return colleges }
        return colleges.filter { normalize($0.name).contains(q) }
    }
}
