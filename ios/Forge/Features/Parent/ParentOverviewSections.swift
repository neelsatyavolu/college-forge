import SwiftUI

/// Overview: what needs attention, the latest decisions and what's coming up (ParentSummary in
/// public/hub/ParentTabs.jsx). Each row opens the tab that explains it.
struct ParentOverviewSections: View {
    let plan: ParentPlan
    let total: Int
    let name: String
    let config: AppConfig
    let pick: (ParentTab) -> Void
    @State private var showsAll = false

    var body: some View {
        attentionSection
        decisionsSection
        Section {
            ParentDateRows(rows: Array(plan.dates.prefix(5)))
        } header: {
            header("Coming up", action: "All dates") { pick(.dates) }
        }
    }

    private var attentionSection: some View {
        let rows = showsAll ? plan.attention : Array(plan.attention.prefix(4))
        return Section {
            if rows.isEmpty {
                Text(total > 0
                     ? "No missing documents, overdue applications or open reminders in this view."
                     : "No applications shared yet. Schools will appear here when \(name) adds them.")
                    .foregroundStyle(Theme.mute)
            }
            ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                Button { pick(row.tab) } label: { attentionRow(row) }
                    .buttonStyle(.plain)
            }
            if plan.attention.count > 4 {
                Button(showsAll ? "Show fewer" : "Show all \(plan.attention.count) items") { withMotion { showsAll.toggle() } }.buttonStyle(.forgeLink)
            }
        } header: {
            header("Needs attention", action: "View progress") { pick(.progress) }
        }
    }

    private func attentionRow(_ row: ParentPlan.Attention) -> some View {
        HStack(spacing: Theme.Spacing.sm) {
            if let app = row.app {
                SchoolLogo(name: app.name, url: config.resolve(app.logo), size: 32)
            } else {
                Image(systemName: "flag").foregroundStyle(Theme.warn).frame(width: 32)
            }
            SideBySide(alignment: .center, spacing: Theme.Spacing.sm) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(row.title).font(.forge(.body, weight: .medium)).foregroundStyle(Theme.ink)
                    let detail = [row.app?.name, row.detail].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
                    if !detail.isEmpty { Text(detail).font(.forge(.subheadline)).foregroundStyle(Theme.mute) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Text(row.actionLabel).font(.forge(.subheadline)).foregroundStyle(Theme.ink)
            }
            Image(systemName: "chevron.right").font(.forge(.caption, weight: .semibold)).foregroundStyle(Theme.mute)
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
    }

    private var decisionsSection: some View {
        let updates = Array((plan.posted + plan.opened).prefix(3))
        return Section {
            if updates.isEmpty {
                Text("Decisions appear here after \(name) opens or records them.").foregroundStyle(Theme.mute)
            }
            ForEach(updates) { app in
                let result = ParentTabsLogic.outcome(app)
                HStack(spacing: Theme.Spacing.sm) {
                    SchoolLogo(name: app.name, url: config.resolve(app.logo), size: 32)
                    SideBySide(alignment: .center, spacing: Theme.Spacing.sm) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(app.name).font(.forge(.body, weight: .medium)).foregroundStyle(Theme.ink)
                            if result == nil { Text("\(name) opens this first.").font(.forge(.subheadline)).foregroundStyle(Theme.mute) }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        Badge(text: result?.label ?? "Posted", tone: result?.status.tone ?? Theme.ink, showsDot: true)
                    }
                }
                .accessibilityElement(children: .combine)
            }
        } header: {
            header("Decisions", action: "View decisions") { pick(.decisions) }
        } footer: { SectionNote {
            if !plan.waiting.isEmpty {
                Text("Waiting to hear from \(plan.waiting.count) \(plan.waiting.count == 1 ? "school" : "schools").")
            }
        } }
    }

    private func header(_ title: String, action: String, perform: @escaping () -> Void) -> some View {
        SectionHeader(title: title, actionTitle: action, action: perform)
    }
}

/// The dated rows shared by Overview and Dates.
struct ParentDateRows: View {
    let rows: [ParentTabsLogic.DateRow]
    /// Wide enough for "Jan 2, 2027", so every title starts at the same edge.
    @ScaledMetric(relativeTo: .footnote) private var dateWidth: CGFloat = 78

    var body: some View {
        if rows.isEmpty { Text("No upcoming dates have been shared.").foregroundStyle(Theme.mute) }
        ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
            SideBySide(spacing: Theme.Spacing.sm) {
                Text(ForgeDates.short(row.date)).font(.forge(.footnote)).monospacedDigit().foregroundStyle(Theme.mute)
                    .frame(minWidth: dateWidth, alignment: .leading)
                VStack(alignment: .leading, spacing: 2) {
                    Text(row.title).foregroundStyle(Theme.ink)
                    if !row.detail.isEmpty { Text(row.detail).font(.forge(.subheadline)).foregroundStyle(Theme.mute) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Text(ForgeDates.relative(row.date)).font(.forge(.caption)).foregroundStyle(Theme.mute)
            }
            .accessibilityElement(children: .combine)
        }
    }
}

/// Which aid forms each school needs and the next aid deadline ("Aid forms by school" in
/// public/hub/ParentDashboard.jsx). Never offers or award amounts; the server leaves them out.
struct ParentAidBySchoolSection: View {
    let schools: [AidSchool]

    var body: some View {
        Section {
            ForEach(schools) { school in
                HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.sm) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(school.name).font(.forge(.body, weight: .medium)).foregroundStyle(Theme.ink)
                        Text(ParentAidForms.forms(school)).font(.forge(.subheadline)).foregroundStyle(Theme.mute)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    if let next = ParentAidForms.nextAidDeadline(school) {
                        Text("Aid due \(next.date)").font(.forge(.subheadline)).monospacedDigit().foregroundStyle(Theme.body)
                    }
                }
                .accessibilityElement(children: .combine)
            }
        } header: {
            SectionTitle("Aid forms by school · \(schools.count)")
        }
    }
}

/// The wording on each "Aid forms by school" row.
enum ParentAidForms {
    static func forms(_ school: AidSchool) -> String {
        if school.ignoreAid { return "Not applying for aid" }
        let css = switch school.css {
        case .required: "CSS Profile"
        case .unknown: "CSS Profile: check the school's aid page"
        default: "CSS Profile not required"
        }
        return [css, school.idoc ? "IDOC" : ""].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    static func nextAidDeadline(_ school: AidSchool, today: String = ForgeDates.today()) -> AidDeadline? {
        school.deadlines.first { $0.kind == "aid" && $0.date >= today }
    }
}
