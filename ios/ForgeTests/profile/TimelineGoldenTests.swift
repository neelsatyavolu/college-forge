import Foundation
import Testing
@testable import Forge

/// The Swift Timeline against the web's: timeline-golden.json holds synthetic workspaces and what
/// public/hub/timeline-plan.js and writing-schedule.js return for them (regenerate with
/// `node ios/ForgeTests/profile/timeline-golden.gen.cjs`).
struct TimelineGoldenTests {
    struct Week: Codable, Equatable {
        struct Item: Codable, Equatable { let id: String; let school: String; let steps: [String] }
        let index: Int; let start: String; let end: String; let words: Int; let items: [Item]
    }
    struct EssayShape: Codable, Equatable {
        let id: String; let label: String; let state: String; let behind: Bool
        let outline: String?; let draft: String?; let final: String?
    }
    struct GroupShape: Codable, Equatable {
        let key: String; let kind: String; let title: String; let slug: String?; let finishBy: String?
        let deadline: String?; let essays: [EssayShape]; let finished: [String]
    }
    struct Schedule: Codable, Equatable {
        let pace: Int; let startsOn: String?; let groups: [GroupShape]; let weeks: [Week]; let thisWeek: Week; let steps: [String]
    }
    struct Event: Codable, Equatable {
        let date: String; let kind: String; let title: String; let sub: String; let past: Bool; let est: Bool; let mine: Bool
        let label: String?; let form: String?; let slug: String?; let tone: String?
    }
    struct Month: Codable, Equatable { let key: String; let label: String; let todayAt: Int; let events: [Event] }
    struct Round: Codable, Equatable { let slug: String; let title: String; let options: [String] }
    struct Dates: Codable, Equatable { let months: [Month]; let needsRound: [Round]; let aid: [Event] }
    struct Expected: Codable { let schedule: Schedule; let timeline: Dates }

    struct Case: Sendable, CustomTestStringConvertible {
        let name: String
        let today: String
        let workspace: Data
        let apps: Data
        let expected: Data
        var testDescription: String { name }
    }

    static let cases: [Case] = {
        guard let data = try? Fixture.data("timeline-golden"),
              let list = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else { return [] }
        return list.compactMap { raw in
            guard let name = raw["name"] as? String, let today = raw["today"] as? String,
                  let ws = try? JSONSerialization.data(withJSONObject: raw["workspace"] ?? [:]),
                  let apps = try? JSONSerialization.data(withJSONObject: raw["apps"] ?? []),
                  let expected = try? JSONSerialization.data(withJSONObject: raw["expected"] ?? [:]) else { return nil }
            return Case(name: name, today: today, workspace: ws, apps: apps, expected: expected)
        }
    }()

    @Test func goldenFileLoads() {
        #expect(Self.cases.count >= 19)
    }

    @Test(arguments: cases)
    func matchesTheWeb(_ c: Case) throws {
        let workspace = try JSONDecoder().decode(Workspace.self, from: c.workspace)
        let fields = try JSONDecoder().decode(TimelineWorkspaceFields.self, from: c.workspace)
        let apps = try JSONDecoder().decode([TrackedApplication].self, from: c.apps)
        let flags = try JSONDecoder().decode([TimelineAppAidFlag].self, from: c.apps)
        let extras = TimelineExtras(workspace: fields, apps: flags)
        let expected = try JSONDecoder().decode(Expected.self, from: c.expected)

        let plan = WritingSchedule.build(.init(workspace: workspace, status: extras.essayStatus), apps: apps, today: c.today)
        let schedule = Self.shape(plan)
        #expect(schedule.groups == expected.schedule.groups)
        #expect(schedule.weeks == expected.schedule.weeks)
        #expect(schedule.thisWeek == expected.schedule.thisWeek)
        #expect(schedule.steps == expected.schedule.steps)
        #expect(schedule.pace == expected.schedule.pace)
        #expect(schedule.startsOn == expected.schedule.startsOn)

        let dates = Self.shape(TimelinePlan.build(workspace: workspace, apps: apps, extras: extras, today: c.today))
        #expect(dates.months.map(\.key) == expected.timeline.months.map(\.key))
        for (mine, theirs) in zip(dates.months, expected.timeline.months) { #expect(mine == theirs) }
        #expect(dates.needsRound == expected.timeline.needsRound)
        #expect(dates.aid == expected.timeline.aid)
    }

    // MARK: Shapes (the same fields the generator writes)

    static func shape(_ week: WritingPlanWeek) -> Week {
        Week(index: week.index, start: week.start, end: week.end, words: week.words,
             items: week.items.map { .init(id: $0.id, school: $0.school, steps: $0.steps.map { "\($0.step.rawValue)@\($0.by)" }) })
    }

    static func kindName(_ kind: EssayGroup.Kind) -> String {
        switch kind {
        case .common: "common"
        case .uc: "uc"
        case .school: "school"
        case .orphan: "orphan"
        }
    }

    static func shape(_ plan: WritingPlan) -> Schedule {
        let groups = plan.groups.map { g in
            GroupShape(key: g.key, kind: kindName(g.kind), title: g.title, slug: g.slug, finishBy: g.finishBy,
                       deadline: g.deadline.map { "\($0.plan)@\($0.date)\($0.assumed ? "?" : "")" },
                       essays: g.essays.map { e in
                           EssayShape(id: e.id, label: e.label, state: e.state.rawValue, behind: e.behind,
                                      outline: e.targets[.outline], draft: e.targets[.draft], final: e.targets[.final])
                       },
                       finished: g.finished.map(\.id))
        }
        return Schedule(pace: plan.pace, startsOn: plan.startsOn, groups: groups, weeks: plan.weeks.map(shape),
                        thisWeek: shape(plan.thisWeek),
                        steps: TimelineSteps.planSteps(plan).map { "\($0.date) \($0.step.rawValue) \($0.essayID)" })
    }

    static func shape(_ e: TimelineEvent) -> Event {
        Event(date: e.date, kind: e.kind.rawValue, title: e.title, sub: e.sub, past: e.past, est: e.est, mine: e.mine,
              label: e.label, form: e.form?.id, slug: e.slug, tone: e.tone)
    }

    static func shape(_ d: TimelineDateList) -> Dates {
        Dates(months: d.months.map { Month(key: $0.key, label: $0.label, todayAt: $0.todayAt, events: $0.events.map(shape)) },
              needsRound: d.needsRound.map { Round(slug: $0.slug, title: $0.title, options: $0.options.map { "\($0.plan)@\($0.date)" }) },
              aid: d.aid.map(shape))
    }
}
