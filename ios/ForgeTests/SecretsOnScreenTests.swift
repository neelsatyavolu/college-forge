import SwiftUI
import Testing
import UIKit
@testable import Forge

@MainActor
struct SecretsOnScreenTests {
    /// While a PIN or private link shows, changes happen at once; afterwards they animate again.
    @Test func aShownSecretStopsAnimationsUntilItIsGone() async throws {
        let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 200, height: 200))
        window.rootViewController = UIHostingController(rootView: Text("PIN").isSecret())
        window.isHidden = false
        try await waitUntil { SecretsOnScreen.any }

        window.rootViewController = UIViewController()
        try await waitUntil { !SecretsOnScreen.any }
        window.isHidden = true
    }

    private func waitUntil(_ condition: () -> Bool) async throws {
        for _ in 0..<100 where !condition() { try await Task.sleep(for: .milliseconds(20)) }
        #expect(condition())
    }
}
