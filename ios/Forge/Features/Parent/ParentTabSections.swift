import SwiftUI

/// Portals: each linked portal with what it still needs and every checklist item; schools with none below.
/// Never a login or a portal link.
struct ParentPortalsSections: View {
    let apps: [TrackedApplication]
    let extras: [String: ParentAppExtra]
    let name: String
    let config: AppConfig

    var body: some View {
        let groups = ParentTabsLogic.portals(apps, extras: extras)
        Section {
            if groups.linked.isEmpty {
                Text("\(name) hasn't linked any portals yet.").foregroundStyle(Theme.muted)
            }
            ForEach(groups.linked) { app in
                ParentPortalCard(app: app, name: name, logo: config.resolve(app.logo))
            }
        }
        if !groups.unlinked.isEmpty {
            Section {
                ForEach(groups.unlinked) { app in
                    LabeledContent(app.name, value: meta(app))
                }
            } header: {
                Text("No portal linked yet · \(groups.unlinked.count)")
            } footer: {
                Text("Forge can't see what these schools have received until \(name) adds the portal login.")
            }
        }
    }

    private func meta(_ app: TrackedApplication) -> String {
        [app.round == .none ? "" : app.round.label, app.statusLabel].filter { !$0.isEmpty }.joined(separator: " · ")
    }
}

private struct ParentPortalCard: View {
    let app: TrackedApplication
    let name: String
    let logo: URL?

    private var checklist: [PortalItem] { app.portal?.checklist ?? [] }

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            HStack(spacing: Theme.Spacing.sm) {
                SchoolLogo(name: app.name, url: logo, size: 32)
                VStack(alignment: .leading, spacing: 2) {
                    Text(app.name).font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
                    Text(subtitle).font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Badge(text: pill, tone: !app.missing.isEmpty ? Theme.amber : allReceived ? Theme.success : Theme.mutedSoft)
            }
            if app.decision.state == .hidden {
                Text("A decision is posted. The result stays private until \(name) opens it.").font(.forgeSans(.subheadline)).foregroundStyle(Theme.body)
            } else if let note = portalNote {
                Text(note).font(.forgeSans(.subheadline)).foregroundStyle(Theme.body)
            }
            ForEach(app.missing, id: \.self) { item in
                Label(item, systemImage: "exclamationmark.circle").font(.forgeSans(.subheadline)).foregroundStyle(Theme.amber)
            }
            if !checklist.isEmpty {
                DisclosureGroup("\(checklist.filter(\.done).count) of \(checklist.count) items received") {
                    ForEach(Array(checklist.enumerated()), id: \.offset) { _, item in
                        ParentChecklistRow(item: item)
                    }
                }
                .font(.forgeSans(.subheadline))
                .tint(Theme.ink)
            }
        }
        .padding(.vertical, 2)
    }

    private var allReceived: Bool { !checklist.isEmpty && checklist.allSatisfy(\.done) }

    private var pill: String {
        if !app.missing.isEmpty { return "\(app.missing.count) missing" }
        if app.decision.state == .hidden { return "Posted" }
        if app.portal == nil { return "Unavailable" }
        return allReceived ? "All received" : "No missing items"
    }

    private var portalNote: String? {
        guard let portal = app.portal else { return nil }
        let text = portal.update.isEmpty ? portal.statusText : portal.update
        return text.isEmpty ? nil : text
    }

    private var subtitle: String {
        let checked = app.portal.map { "checked \(ForgeDates.ago(milliseconds: $0.checkedAt))" } ?? "checklist not available yet"
        return [app.portalName, checked, app.round == .none ? "" : app.round.label].filter { !$0.isEmpty }.joined(separator: " · ")
    }
}

private struct ParentChecklistRow: View {
    let item: PortalItem

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.xs) {
            Image(systemName: item.done ? "checkmark.circle.fill" : "circle")
                .foregroundStyle(item.done ? Theme.success : Theme.muted)
                .accessibilityLabel(item.done ? "Received" : "Not received")
            VStack(alignment: .leading, spacing: 0) {
                Text(item.item).foregroundStyle(item.done ? Theme.muted : Theme.ink)
                let notes = [item.optional ? "optional" : "", !item.done ? item.status : ""].filter { !$0.isEmpty }
                if !notes.isEmpty { Text(notes.joined(separator: " · ")).font(.forgeSans(.caption)).foregroundStyle(Theme.muted) }
            }
        }
        .font(.forgeSans(.subheadline))
        .accessibilityElement(children: .combine)
    }
}

/// Decisions: opened or recorded ones, posted but not opened (never what they say), then still waiting.
struct ParentDecisionsSections: View {
    let plan: ParentPlan
    let extras: [String: ParentAppExtra]
    let name: String

    var body: some View {
        Section {
            if plan.opened.isEmpty { Text("No decisions opened yet.").foregroundStyle(Theme.muted) }
            ForEach(plan.opened) { app in
                if let outcome = ParentTabsLogic.outcome(app) { decidedRow(app, outcome) }
            }
        }
        if !plan.posted.isEmpty {
            Section {
                ForEach(plan.posted) { app in
                    LabeledContent(app.name, value: app.round == .none ? "" : app.round.label)
                }
            } header: {
                Text("Posted, not opened yet · \(plan.posted.count)")
            } footer: {
                Text("These results stay private until \(name) opens them.")
            }
        }
        if !plan.waiting.isEmpty {
            Section("Still waiting · \(plan.waiting.count)") {
                ForEach(plan.waiting) { app in waitingRow(app) }
            }
        }
    }

    private func decidedRow(_ app: TrackedApplication, _ outcome: ParentOutcome) -> some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xxs) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(app.name).font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
                    if app.round != .none { Text(app.round.label).font(.forgeSans(.caption)).foregroundStyle(Theme.muted) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Badge(text: outcome.label, tone: outcome.status.tone, showsDot: true)
            }
            let words = app.decision.portalText.trimmingCharacters(in: .whitespacesAndNewlines)
            if !words.isEmpty, words.lowercased() != outcome.label.lowercased() {
                Text("“\(words)”").font(.forgeSans(.subheadline)).foregroundStyle(Theme.body)
            }
            if !app.decisionNote.isEmpty {
                Text("\(Text("\(name):").bold()) \(app.decisionNote)").font(.forgeSans(.subheadline))
            }
        }
        .foregroundStyle(Theme.body)
        .padding(.vertical, 2)
    }

    private func waitingRow(_ app: TrackedApplication) -> some View {
        let when = ParentTabsLogic.decisionWhen(app, extra: extras[app.id])
        let odds = extras[app.id]?.odds
        let meta = [when.isEmpty ? "Decision date unknown" : "Decision \(when)", odds.map { "\($0.percent)% chance" } ?? ""]
            .filter { !$0.isEmpty }.joined(separator: " · ")
        return VStack(alignment: .leading, spacing: 2) {
            Text(app.name).font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
            Text([app.status == .deferred ? "Regular Decision" : app.round == .none ? "" : app.round.label, app.statusLabel].filter { !$0.isEmpty }.joined(separator: " · "))
                .font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
            Text(meta).font(.forgeSans(.subheadline)).monospacedDigit().foregroundStyle(Theme.body)
        }
        .accessibilityElement(children: .combine)
    }
}

/// Dates: deadlines still to meet, follow-ups, aid forms and expected decision dates, soonest first.
struct ParentDatesSection: View {
    let rows: [ParentTabsLogic.DateRow]

    var body: some View {
        Section { ParentDateRows(rows: rows) }
    }
}
