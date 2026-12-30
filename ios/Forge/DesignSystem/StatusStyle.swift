import SwiftUI

/// Tone colors for statuses, matching APP_STATUSES tones in public/hub/ApplicationParts.jsx.
extension AppStatus {
    var tone: Color {
        switch self {
        case .planning, .withdrawn: Theme.mute
        case .inProgress, .deferred, .waitlisted: Theme.warn
        case .submitted, .submittedNpy: Theme.ink
        case .finalChecks, .complete, .admitted, .committed: Theme.good
        case .denied: Theme.bad
        default: Theme.mute
        }
    }

    var systemImage: String {
        switch stage {
        case .working: "pencil.line"
        case .waiting: "hourglass"
        case .admitted: "checkmark.seal"
        case .denied: "xmark.circle"
        default: "archivebox"
        }
    }
}

extension AppStage {
    var tone: Color {
        switch self {
        case .working: Theme.warn
        case .waiting: Theme.good
        case .admitted: Theme.good
        case .denied: Theme.bad
        default: Theme.mute
        }
    }
}

extension CollegeTier {
    var tone: Color {
        switch self {
        case .reach: Theme.warn
        case .target: Theme.ink
        case .safety: Theme.good
        default: Theme.mute
        }
    }
}

/// Web tone names used by `Verdict.tone` and `Tag.tone` ("good", "top", "ok", "error"...).
enum ToneName {
    static func color(_ name: String) -> Color {
        switch name.lowercased() {
        case "good", "ok", "success", "green", "safety": Theme.good
        case "warn", "warning", "amber", "hold", "waiting": Theme.warn
        case "bad", "error", "danger", "red": Theme.bad
        case "top", "coral", "accent", "hot": Theme.good
        case "info", "teal": Theme.good
        default: Theme.mute
        }
    }
}
