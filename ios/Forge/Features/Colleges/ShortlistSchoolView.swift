import SwiftUI

/// Opens a shortlist school's own page.
struct ShortlistSchoolRoute: Hashable {
    let slug: String
}

/// One shortlist school on its own page, like the website's "#shortlist/<slug>": what it means for this student
/// (major, chances, scores, cost, testing), their application there (round, deadlines, status, supplements) and every
/// saved research fact. Only data Forge already has; a missing number is left out.
struct ShortlistSchoolView: View {
    let slug: String

    @Environment(WorkspaceStore.self) private var store
    @Environment(CollegesChancesModel.self) private var chances
    @State private var insights: CollegesSchoolInsights?
    @State private var insightsError: String?
    @State private var snapshot: CollegesSchoolSnapshot?
    @State private var scatter: CollegeScattergram?
    @State private var scatterStudent: ScatterStudentMarker?
    @State private var scatterLoaded = false
    @State private var isTracking = false
    @State private var error: APIError?

    private var college: College? { store.workspace.colleges.first { $0.slug == slug } }

    var body: some View {
        Group {
            if let college {
                page(college)
            } else {
                ContentUnavailableView(
                    "Not on your list",
                    systemImage: "list.star",
                    description: Text("That school isn’t on your list. It may have been removed or renamed.")
                )
            }
        }
        .forgeScreenBackground()
        .navigationBarTitleDisplayMode(.inline)
        .errorAlert($error)
        .task(id: "\(slug)/\(store.workspace.revision)") { await load() }
    }

    private func page(_ college: College) -> some View {
        let extras = snapshot?.colleges[college.slug]
        let prefs = snapshot?.prefs ?? CollegesMoneyPrefs()
        let tracked = store.shortlistTrackedApplication(for: college)
        let facts = extras?.research?.facts ?? []
        let cost = CollegesSchoolPage.costForYou(
            college, facts: facts, netPriceForYou: extras?.netPriceForYou, prefs: prefs,
            residency: store.workspace.profile.residency, state: insights?.explore?.state
        )
        let odds = store.workspace.admissionOdds[college.slug]
        return List {
            ShortlistSchoolHeader(college: college, insights: insights, tracked: tracked)
            ShortlistSchoolStats(college: college, cost: cost, tracked: tracked)
            ShortlistSchoolForYou(
                college: college, insights: insights, insightsNote: insightsNote, facts: facts, cost: cost, odds: odds,
                oddsStale: chances.metadata(for: store.workspace)?.staleKeys.contains(college.slug) == true,
                tracked: tracked, scatter: scatter, scatterStudent: scatterStudent
            )
            ShortlistSchoolApplication(
                college: college, extras: extras, prefs: prefs, facts: facts, tracked: tracked,
                isTracking: isTracking, track: { Task { await track(college) } }
            )
            ShortlistSchoolSupplements(college: college, supplementsNeeded: extras?.supplementsNeeded, essayStatus: snapshot?.essayStatus ?? [:])
            ShortlistSchoolResearch(research: extras?.research, prefs: prefs, isLoading: snapshot == nil)
        }
        .listStyle(.insetGrouped)
        .listSectionSpacing(.compact)
        .navigationTitle(college.short.isEmpty ? college.name : college.short)
        .refreshable {
            await store.refresh()
            await load()
        }
    }

    private var insightsNote: String? {
        if let insightsError { return insightsError }
        return insights == nil ? "Loading your fit…" : nil
    }

    /// The personalized numbers, the workspace fields Core leaves out, and (once) this school's scattergram.
    private func load() async {
        let api = store.api
        let slug = slug
        let needsScatter = !scatterLoaded
        async let insightsResult = shortlistAttempt { try await api.schoolInsights(slug: slug) }
        async let snapshotResult = shortlistAttempt { try await api.schoolSnapshot() }
        async let scatterResult: ScattergramDoc?? = needsScatter ? (try? await api.scattergrams()) : nil
        switch await insightsResult {
        case .success(let value):
            insights = value
            insightsError = nil
        case .failure(let failure):
            let apiError = APIError.wrap(failure)
            if apiError != .cancelled, insights == nil { insightsError = apiError.message }
        }
        if case .success(let value) = await snapshotResult { snapshot = value }
        if let loaded = await scatterResult {
            // The doc describes real classmates: keep only this school's chart, in memory.
            scatter = loaded?.colleges[slug]
            scatterStudent = ScattergramLogic.studentMarker(doc: loaded, applicant: store.workspace.applicant)
            scatterLoaded = true
        }
    }

    private func track(_ college: College) async {
        isTracking = true
        defer { isTracking = false }
        do {
            try await store.shortlistTrack(college)
            Haptics.success()
        } catch {
            self.error = APIError.wrap(error)
            Haptics.error()
        }
    }
}

private func shortlistAttempt<T>(_ body: () async throws -> T) async -> Result<T, any Error> {
    do { return .success(try await body()) } catch { return .failure(error) }
}

