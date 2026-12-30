import SwiftUI

/// Push this on the Colleges tab to show the scattergrams.
struct ScattergramsRoute: Hashable {}

/// Where past applicants from the student's high school landed, by GPA and SAT: every college on the list, and any
/// other school looked up from a connected Scoir or Maia. Connecting needs a computer's browser.
struct ScattergramsView: View {
    @Environment(WorkspaceStore.self) private var store
    @State private var model: ScattergramsModel?

    var body: some View {
        Group {
            if let model { ScattergramsContent(model: model) } else { LoadingView(label: "Loading scattergrams…") }
        }
        .forgeBar("Scattergrams")
        .navigationBarTitleDisplayMode(.inline)
        .forgeScreenBackground()
        .onAppear {
            if model == nil { model = ScattergramsModel(api: store.api, onSignedOut: { store.onSignedOut?() }) }
        }
    }
}

private struct ScattergramsContent: View {
    private static let othersPage = 12

    @Bindable var model: ScattergramsModel
    @Environment(WorkspaceStore.self) private var store
    @Environment(\.scenePhase) private var scenePhase
    @State private var query = ""
    /// Any school matching the search, from the college catalog; only used while connected.
    @State private var found: [College] = []
    @State private var othersShown = Self.othersPage
    @State private var confirmingDelete = false
    @State private var confirmingDisconnect = false
    @State private var busy = false

    var body: some View {
        content
            // Also runs on coming back to the app, since connecting happens on a computer.
            .task(id: scenePhase == .active) { if scenePhase == .active { await model.load() } }
            .toolbar {
                if model.doc != nil {
                    ForgeBarItem(placement: .topBarTrailing) {
                        Menu {
                            Button("Delete saved data", systemImage: "trash", role: .destructive) { confirmingDelete = true }.foregroundStyle(Theme.bad)
                        } label: {
                            Label("Options", systemImage: "ellipsis")
                        }
                        .disabled(busy || model.isBatching)
                    }
                }
            }
            .confirmationDialog("Delete all saved scattergram data from this workspace?", isPresented: $confirmingDelete, titleVisibility: .visible) {
                Button("Delete saved data", role: .destructive) { run { await model.deleteAll() } }
                Button("Cancel", role: .cancel) {}
            }
            .confirmationDialog("Disconnect?", isPresented: $confirmingDisconnect, titleVisibility: .visible) {
                Button("Disconnect", role: .destructive) { run { await model.disconnect() } }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text("College Forge forgets your sign-in. Schools you already looked up stay saved.")
            }
            .errorAlert($model.error)
    }

    @ViewBuilder private var content: some View {
        if let error = model.loadError {
            ErrorStateView(error: error) { await model.load() }
        } else if !model.loaded {
            LoadingView(label: "Loading scattergrams…")
        } else if model.doc == nil, model.connection == nil {
            ScrollView {
                EmptyStateView(systemImage: "chart.dots.scatter", title: "No scattergrams yet",
                               message: model.reconnectMessage ?? Self.emptyMessage,
                               actionTitle: "Check again") { Task { await model.load() } }
                    .padding(.top, Theme.Spacing.xl)
            }
            .refreshable { await model.load() }
        } else {
            list(model.doc ?? ScattergramDoc(colleges: [:]))
        }
    }

    private func list(_ doc: ScattergramDoc) -> some View {
        let student = ScattergramLogic.studentMarker(doc: doc, applicant: store.workspace.applicant)
        let sections = ScattergramLogic.sections(doc: doc, list: store.workspace.colleges, query: query)
        return ForgeList {
            connectionSection
            if model.doc != nil {
                Section {
                    ScattergramsIntro(doc: doc, student: student)
                } footer: { SectionNote {
                    Text(Self.privacyNote)
                } }
            }
            searchSection(doc)
            ForEach(sections.onList) { college in
                Section { ScattergramCard(college: college, student: student) }
            }
            missingSection(sections.missing)
            othersSection(sections.others, student: student)
            if sections.onList.isEmpty, sections.others.isEmpty, !query.isEmpty, model.connection == nil {
                Section { Text("No saved school matches “\(query)”.").foregroundStyle(Theme.mute) }
            }
        }
        .forgeSearch(text: $query, prompt: model.connection == nil ? "Find a saved school" : "Look up any school")
        .task(id: query) { await search() }
        .refreshable { await model.load() }
    }

