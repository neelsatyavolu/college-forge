import SwiftUI

/// What the portal said at the last check, its checklist, and "Check now".
/// While a decision is unopened the portal's own words are left out; they could give it away.
struct PortalStatusSection: View {
    let app: TrackedApplication
    @Environment(WorkspaceStore.self) private var store
    @Environment(PortalCheckModel.self) private var checks
    @State private var updatingLogin = false

    var body: some View {
        Section {
            summary
            if let failure = app.lastFailure, app.portal?.ok != false {
                Label("Latest check didn't finish: \(failure.error) (\(ForgeDates.ago(milliseconds: failure.at))). Showing the last good check.", systemImage: "exclamationmark.triangle")
                    .font(.forgeSans(.subheadline))
                    .foregroundStyle(Theme.danger)
            }
            if checks.duoAppID == app.id {
                DuoWaitingRow(code: checks.duoCode)
            } else if PortalPresentation.needsDuo(app) {
                Button {
                    Task { await checks.verifyDuo(app, store: store) }
                } label: {
                    Label("Verify with Duo", systemImage: "iphone.radiowaves.left.and.right")
                }
                .disabled(checks.isChecking(app.id) || checks.duoAppID != nil)
            }
            // Missing items show once, here: first in the checklist, which opens when anything is missing.
            if !checklistRows.isEmpty {
                DisclosureGroup(checklistTitle, isExpanded: checklistOpen) {
                    ForEach(Array(checklistRows.enumerated()), id: \.offset) { _, row in
                        PortalChecklistRow(item: row.item, missing: row.missing, notDueYet: row.notDueYet)
                    }
                }
            }
            if app.hasSavedPassword {
                Button {
                    Task { await checks.check([app], store: store) }
                } label: {
                    HStack {
                        Label(checks.isChecking(app.id) ? "Checking portal…" : "Check now", systemImage: "arrow.triangle.2.circlepath")
                        if checks.isChecking(app.id) { Spacer(); ProgressView() }
                    }
                }
                .disabled(checks.isChecking(app.id))
            }
            if let url = app.openablePortalURL {
                Link(destination: url) {
                    Label("Open \(app.portalName)", systemImage: "arrow.up.right.square")
                }
            }
        } header: {
            Text("Portal")
        } footer: {
            if app.hasSavedPassword {
                Text("Forge signs in to check this portal on your check schedule when automatic checks are on.")
            }
        }
        .sheet(isPresented: $updatingLogin) { PortalLoginSheet(app: app) }
    }

    /// The student's own open/closed choice; nil until they tap, so it opens when something is missing.
    @State private var checklistExpanded: Bool?

    private var checklistOpen: Binding<Bool> {
        Binding(get: { checklistExpanded ?? !app.missing.isEmpty }, set: { checklistExpanded = $0 })
    }

    private var checklistRows: [PortalChecklistOrder.Row] {
        PortalChecklistOrder.rows(checklist: app.portal?.checklist ?? [], missing: app.missing, notDueYet: app.notDueYet,
                                  decisionHidden: app.decision.state == .hidden)
    }

    private var checklistTitle: String {
        if app.decision.state == .hidden {
            return app.missing.isEmpty ? "Not due yet (\(app.notDueYet.count))" : "Missing (\(app.missing.count))"
        }
        let checklist = app.portal?.checklist ?? []
        let received = "\(checklist.filter(\.done).count) of \(checklist.count) received"
        if !app.missing.isEmpty { return "Checklist (\(app.missing.count) missing · \(received))" }
        return app.notDueYet.isEmpty ? "Checklist (\(received))" : "Checklist (\(received) · mid-year not due yet)"
    }

