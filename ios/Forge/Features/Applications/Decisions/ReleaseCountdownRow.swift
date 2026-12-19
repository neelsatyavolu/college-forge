import SwiftUI

/// One release coming out soon: the schools, a ticking clock, what Forge will do at zero, and portal
/// links once it's out (public/hub/Decisions.jsx ReleaseCountdown).
struct ReleaseCountdownRow: View {
    let group: DecisionCountdown.Group
    let run: DecisionCountdown.Run?
    let watched: Bool
    @Environment(WorkspaceStore.self) private var store

    var body: some View {
        SwiftUI.TimelineView(.periodic(from: .now, by: 1)) { context in
            row(now: context.date)
        }
    }

    private func row(now: Date) -> some View {
        let left = group.at.timeIntervalSince(now)
        return VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                HStack(alignment: .center, spacing: Theme.Spacing.sm) {
                    logos
                    Text(DecisionCountdown.joinNames(group.apps.map(\.name)))
                        .font(.forgeDisplay(.headline))
                        .foregroundStyle(Theme.ink)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Text(DecisionCountdown.clock(left))
                        .font(.forgeNumber(.title2))
                        .monospacedDigit()
                        .foregroundStyle(Theme.accent)
                        .accessibilityLabel(left > 0 ? "Time left \(DecisionCountdown.clock(left))" : "Out now")
                }
                Text(DecisionCountdown.status(group: group, now: now, run: run, watched: watched, when: when))
                    .font(.forgeSans(.footnote))
                    .foregroundStyle(Theme.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if left <= 0 { links }
            }
            .padding(.vertical, Theme.Spacing.xxs)
    }

    private var when: String {
        group.at.formatted(.dateTime.hour().minute().timeZone(.specificName(.short)))
    }

    private var logos: some View {
        HStack(spacing: -Theme.Spacing.xs) {
            ForEach(group.apps) { app in
                SchoolLogo(name: app.name, path: app.logo, config: store.config, size: 32, bleedsFilledTiles: true)
            }
        }
        .accessibilityHidden(true)
    }

    @ViewBuilder private var links: some View {
        ForEach(group.apps) { app in
            if let url = app.openablePortalURL {
                Link(destination: url) {
                    Label(group.apps.count > 1 ? "Open the \(app.name) portal" : DecisionLogic.portalLabel(app),
                          systemImage: "arrow.up.right.square")
                }
                .font(.forgeSans(.subheadline).weight(.medium))
                .buttonStyle(.borderless)
            }
        }
    }
}
