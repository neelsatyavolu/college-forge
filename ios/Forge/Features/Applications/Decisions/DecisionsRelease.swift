import Foundation

/// A decision date's release details (lib/tracker-service.ts `withInstant`): the exact moment, when the
/// school gave a time and zone, and whether research projected the date from past cycles.
struct DecisionsRelease: Hashable, Sendable {
    var at: Date?
    var projected = false
}

extension DecisionsRelease {
    /// Release details by application id, from each app's decision date. Apps without one are left out.
    static func releases(for apps: [TrackedApplication]) -> [String: DecisionsRelease] {
        var out: [String: DecisionsRelease] = [:]
        for app in apps {
            guard let when = app.expectedDecision else { continue }
            out[app.id] = DecisionsRelease(at: when.at.flatMap(instant), projected: when.projected)
        }
        return out
    }
}

extension DecisionsRelease {
    /// "2027-03-26T23:00:00Z", the shape the server sends.
    static func instant(_ text: String) -> Date? { try? Date(text, strategy: .iso8601) }
}
