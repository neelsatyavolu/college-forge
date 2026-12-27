import Foundation

/// How much each priority counts on the Decision board, 0 to 100 by key (lib/decision-weights.ts). Only the shares matter.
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
    /// A priority's share of the total, as a whole percent.
    func share(_ key: String) -> Int {
        let total = values.reduce(0, +)
        return total > 0 ? Int((100 * Double(self[key] ?? 0) / Double(total)).rounded()) : 0
    }

    /// These weights with one changed; nil when that would leave every priority at 0, which the server refuses.
    func setting(_ key: String, to value: Int) -> DecisionWeights? {
        let next = merging([key: value]) { _, new in new }
        return next.values.contains { $0 > 0 } ? next : nil
    }
}
