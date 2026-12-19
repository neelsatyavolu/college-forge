import SwiftUI

/// Opens what a Today row points at, the way the web hub follows its hash links.
@MainActor
struct TodayLinks {
    let router: Router
    let mode: Binding<ApplicationsMode>

    func open(_ destination: TodayDestination) {
        switch destination {
        case .essay(let id): TimelineLinks(router: router).openEssay(id)
        case .application(let id): router.applicationsPath.append(ApplicationRoute(id: id))
        case .decisions: mode.wrappedValue = .decisions
        case .applications: mode.wrappedValue = .status
        case .recsAndAid: router.applicationsPath.append(ApplicationsDestination.lettersAid)
        case .timeline(let tab): openTimeline(tab)
        case .shortlist: router.selectedTab = .colleges
        }
    }

    private func openTimeline(_ tab: TimelineTab) {
        router.selectedTab = .profile
        var path = NavigationPath()
        path.append(TimelineRoute(tab: tab))
        router.profilePath = path
    }
}
