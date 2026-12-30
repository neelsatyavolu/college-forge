import SwiftUI

/// Counts the PINs, passwords and private links being shown. While there is one, nothing on screen fades: closing its
/// section or leaving its screen removes it at once.
@MainActor
enum SecretsOnScreen {
    private(set) static var count = 0
    static var any: Bool { count > 0 }

    fileprivate static func change(by step: Int) { count = max(0, count + step) }
}

private struct SecretModifier: ViewModifier {
    @Environment(\.scenePhase) private var scenePhase

    func body(content: Content) -> some View {
        content
            // Blank in the app switcher, whose picture is taken while the app is inactive.
            .opacity(scenePhase == .active ? 1 : 0)
            .transition(.identity)
            .changesAtOnce()
            .onAppear { SecretsOnScreen.change(by: 1) }
            .onDisappear { SecretsOnScreen.change(by: -1) }
    }
}

extension View {
    /// Marks a revealed PIN, password or private link, so it never lingers in an animation.
    func isSecret() -> some View { modifier(SecretModifier()) }
}
