import SwiftUI
import UIKit

/// Motion tokens (DESIGN.md): one spring for anything that travels or changes size, a short ease for color, and a
/// quicker exit. Nothing in the app cuts: use `withMotion`, `.motion(_:value:)` and `.travels(with:)`, and
/// `forgeScreenBackground()` and `ForgeList` ease every other change on their screen (`easesChanges()`).
/// Under Reduce Motion all of them become a short crossfade.
enum Motion {
    static let spring: Animation = .spring(duration: 0.42, bounce: 0)
    static let color: Animation = .easeOut(duration: 0.15)
    /// What Reduce Motion gets in place of travel.
    static let fade: Animation = .easeInOut(duration: 0.15)
    static let leave: Animation = .easeIn(duration: 0.16)
    /// The highlighter drawing across the next thing.
    static let stroke: Animation = .timingCurve(0.3, 0, 0.1, 1, duration: 0.42)

    @MainActor static var isReduced: Bool { UIAccessibility.isReduceMotionEnabled }
}

/// `withAnimation` on the app's spring, or a short crossfade under Reduce Motion.
@MainActor
func withMotion<Result>(_ animation: Animation = Motion.spring, _ body: () throws -> Result) rethrows -> Result {
    try withAnimation(SecretsOnScreen.any ? nil : Motion.isReduced ? Motion.fade : animation, body)
}

private struct MotionModifier<Value: Equatable>: ViewModifier {
    let animation: Animation
    let value: Value
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content.animation(reduceMotion ? Motion.fade : animation, value: value)
    }
}

/// Gives the app's spring to any change that arrives without an animation: a loaded reply, a filter, an error, a row
/// that came or went. Off until the screen has settled, so nothing slides during its first layout.
private struct EasesChanges: ViewModifier {
    @State private var isSettled = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .transaction { change in
                guard isSettled, !SecretsOnScreen.any, change.animation == nil, !change.disablesAnimations, !change.isContinuous else { return }
                change.animation = reduceMotion ? Motion.fade : Motion.spring
            }
            .task {
                try? await Task.sleep(for: .milliseconds(120))
                isSettled = true
            }
    }
}

extension View {
    /// Eases every change on this screen that doesn't already have its own animation.
    func easesChanges() -> some View { modifier(EasesChanges()) }

    /// Keeps `easesChanges()` off something that redraws every frame or must follow the finger.
    func changesAtOnce() -> some View { transaction { $0.animation = nil } }

    /// Animates changes of `value` on the app's spring.
    func motion<Value: Equatable>(_ animation: Animation = Motion.spring, value: Value) -> some View {
        modifier(MotionModifier(animation: animation, value: value))
    }

    /// A number that rolls in the direction it changed.
    func rolls(_ value: Int) -> some View {
        contentTransition(.numericText(value: Double(value))).motion(value: value)
    }
}

extension AnyTransition {
    /// What a disclosure or a new row shows: it slides out from under what opened it.
    @MainActor static var unfold: AnyTransition {
        Motion.isReduced ? .opacity : .asymmetric(insertion: .move(edge: .top).combined(with: .opacity), removal: .opacity.animation(Motion.leave))
    }

    /// A toast or bar that rises from the bottom.
    @MainActor static var riseUp: AnyTransition {
        Motion.isReduced ? .opacity : .asymmetric(insertion: .move(edge: .bottom).combined(with: .opacity), removal: .opacity.animation(Motion.leave))
    }
}
