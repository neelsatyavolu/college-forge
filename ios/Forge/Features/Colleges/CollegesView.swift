import SwiftUI

enum CollegesSegment: String, CaseIterable, Identifiable {
    case forYou, explore, rankings, shortlist
    var id: String { rawValue }

    var title: String {
        switch self {
        case .forYou: "For you"
        case .explore: "Explore"
        case .rankings: "Rankings"
        case .shortlist: "Shortlist"
        }
    }
}

/// Opens one school's detail page. `college` is the row that was tapped, shown while the full record loads.
struct CollegesDetailRoute: Hashable {
    let college: College
    /// Opened from the school's shortlist page, so it doesn't link back to it.
    var fromShortlist = false
}

/// The Colleges tab: recommendations, the U.S. News list and search, official rankings, and the student's shortlist.
struct CollegesView: View {
    @Environment(Router.self) private var router
    @AppStorage("forge.colleges.segment") private var segment: CollegesSegment = .forYou
    @State private var explore = CollegesExploreModel()
    @State private var picks = CollegesPicksModel()
    @State private var chances = CollegesChancesModel()

    var body: some View {
        @Bindable var router = router
        NavigationStack(path: $router.collegesPath) {
            WorkspaceGate {
                content.frame(maxHeight: .infinity, alignment: .top).travels(with: segment, order: CollegesSegment.allCases).safeAreaInset(edge: .top, spacing: 0) { picker }
            }
            .forgeRootBar("Colleges")
            .forgeScreenBackground()
            .navigationDestination(for: CollegesDetailRoute.self) { route in
                CollegeDetailView(college: route.college, fromShortlist: route.fromShortlist)
            }
            .navigationDestination(for: ShortlistSchoolRoute.self) { route in
                ShortlistSchoolView(slug: route.slug)
            }
            .navigationDestination(for: OfficialRankingRoute.self) { route in
                OfficialRankingDetailView(row: route.row, list: route.list)
            }
            .navigationDestination(for: ScattergramsRoute.self) { _ in
                ScattergramsView()
            }
        }
        .environment(explore)
        .environment(picks)
        .environment(chances)
    }

    @ViewBuilder private var content: some View {
        switch segment {
        case .forYou: RecommendationsView(segment: $segment)
        case .explore: ExploreView()
        case .rankings: OfficialRankingsView()
        case .shortlist: ShortlistView(segment: $segment)
        }
    }

    private var picker: some View {
        ForgeSegments(label: "Section", selection: $segment, options: CollegesSegment.allCases.map { ($0, $0.title) })
        .padding(.horizontal, Theme.Spacing.gutter)
        .padding(.vertical, Theme.Spacing.xs)
        .background(Theme.canvas)
    }
}

#Preview {
    CollegesView().previewEnvironment()
}