    // MARK: Connection

    @ViewBuilder private var connectionSection: some View {
        if let connection = model.connection {
            Section {
                VStack(alignment: .leading, spacing: 2) {
                    Text(connection.label()).foregroundStyle(Theme.ink)
                    if let progress = model.progress { Text(progress).font(.forge(.footnote)).monospacedDigit().foregroundStyle(Theme.mute) }
                }
                Button("Refresh my list", systemImage: "arrow.triangle.2.circlepath") {
                    Task { await model.refreshList(store.workspace.colleges.map(\.slug)) }
                }
                .disabled(model.isBatching || busy || store.workspace.colleges.isEmpty)
                Button("Disconnect", systemImage: "xmark.circle", role: .destructive) { confirmingDisconnect = true }.foregroundStyle(Theme.bad)
                    .disabled(model.isBatching || busy)
            }
        } else if let message = model.reconnectMessage {
            Section {
                Label("\(message) Do this on a computer.", systemImage: "exclamationmark.triangle").foregroundStyle(Theme.warn)
            }
        } else {
            Section {
                Text("To look up any school from here, connect Scoir or Maia once on a computer, from Scattergrams on the College Forge website.")
                    .font(.forge(.footnote))
                    .foregroundStyle(Theme.mute)
            }
        }
    }

    // MARK: Lookups

    /// Schools matching the search that have no data yet; the saved ones show as charts below.
    @ViewBuilder private func searchSection(_ doc: ScattergramDoc) -> some View {
        let unsaved = found.filter { doc.colleges[$0.slug] == nil }
        if let connection = model.connection, !query.isEmpty, !unsaved.isEmpty {
            Section(header: SectionTitle("Look up in \(connection.platform.name)")) {
                ForEach(unsaved, id: \.slug) { ScatterLookupRow(college: $0, model: model) }
            }
        }
    }

    @ViewBuilder private func missingSection(_ missing: [College]) -> some View {
        if !missing.isEmpty {
            if let connection = model.connection {
                Section {
                    Button(missing.count == 1 ? "Look it up" : "Look up these \(missing.count)") {
                        Task { await model.lookUpAll(missing.map(\.slug)) }
                    }
                    .disabled(model.isBatching || busy)
                    ForEach(missing, id: \.slug) { ScatterLookupRow(college: $0, model: model) }
                } header: {
                    SectionTitle("\(missing.count) on your list \(missing.count == 1 ? "has" : "have") no \(connection.platform.name) data yet")
                }
            } else {
                Section {
                    Text("Not looked up yet: \(missing.map { $0.short.isEmpty ? $0.name : $0.short }.joined(separator: ", ")).")
                        .font(.forge(.footnote))
                        .foregroundStyle(Theme.mute)
                }
            }
        }
    }

    private func search() async {
        let q = query.trimmingCharacters(in: .whitespaces)
        guard model.connection != nil, q.count >= 2 else { found = []; return }
        try? await Task.sleep(for: .milliseconds(250))
        guard !Task.isCancelled else { return }
        let results = (try? await store.api.collegesSearch(q))?.colleges ?? []
        if !Task.isCancelled { found = Array(results.prefix(8)) }
    }

    @ViewBuilder private func othersSection(_ others: [CollegeScattergram], student: ScatterStudentMarker?) -> some View {
        if !others.isEmpty {
            Section {
                Text("\(others.count) saved school\(others.count == 1 ? "" : "s") not on your list, ranked schools first.")
                    .font(.forge(.footnote))
                    .foregroundStyle(Theme.mute)
            } header: {
                SectionTitle("Other schools").font(.forgeTitle(.title3)).foregroundStyle(Theme.ink)
            }
            ForEach(others.prefix(othersShown)) { college in
                Section { ScattergramCard(college: college, student: student) }
            }
            if othersShown < others.count {
                Section {
                    Button("Show more (\(others.count - othersShown) left)") { othersShown += Self.othersPage }.buttonStyle(.forgeLink)
                        .tint(Theme.ink)
                }
            }
        }
    }

