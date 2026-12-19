import SwiftUI

/// Up to four applications, not yet submitted and soonest due first, with a link to all of them.
struct TodayApplicationsSection: View {
    let summary: TodayApplications
    let open: (TodayDestination) -> Void
    @Environment(WorkspaceStore.self) private var store

    var body: some View {
        Section {
            if summary.total > 0 {
                ForEach(summary.preview) { app in
                    Button { open(.application(app.id)) } label: { row(app) }
                        .buttonStyle(.plain)
                }
            } else {
                VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                    Text("Track a school to see its deadlines and status here.").foregroundStyle(Theme.muted)
                    Button("Add a school") { open(.applications) }.tint(Theme.accent)
                }
                .font(.forgeSans(.subheadline))
            }
        } header: {
            SectionHeader(title: "Applications", actionTitle: summary.total > 0 ? "View all \(summary.total)" : "View all") {
                open(.applications)
            }
        }
    }

    private func row(_ app: TodayApplicationPreview) -> some View {
        HStack(spacing: Theme.Spacing.sm) {
            SchoolLogo(name: app.name, path: app.logo, config: store.config, size: 32)
            VStack(alignment: .leading, spacing: 2) {
                Text(app.name).font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
                Text("\(app.round.rawValue.isEmpty ? "Not set" : app.round.label) · \(app.deadline.isEmpty ? "No deadline" : TimelineDates.shortDate(app.deadline))")
                    .font(.forgeSans(.footnote))
                    .foregroundStyle(Theme.muted)
            }
            Spacer(minLength: Theme.Spacing.xs)
            Text(app.statusLabel)
                .font(.forgeSans(.footnote).weight(.medium))
                .foregroundStyle(app.submitted ? Theme.success : Theme.body)
            Image(systemName: "chevron.right").font(.forgeSans(.footnote).weight(.semibold)).foregroundStyle(Theme.mutedSoft)
        }
        .contentShape(Rectangle())
    }
}
