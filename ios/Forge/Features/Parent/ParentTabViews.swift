import SwiftUI

/// Submitted, missing items, decisions in and the next deadline, over the tabs.
struct ParentSummaryStrip: View {
    let summary: ParentTabsLogic.Summary

    var body: some View {
        Grid(alignment: .leading, horizontalSpacing: Theme.Spacing.md, verticalSpacing: Theme.Spacing.sm) {
            GridRow {
                stat("Submitted", "\(summary.submitted) of \(summary.total)")
                stat("Missing items", "\(summary.missing)")
            }
            GridRow {
                stat("Decisions in", "\(summary.decided)")
                stat("Next deadline", summary.nextDeadline.map { ForgeDates.short($0) } ?? "—", detail: summary.nextName)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, Theme.Spacing.xxs)
    }

    private func stat(_ label: String, _ value: String, detail: String? = nil) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Eyebrow(text: label)
            Text(value).font(.forgeNumber(.title3)).foregroundStyle(Theme.ink)
            if let detail, !detail.isEmpty {
                Text(detail).font(.caption).foregroundStyle(Theme.muted).lineLimit(2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// The tab chips, scrolling sideways when they don't fit.
struct ParentTabBar: View {
    let tabs: [(tab: ParentTab, count: Int?)]
    @Binding var selection: ParentTab

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Theme.Spacing.xs) {
                ForEach(tabs, id: \.tab) { item in
                    chip(item.tab, count: item.count)
                }
            }
            .padding(.vertical, Theme.Spacing.xxs)
        }
    }

    private func chip(_ tab: ParentTab, count: Int?) -> some View {
        let selected = tab == selection
        return Button {
            selection = tab
            Haptics.selection()
        } label: {
            HStack(spacing: Theme.Spacing.xxs) {
                Text(tab.label)
                if let count { Text("\(count)").monospacedDigit().foregroundStyle(selected ? Theme.canvas.opacity(0.8) : Theme.muted) }
            }
            .font(.subheadline.weight(.medium))
            .foregroundStyle(selected ? Theme.canvas : Theme.ink)
            .padding(.horizontal, Theme.Spacing.sm)
            .padding(.vertical, Theme.Spacing.xs)
            .background(selected ? Theme.ink : Theme.fill, in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? [.isSelected, .isButton] : .isButton)
    }
}

/// One application on Progress: status, round, deadline, chance, what's missing and any to-dos.
struct ParentApplicationRow: View {
    let app: TrackedApplication
    let logo: URL?
    let odds: AdmissionOdds?
    /// Full only: the AI's reasons quote the profile.
    let showsReasons: Bool
    @State private var showOdds = false

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            HStack(spacing: Theme.Spacing.sm) {
                SchoolLogo(name: app.name, url: logo, size: 36)
                VStack(alignment: .leading, spacing: 2) {
                    Text(app.name).font(.body.weight(.medium)).foregroundStyle(Theme.ink)
                    Text(subtitle).font(.subheadline).foregroundStyle(Theme.muted)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                StatusBadge(status: app.status)
            }
            if app.decision.state == .revealed || app.decision.state == .recorded, !app.decision.portalText.isEmpty {
                Text(app.decision.portalText).font(.subheadline).foregroundStyle(Theme.ink)
            } else if let portal = app.portal, !portal.statusText.isEmpty {
                Text(portal.statusText).font(.subheadline).foregroundStyle(Theme.body).lineLimit(3)
            }
            if let odds { chance(odds) }
            if !app.missing.isEmpty {
                Label("\(app.missing.count) missing: \(app.missing.joined(separator: ", "))", systemImage: "exclamationmark.circle")
                    .font(.subheadline)
                    .foregroundStyle(Theme.amber)
            }
            ForEach(app.followUps) { followUp in
                Label(followUp.due.isEmpty ? followUp.text : "\(followUp.text) · \(followUp.due)", systemImage: "circle")
                    .font(.subheadline)
                    .foregroundStyle(Theme.body)
            }
        }
        .padding(.vertical, 2)
        .sheet(isPresented: $showOdds) {
            if let odds { ShortlistOddsSheet(name: app.name, odds: odds).presentationDetents([.medium, .large]) }
        }
    }

    private var hasReasons: Bool {
        guard showsReasons, let odds else { return false }
        return !odds.summary.isEmpty || !odds.factors.isEmpty
    }

    private func chance(_ odds: AdmissionOdds) -> some View {
        HStack(spacing: Theme.Spacing.xs) {
            Text("\(odds.percent)% chance").font(.subheadline.weight(.medium)).monospacedDigit().foregroundStyle(Theme.ink)
            Text("\(odds.low)–\(odds.high)%").font(.subheadline).monospacedDigit().foregroundStyle(Theme.muted)
            if hasReasons {
                Button("Why") { showOdds = true }
                    .font(.subheadline)
                    .buttonStyle(.borderless)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var subtitle: String {
        let round = app.round == .none ? "" : app.round.label
        let date = app.deadline.isEmpty ? "" : "Due \(ForgeDates.short(app.deadline))"
        return [round, date].filter { !$0.isEmpty }.joined(separator: " · ")
    }
}
