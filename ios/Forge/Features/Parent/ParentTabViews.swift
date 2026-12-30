import SwiftUI

/// The tab chips, scrolling sideways when they don't fit.
struct ParentTabBar: View {
    let tabs: [(tab: ParentTab, count: Int?)]
    @Binding var selection: ParentTab

    var body: some View {
        ForgeSegments(
            label: "Sections", selection: $selection, options: tabs.map { ($0.tab, $0.tab.label) },
            counts: Dictionary(uniqueKeysWithValues: tabs.compactMap { item in item.count.map { (item.tab, $0) } })
        )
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
                    Text(app.name).font(.forge(.body, weight: .medium)).foregroundStyle(Theme.ink)
                    Text(subtitle).font(.forge(.subheadline)).foregroundStyle(Theme.mute)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if app.decision.state == .hidden {
                    Badge(text: "Posted", tone: Theme.warn)
                } else {
                    StatusBadge(status: app.status)
                }
            }
            if app.decision.state == .revealed || app.decision.state == .recorded, !app.decision.portalText.isEmpty {
                Text(app.decision.portalText).font(.forge(.subheadline)).foregroundStyle(Theme.ink)
            } else if let portal = app.portal, !portal.statusText.isEmpty {
                Text(portal.statusText).font(.forge(.subheadline)).foregroundStyle(Theme.body).lineLimit(3)
            }
            if let odds { chance(odds) }
            if !app.missing.isEmpty {
                Label("\(app.missing.count) missing: \(app.missing.joined(separator: ", "))", systemImage: "exclamationmark.circle")
                    .font(.forge(.subheadline))
                    .foregroundStyle(Theme.warn)
            }
            ForEach(app.followUps) { followUp in
                Label(followUp.due.isEmpty ? followUp.text : "\(followUp.text) · \(ForgeDates.short(followUp.due))", systemImage: "circle")
                    .font(.forge(.subheadline))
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
            Text("\(odds.percent)% chance").font(.forge(.subheadline, weight: .medium)).monospacedDigit().foregroundStyle(Theme.ink)
            Text("\(odds.low)–\(odds.high)%").font(.forge(.subheadline)).monospacedDigit().foregroundStyle(Theme.mute)
            if hasReasons {
                Button("Why") { showOdds = true }
                    .font(.forge(.subheadline))
                    .buttonStyle(.forgeLink)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var subtitle: String {
        let round = app.round == .none ? "" : app.round.label
        let date = ProgressWhen.text(for: app).text
        return [round, date].filter { !$0.isEmpty }.joined(separator: " · ")
    }
}