    private func run(_ operation: @escaping @MainActor () async -> Void) {
        busy = true
        Task {
            await operation()
            busy = false
            model.error == nil ? Haptics.success() : Haptics.error()
        }
    }

    static let emptyMessage = "If your high school uses Scoir or Maia Learning, you can see its scattergrams here: where past applicants from your school landed, by GPA and SAT. Connect once on a computer, from Scattergrams on the College Forge website. Then you can look up any school from this screen."

    static let privacyNote = "The data describes real students from your school, so it stays private to your workspace and is left out of share links and exports."
}

/// A school with no data yet: tap to look it up, then pick from the platform's matches when it has several.
private struct ScatterLookupRow: View {
    let college: College
    let model: ScattergramsModel

    var body: some View {
        let state = model.lookups[college.slug]
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            Button { Task { await model.lookUp(college.slug) } } label: {
                HStack {
                    Text(college.name).foregroundStyle(Theme.ink).frame(maxWidth: .infinity, alignment: .leading)
                    if state == .loading { ProgressView() } else { Image(systemName: "magnifyingglass").foregroundStyle(Theme.ink) }
                }
            }
            .disabled(state == .loading || model.isBatching)
            .accessibilityLabel("Look up \(college.name)")
            if case .failed(let failure) = state {
                Text(failure.message).font(.forge(.footnote)).foregroundStyle(Theme.mute)
                ForEach(failure.candidates) { candidate in
                    Button(candidate.label) { Task { await model.lookUp(college.slug, scid: candidate.scid) } }
                        .font(.forge(.subheadline))
                        .disabled(model.isBatching)
                }
            }
        }
        .buttonStyle(.forgeAction)
    }
}

/// The lede, import date, the student's own numbers and the legend.
private struct ScattergramsIntro: View {
    let doc: ScattergramDoc
    let student: ScatterStudentMarker?

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.sm) {
            Text("Where past applicants from your high school landed, by GPA and SAT, best U.S. News rank first.")
                .font(.forge(.subheadline))
                .foregroundStyle(Theme.body)
            if let imported = ScattergramLogic.importedLabel(doc) {
                Text(imported).font(.forge(.footnote, weight: .medium)).foregroundStyle(Theme.mute)
            }
            if let student {
                Text(ScattergramLogic.studentLine(student)).font(.forge(.footnote)).foregroundStyle(Theme.mute)
            }
            ScattergramLegend(hasStudent: student != nil, source: doc.source)
        }
        .padding(.vertical, Theme.Spacing.xxs)
    }
}

/// One school: rank and name, applicant counts, the chart and a note about unplotted applicants.
private struct ScattergramCard: View {
    let college: CollegeScattergram
    let student: ScatterStudentMarker?

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.xs) {
                if let rank = college.rank {
                    Text("#\(rank)").font(.forge(.subheadline, weight: .medium)).monospacedDigit().foregroundStyle(Theme.mute)
                }
                Text(college.name).font(.forgeTitle(.title3)).foregroundStyle(Theme.ink)
            }
            .accessibilityElement(children: .combine)
            Text(ScattergramLogic.headline(college, student: student)).font(.forge(.footnote)).foregroundStyle(Theme.mute)
            if college.n == 0 {
                Text("\(college.source.name) has no past applicants from your school for this college.")
                    .font(.forge(.subheadline))
                    .foregroundStyle(Theme.mute)
            } else {
                ScattergramChart(college: college, student: student)
                let unplotted = ScattergramLogic.unplotted(college)
                if unplotted > 0 {
                    Text("\(unplotted) applicant\(unplotted == 1 ? "" : "s") without both SAT and GPA aren’t plotted.")
                        .font(.forge(.caption))
                        .foregroundStyle(Theme.mute)
                }
            }
        }
        .padding(.vertical, Theme.Spacing.xxs)
    }
}

#Preview {
    NavigationStack { ScattergramsView() }.previewEnvironment()
}
