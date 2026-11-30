import Foundation
import Observation

/// Workspace and tracker fields the Timeline reads that Core doesn't keep: essay status, the student's aid
/// answers, which deadlines the server moved to the student's cycle (lib/cycle-dates.ts `projectedFrom`), and
/// the schools where the student skips aid. Dates are always the server's; nothing here recomputes them.
struct TimelineExtras: Hashable, Sendable {
    var essayStatus: [String: String] = [:]
    /// False only when the student said they aren't applying for need-based aid (`listPrefs.needAid`).
    var needAid = true
    /// False only when the student said no to merit aid (`interview.meritInterest == "no"`).
    var wantsMerit = true
    /// `projectedKey(slug:plan:date:)` of each deadline the server estimated from this year's date.
    var projected: Set<String> = []
    /// Tracked application ids with `ignoreAid` (no aid forms to file there).
    var ignoreAid: Set<String> = []

    static func projectedKey(slug: String, plan: String, date: String) -> String { "\(slug)\u{1F}\(plan)\u{1F}\(date)" }

    func isProjected(slug: String, deadline: PlanDeadline) -> Bool {
        projected.contains(Self.projectedKey(slug: slug, plan: deadline.plan, date: deadline.date))
    }

    /// Some list deadline is an estimate moved from this year's date.
    var hasEstimates: Bool { !projected.isEmpty }
}

/// The workspace half of `TimelineExtras`, decoded leniently from GET /api/workspace.
struct TimelineWorkspaceFields: Decodable, Sendable {
    var essayStatus: [String: String] = [:]
    var needAid = true
    var wantsMerit = true
    var projected: Set<String> = []

    private enum Keys: String, CodingKey { case essayStatus, onboarding, colleges }
    private enum OnboardingKeys: String, CodingKey { case listPrefs, interview }
    private enum PrefsKeys: String, CodingKey { case needAid }
    private enum InterviewKeys: String, CodingKey { case meritInterest }

    private struct ListCollege: Decodable {
        var slug = ""
        var deadlines: [Deadline] = []
        private enum CodingKeys: String, CodingKey { case slug, deadlines }
        init(from decoder: any Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            slug = c.string(.slug)
            deadlines = c.array(.deadlines)
        }
    }

    private struct Deadline: Decodable {
        var plan = ""
        var date = ""
        var projectedFrom: String?
        private enum CodingKeys: String, CodingKey { case plan, date, projectedFrom }
        init(from decoder: any Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            plan = c.string(.plan)
            date = c.string(.date)
            projectedFrom = c.optionalString(.projectedFrom)
        }
    }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: Keys.self)
        essayStatus = c.dictionary(.essayStatus)
        if let onboarding = try? c.nestedContainer(keyedBy: OnboardingKeys.self, forKey: .onboarding) {
            if let prefs = try? onboarding.nestedContainer(keyedBy: PrefsKeys.self, forKey: .listPrefs) {
                needAid = prefs.optionalBool(.needAid) != false
            }
            if let interview = try? onboarding.nestedContainer(keyedBy: InterviewKeys.self, forKey: .interview) {
                wantsMerit = interview.optionalString(.meritInterest) != "no"
            }
        }
        let colleges: [ListCollege] = c.array(.colleges)
        for college in colleges {
            for d in college.deadlines where !(d.projectedFrom ?? "").isEmpty {
                projected.insert(TimelineExtras.projectedKey(slug: college.slug, plan: d.plan, date: d.date))
            }
        }
    }
}

/// One tracked application's `ignoreAid`, from GET /api/applications.
struct TimelineAppAidFlag: Decodable, Sendable {
    var id = ""
    var ignoreAid = false
    private enum CodingKeys: String, CodingKey { case id, ignoreAid }
    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.string(.id)
        ignoreAid = c.bool(.ignoreAid)
    }
}

private struct TimelineTrackerFlags: Decodable, Sendable {
    var apps: [TimelineAppAidFlag] = []
    private enum CodingKeys: String, CodingKey { case apps }
    init(from decoder: any Decoder) throws {
        apps = try decoder.container(keyedBy: CodingKeys.self).array(.apps)
    }
}

extension TimelineExtras {
    init(workspace: TimelineWorkspaceFields, apps: [TimelineAppAidFlag]) {
        self.init(essayStatus: workspace.essayStatus, needAid: workspace.needAid, wantsMerit: workspace.wantsMerit,
                  projected: workspace.projected, ignoreAid: Set(apps.filter(\.ignoreAid).map(\.id)))
    }
}

extension APIClient {
    /// The Timeline's extra fields: two reads, run together.
    func timelineExtras() async throws -> TimelineExtras {
        async let workspace: TimelineWorkspaceFields = get("/api/workspace")
        async let apps = timelineAidFlags()
        return try await TimelineExtras(workspace: workspace, apps: apps)
    }

    private func timelineAidFlags() async throws -> [TimelineAppAidFlag] {
        try await get("/api/applications", as: DataEnvelope<TimelineTrackerFlags>.self).data.apps
    }
}

/// Loads `TimelineExtras` for the screen and reloads them when the workspace or tracker changes.
@MainActor @Observable
final class TimelineExtrasModel {
    private(set) var extras: TimelineExtras?
    var error: APIError?

    /// `extras` shows the Timeline before the first load (previews).
    init(extras: TimelineExtras? = nil) {
        self.extras = extras
    }

    func load(api: APIClient) async {
        do {
            extras = try await api.timelineExtras()
            error = nil
        } catch {
            let wrapped = APIError.wrap(error)
            if case .cancelled = wrapped { return }
            self.error = wrapped
        }
    }
}