/// Logo, name, place and setting, tier and badges, and links to the school's site and its Explore page.
private struct ShortlistSchoolHeader: View {
    let college: College
    let insights: CollegesSchoolInsights?
    let tracked: TrackedApplication?

    @Environment(WorkspaceStore.self) private var store

    var body: some View {
        Section {
            HStack(alignment: .top, spacing: Theme.Spacing.md) {
                SchoolLogo(name: college.name, path: tracked?.logo ?? insights?.logo, config: store.config, size: 56)
                VStack(alignment: .leading, spacing: Theme.Spacing.xxs) {
                    Text(college.name.isEmpty ? college.short : college.name)
                        .font(.forgeDisplay(.title2))
                        .foregroundStyle(Theme.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(meta).font(.forgeSans(.subheadline)).foregroundStyle(Theme.muted)
                    badges
                }
            }
            .padding(.vertical, Theme.Spacing.xxs)
            if let url = ExploreLinks.safeURL(college.url) {
                Link(destination: url) { Label("School website", systemImage: "safari") }
                    .foregroundStyle(Theme.accent)
            }
            if college.scorecardId != nil || insights?.explore != nil {
                NavigationLink(value: CollegesDetailRoute(college: college, fromShortlist: true)) {
                    Label("Campus, programs and net price calculator", systemImage: "building.columns")
                        .foregroundStyle(Theme.accent)
                }
            }
        }
    }

    private var meta: String {
        let setting = college.setting?.isEmpty == false ? college.setting : insights?.setting
        let text = [college.location, setting].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        return text.isEmpty ? "—" : text
    }

    private var badges: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Theme.Spacing.xs) {
                if let tier = college.tier, tier.isPlanning {
                    CollegesTierBadge(tier: tier)
                } else {
                    Badge(text: "Not assessed", tone: Theme.mutedSoft)
                }
                if college.priority == true { Badge(text: "Priority", tone: Theme.coral) }
                if CollegesShortlist.isUCCampus(college) { Badge(text: "UC Application", tone: Theme.teal, showsDot: false) }
                if CollegesSchoolPage.showsVerdict(college.verdict), let verdict = college.verdict {
                    Badge(text: verdict.label, tone: ToneName.color(verdict.tone))
                }
            }
        }
        .scrollClipDisabled()
        .padding(.top, Theme.Spacing.xxs)
    }
}

/// Admission rate, likely cost, round and status at a glance.
private struct ShortlistSchoolStats: View {
    let college: College
    let cost: CollegesCost?
    let tracked: TrackedApplication?

    var body: some View {
        let items: [(String, String)] = [
            ("Admission rate", college.admit?.isEmpty == false ? college.admit! : "—"),
            ("Your likely cost", cost?.text ?? "—"),
            ("Round", CollegesSchoolPage.chosenRound(college)?.plan ?? "Not chosen"),
            ("Status", tracked?.statusLabel ?? "Not tracked"),
        ]
        Section {
            Grid(alignment: .topLeading, horizontalSpacing: Theme.Spacing.md, verticalSpacing: Theme.Spacing.sm) {
                GridRow { cell(items[0]); cell(items[1]) }
                GridRow { cell(items[2]); cell(items[3]) }
            }
            .padding(.vertical, Theme.Spacing.xxs)
        }
    }

    private func cell(_ item: (String, String)) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(item.0.uppercased()).font(.forgeEyebrow).tracking(1.2).foregroundStyle(Theme.muted)
            Text(item.1)
                .font(.forgeDisplay(.headline))
                .monospacedDigit()
                .foregroundStyle(Theme.ink)
                .lineLimit(2)
                .minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// A labeled block on the school page: a small label over its content.
struct ShortlistSchoolRow<Content: View>: View {
    let label: String
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xxs) {
            Text(label).font(.forgeSans(.caption).weight(.medium)).foregroundStyle(Theme.muted)
            VStack(alignment: .leading, spacing: Theme.Spacing.xxs) { content }
                .font(.forgeSans(.subheadline))
                .foregroundStyle(Theme.body)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.vertical, 2)
    }
}

/// A researched fact's value with its cycle, third-party flag and source link.
struct ShortlistFactText: View {
    let fact: CollegesResearchFact
    var prefix: String = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(prefix + fact.value)
            let tags = [CollegesSchoolPage.cycleTag(fact.cycle), fact.thirdParty ? "third-party" : nil].compactMap { $0 }
            if ExploreLinks.safeURL(fact.sourceUrl) != nil || !tags.isEmpty {
                HStack(spacing: Theme.Spacing.xs) {
                    if let url = ExploreLinks.safeURL(fact.sourceUrl) {
                        Link(ExploreLinks.host(fact.sourceUrl), destination: url).foregroundStyle(Theme.accent)
                    }
                    ForEach(tags, id: \.self) { Text($0).foregroundStyle(Theme.mutedSoft) }
                }
                .font(.forgeSans(.caption))
            }
        }
    }
}

#Preview {
    NavigationStack { ShortlistSchoolView(slug: "example-college") }
        .environment(CollegesChancesModel())
        .previewEnvironment()
}
