import SwiftUI

/// The aid estimate (SAI, Pell, budget, each shortlist school's price) and the FAFSA / CSS Profile steps, from
/// GET /api/aid (public/hub/AidEstimate.jsx). Hidden when the student said they aren't applying for aid.
struct AidEstimateSection: View {
    @Binding var error: APIError?
    @Environment(WorkspaceStore.self) private var store
    @Environment(Router.self) private var router
    @State private var reply: AidEstimateReply?
    @State private var loadError: String?
    @State private var editing = false

    var body: some View {
        Group {
            if let reply, let estimate = reply.estimate {
                if estimate.status != "not_applying" {
                    estimateSection(estimate, reply: reply)
                    AidStepsSection(steps: reply.checklist) {
                        router.openChat(prompt: "Help me fill out the FAFSA and CSS Profile step by step, using my aid details and my schools.")
                    }
                }
            } else {
                Section {
                    if let loadError {
                        Text(loadError).foregroundStyle(Theme.danger)
                        Button("Try again") { Task { await load() } }
                    } else {
                        Text("Loading your aid estimate…").foregroundStyle(Theme.muted)
                    }
                } header: {
                    ApplicationsSectionHeader(title: "Aid estimate", count: nil, tone: nil)
                }
            }
        }
        .task(id: store.workspace.revision) { await load() }
        .sheet(isPresented: $editing) {
            if let reply {
                AidDetailsForm(saved: reply.details, why: reply.why) { await save($0) }
            }
        }
    }

    @ViewBuilder
    private func estimateSection(_ estimate: AidEstimate, reply: AidEstimateReply) -> some View {
        Section {
            if estimate.status == "ok" {
                AidStatRow(title: "Student Aid Index (\(estimate.awardYear))", value: AidEstimateFormat.range(estimate.sai, AidEstimateFormat.index),
                           detail: "Roughly what the FAFSA expects your family to pay a year. 0 or below means the most federal aid.")
                AidStatRow(title: "Pell Grant", value: AidEstimateFormat.pell(estimate.pell), detail: AidEstimateFormat.pellDetail(estimate.pell))
                AidStatRow(title: "Your budget", value: AidEstimateFormat.budget(estimate.budgetCap), detail: "From your list preferences, per year.")
            } else if let first = estimate.assumptions.first {
                Text(first).font(.forgeSans(.subheadline)).foregroundStyle(Theme.body)
            }
            if estimate.schools.isEmpty {
                Text("Add schools to Your shortlist to see each one's estimated price.").foregroundStyle(Theme.muted)
            }
            ForEach(estimate.schools) { AidSchoolPriceRow(school: $0, showFit: estimate.budgetCap != nil) }
            Button(AidEstimateFormat.detailsToggle(given: reply.details.count)) { editing = true }
            if estimate.status == "ok" {
                DisclosureGroup("How this is estimated") {
                    ForEach(estimate.assumptions, id: \.self) { Text($0).font(.forgeSans(.subheadline)).foregroundStyle(Theme.body) }
                    Text("An estimate from the official 2027-28 federal formula, not an offer. Schools' own aid and the CSS Profile can differ.")
                        .font(.forgeSans(.subheadline)).foregroundStyle(Theme.muted)
                    if let url = URL(string: estimate.source), !estimate.source.isEmpty {
                        Link("The formula guide", destination: url).font(.forgeSans(.subheadline))
                    }
                }
            }
        } header: {
            ApplicationsSectionHeader(title: "Aid estimate", count: nil, tone: nil)
        }
    }

    private func load() async {
        do {
            reply = try await store.api.aidEstimate()
            loadError = nil
        } catch {
            if reply == nil { loadError = APIError.wrap(error).message }
        }
    }

    /// Returns true when saved; the form closes itself then.
    private func save(_ draft: AidDetailsDraft) async -> Bool {
        do {
            try await store.api.saveAidDetails(draft.patch)
            Haptics.success()
            await store.refresh()
            await load()
            return true
        } catch {
            self.error = APIError.wrap(error)
            Haptics.error()
            return false
        }
    }
}

private struct AidStatRow: View {
    let title: String
    let value: String
    let detail: String

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title.uppercased()).font(.forgeEyebrow).foregroundStyle(Theme.muted)
            Text(value).font(.forgeNumber(.title3)).foregroundStyle(Theme.ink)
            Text(detail).font(.forgeSans(.footnote)).foregroundStyle(Theme.muted)
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
    }
}

private struct AidSchoolPriceRow: View {
    let school: SchoolAidEstimate
    let showFit: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text(school.name).font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
                Spacer()
                if showFit, let fit = AidEstimateFormat.fit(school.fitsBudget) {
                    Badge(text: fit.label, tone: tone(fit.fit))
                }
            }
            HStack(spacing: Theme.Spacing.md) {
                price("Cost", school.coa.map(AidEstimateFormat.money) ?? "—")
                price("You'd pay", school.netPrice.map { AidEstimateFormat.range($0) } ?? "—")
            }
            Text("\(AidEstimateFormat.basis(school.basis)). \(school.note)").font(.forgeSans(.footnote)).foregroundStyle(Theme.muted)
        }
        .padding(.vertical, 2)
    }

    private func price(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label.uppercased()).font(.forgeEyebrow).foregroundStyle(Theme.muted)
            Text(value).font(.forgeNumber(.subheadline)).foregroundStyle(Theme.ink)
        }
    }

    private func tone(_ fit: AidEstimateFormat.Fit) -> Color {
        switch fit {
        case .fits: Theme.teal
        case .close: Theme.amber
        case .over: Theme.danger
        }
    }
}
