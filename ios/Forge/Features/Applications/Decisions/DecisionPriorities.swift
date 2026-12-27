import Foundation

/// How much each priority counts on the Decision board, in whole percents that add up to 100 (lib/decision-weights.ts).
typealias DecisionWeights = [String: Int]

struct DecisionPriority: Decodable, Sendable, Hashable, Identifiable {
    let key: String
    let label: String
    let about: String
    var id: String { key }
}

/// An offer's score out of 100 on the student's priorities, and on each one.
struct DecisionFit: Decodable, Sendable, Hashable {
    let score: Double
    /// nil where Forge has no data.
    let parts: [String: Double?]
    let missing: [String]

    func part(_ key: String) -> Double? { parts[key] ?? nil }
}

extension DecisionWeights {
    var total: Int { values.reduce(0, +) }

    /// These weights with one changed and the others left alone; they save once the total is 100.
    func setting(_ key: String, to value: Int) -> DecisionWeights {
        merging([key: Swift.min(100, Swift.max(0, value))]) { _, new in new }
    }

    /// What to do about a total that isn't 100, or nil when it is.
    var toFix: String? {
        let left = 100 - total
        if left == 0 { return nil }
        return left > 0 ? "\(total)% used. Give out \(left)% more to reorder your offers." : "\(total)% used. Take \(-left)% away to reorder your offers."
    }
}
