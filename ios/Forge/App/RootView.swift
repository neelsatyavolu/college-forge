import SwiftUI

/// Launch → sign-in → the tabs, depending on the session.
struct RootView: View {
    @Environment(SessionModel.self) private var session
    /// The accent picked in More. Theme.accent reads it; changing it redraws the app in the new colour.
    @AppStorage(AccentChoice.storageKey) private var accent = AccentChoice.blue.rawValue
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
        .tint(Theme.accent)
        .id(accent)
        .preferredColorScheme(appearance.colorScheme)
        .animation(.easeInOut(duration: 0.25), value: session.phase)
        .task { await session.bootstrap() }
    }
}

/// Matches the launch screen color so startup doesn't flash.
private struct LaunchView: View {
    var body: some View {
        ForgeMark(size: 56)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Theme.canvas.ignoresSafeArea())
    }
}