    @ViewBuilder private var summary: some View {
        if app.decision.state == .hidden {
            // The Decision section above covers it; the portal's words could give it away.
            EmptyView()
        } else if let portal = app.portal {
            if portal.ok {
                VStack(alignment: .leading, spacing: 2) {
                    if !portal.statusText.isEmpty {
                        Text("“\(portal.statusText)”").font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
                    }
                    if !portal.update.isEmpty {
                        Text(portal.update).font(.forgeSans(.subheadline)).foregroundStyle(Theme.body)
                    }
                    Text("Checked \(ForgeDates.ago(milliseconds: portal.checkedAt))").font(.forgeSans(.footnote)).foregroundStyle(Theme.muted)
                }
            } else {
                Label("\(PortalPresentation.errorText(portal)) · tried \(ForgeDates.ago(milliseconds: portal.checkedAt))", systemImage: "exclamationmark.triangle")
                    .foregroundStyle(Theme.danger)
                // A login problem opens the login form, in place of the service's "update it on the school's page".
                if PortalPresentation.isLoginProblem(portal) {
                    Button { updatingLogin = true } label: { Label("Update login", systemImage: "key") }
                }
            }
        } else if app.login != nil {
            Text("Login saved. The next check fills this in.").foregroundStyle(Theme.muted)
        } else {
            Text("Save the portal login below and Forge will check it for you.").foregroundStyle(Theme.muted)
        }
    }
}

/// While a Duo push waits: what to do on the phone, with Duo's number when it asks for one.
private struct DuoWaitingRow: View {
    let code: String?

    var body: some View {
        HStack(spacing: Theme.Spacing.sm) {
            if let code {
                VStack(alignment: .leading, spacing: 2) {
                    Text(code).font(.forgeNumber(.title, weight: .semibold)).foregroundStyle(Theme.ink).textSelection(.enabled)
                    Text("Enter this in Duo Mobile to approve the push.").font(.forgeSans(.subheadline)).foregroundStyle(Theme.body)
                }
            } else {
                Text("Sending a Duo push to your phone…").foregroundStyle(Theme.body)
            }
            Spacer()
            ProgressView()
        }
        .accessibilityElement(children: .combine)
    }
}

/// Orders the portal checklist for the detail screen: missing items first, then mid-year items not due yet,
/// then the rest, each group in portal order.
enum PortalChecklistOrder {
    struct Row: Hashable {
        let item: PortalItem
        let missing: Bool
        /// A mid-year item listed before Jan 5: not counted as missing yet.
        var notDueYet = false
    }

    /// While a decision is unopened the server sends no checklist (it could give the decision away), only the
    /// safe missing and not-due names, so those become name-only rows.
    static func rows(checklist: [PortalItem], missing: [String], notDueYet: [String] = [], decisionHidden: Bool) -> [Row] {
        if decisionHidden {
            let named = { (name: String) in PortalItem(item: name, status: "", date: "", done: false, optional: false) }
            return missing.map { Row(item: named($0), missing: true) } + notDueYet.map { Row(item: named($0), missing: false, notDueYet: true) }
        }
        let missingNames = Set(missing), laterNames = Set(notDueYet)
        let rows = checklist.map { item in
            let missing = !item.done && !item.optional && missingNames.contains(item.item)
            return Row(item: item, missing: missing, notDueYet: !missing && !item.done && laterNames.contains(item.item))
        }
        return rows.filter(\.missing) + rows.filter(\.notDueYet) + rows.filter { !$0.missing && !$0.notDueYet }
    }
}

private struct PortalChecklistRow: View {
    let item: PortalItem
    var missing = false
    var notDueYet = false

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.sm) {
            Image(systemName: item.done ? "checkmark.circle.fill" : "circle")
                .foregroundStyle(item.done ? Theme.success : (item.optional || notDueYet ? Theme.mutedSoft : Theme.amber))
            VStack(alignment: .leading, spacing: 1) {
                Text(item.item).foregroundStyle(Theme.ink)
                let detail = [item.status, ForgeDates.short(item.date), item.optional ? "Optional" : ""].filter { !$0.isEmpty }
                if missing {
                    // "Missing" sits under the name rather than in a trailing badge, so long names wrap freely.
                    Text(detail.isEmpty ? "Missing" : "Missing · \(detail.joined(separator: " · "))")
                        .font(.forgeSans(.footnote).weight(.medium))
                        .foregroundStyle(Theme.amber)
                } else if notDueYet {
                    // Muted, not amber: mid-year grades can't be sent before first semester ends.
                    Text(([PortalPresentation.notDueNote] + detail).joined(separator: " · "))
                        .font(.forgeSans(.footnote))
                        .foregroundStyle(Theme.muted)
                } else if !detail.isEmpty {
                    Text(detail.joined(separator: " · ")).font(.forgeSans(.footnote)).foregroundStyle(Theme.muted)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}
