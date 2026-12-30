import SwiftUI

/// Launch → sign-in → the tabs, depending on the session.
struct RootView: View {
    @Environment(SessionModel.self) private var session
    /// The highlighter color picked in More. Theme.mark reads it; changing it redraws the app in the new color.
    @AppStorage(MarkerChoice.storageKey) private var marker = MarkerChoice.periwinkle.rawValue
    @AppStorage(AppearanceChoice.storageKey) private var appearance = AppearanceChoice.system

    var body: some View {
        ZStack {
            switch session.phase {
            case .launching:
                LaunchView()
            case .signedOut, .signingIn:
                SignInView()
                    .transition(.opacity)
            case .signedIn:
                if session.showsParentHome {
                    ParentHomeView()
                        .transition(.opacity)
                } else {
                    MainTabView()
                        .transition(.opacity)
                }
            }
        }
        .tint(Theme.ink)
        .id(marker)
        .crossfades(with: marker + appearance.rawValue)
        .preferredColorScheme(appearance.colorScheme)
        .motion(value: session.phase)
        .task { await session.bootstrap() }
    }
}

/// Matches the launch screen color so startup doesn't flash.
private struct LaunchView: View {
    var body: some View {
        ForgeMark(size: 72, color: Theme.onMark)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color("LaunchBackground").ignoresSafeArea())
    }
}
