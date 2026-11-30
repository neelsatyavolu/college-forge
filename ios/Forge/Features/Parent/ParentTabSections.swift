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
                    Text(app.name).font(.body.weight(.medium)).foregroundStyle(Theme.ink)
                    Text(subtitle).font(.caption).foregroundStyle(Theme.muted)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Badge(text: pill, tone: !app.missing.isEmpty ? Theme.amber : checklist.isEmpty ? Theme.mutedSoft : Theme.success)
            }
            if app.decision.state == .hidden {
                Text("A decision is posted. It shows here once \(name) opens it.").font(.subheadline).foregroundStyle(Theme.body)
            } else if let note = portalNote {
                Text(note).font(.subheadline).foregroundStyle(Theme.body)
            }
            ForEach(app.missing, id: \.self) { item in
                Label(item, systemImage: "exclamationmark.circle").font(.subheadline).foregroundStyle(Theme.amber)
            }
            if !checklist.isEmpty {
                DisclosureGroup("\(checklist.filter(\.done).count) of \(checklist.count) items received") {
                    ForEach(Array(checklist.enumerated()), id: \.offset) { _, item in
                        ParentChecklistRow(item: item)
                    }
                }
                .font(.subheadline)
                .tint(Theme.ink)
            }
        }
        .padding(.vertical, 2)
    }

    private var pill: String {
        if !app.missing.isEmpty { return "\(app.missing.count) missing" }
        return checklist.isEmpty ? app.statusLabel : "All received"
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
                if !notes.isEmpty { Text(notes.joined(separator: " · ")).font(.caption).foregroundStyle(Theme.muted) }
            }
        }
        .font(.subheadline)
        .accessibilityElement(children: .combine)
    }
}

/// Decisions: opened or recorded ones, posted but not opened (never what they say), then still waiting.
struct ParentDecisionsSections: View {
    let apps: [TrackedApplication]
    let extras: [String: ParentAppExtra]
    let name: String

    var body: some View {
        let groups = ParentTabsLogic.decisions(apps)
        Section {
            if groups.decided.isEmpty { Text("No decisions opened yet.").foregroundStyle(Theme.muted) }
            ForEach(groups.decided) { app in
                if let outcome = ParentTabsLogic.outcome(app) { decidedRow(app, outcome) }
            }
        }
        if !groups.posted.isEmpty {
            Section {
                ForEach(groups.posted) { app in
                    LabeledContent(app.name, value: app.round == .none ? "" : app.round.label)
                }
            } header: {
                Text("Posted, not opened yet · \(groups.posted.count)")
            } footer: {
                Text("\(name) gets to open these first. What they say shows here after.")
            }
        }
        if !groups.waiting.isEmpty {
            Section("Still waiting · \(groups.waiting.count)") {
                ForEach(groups.waiting) { app in waitingRow(app) }
            }
        }
    }

    private func decidedRow(_ app: TrackedApplication, _ outcome: ParentOutcome) -> some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xxs) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(app.name).font(.body.weight(.medium)).foregroundStyle(Theme.ink)
                    if app.round != .none { Text(app.round.label).font(.caption).foregroundStyle(Theme.muted) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Badge(text: outcome.label, tone: outcome.status.tone, showsDot: true)
            }
            let words = app.decision.portalText.trimmingCharacters(in: .whitespacesAndNewlines)
            if !words.isEmpty, words.lowercased() != outcome.label.lowercased() {
                Text("“\(words)”").font(.subheadline).foregroundStyle(Theme.body)
            }
            if !app.decisionNote.isEmpty {
                Text("\(Text("\(name):").bold()) \(app.decisionNote)").font(.subheadline)
            }
        }
        .foregroundStyle(Theme.body)
        .padding(.vertical, 2)
    }

    private func waitingRow(_ app: TrackedApplication) -> some View {
        let when = ParentTabsLogic.decisionWhen(app)
        let odds = extras[app.id]?.odds
        let meta = [when.isEmpty ? "Decision date unknown" : "Decision \(when)", odds.map { "\($0.percent)% chance" } ?? ""]
            .filter { !$0.isEmpty }.joined(separator: " · ")
        return VStack(alignment: .leading, spacing: 2) {
            Text(app.name).font(.body.weight(.medium)).foregroundStyle(Theme.ink)
            Text([app.round == .none ? "" : app.round.label, app.statusLabel].filter { !$0.isEmpty }.joined(separator: " · "))
                .font(.caption).foregroundStyle(Theme.muted)
            Text(meta).font(.subheadline).monospacedDigit().foregroundStyle(Theme.body)
        }
        .accessibilityElement(children: .combine)
    }
}

/// Dates: deadlines still to meet and expected decision dates, soonest first.
struct ParentDatesSection: View {
    let rows: [ParentTabsLogic.DateRow]

    var body: some View {
        Section {
            if rows.isEmpty { Text("No upcoming dates.").foregroundStyle(Theme.muted) }
            ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.sm) {
                    Text(ForgeDates.short(row.date)).font(.footnote).monospacedDigit().foregroundStyle(Theme.muted)
                        .frame(minWidth: 56, alignment: .leading)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(row.title).foregroundStyle(Theme.ink)
                        if !row.detail.isEmpty { Text(row.detail).font(.subheadline).foregroundStyle(Theme.muted) }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Text(ForgeDates.relative(row.date)).font(.caption).foregroundStyle(Theme.muted)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }
}
