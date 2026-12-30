import SwiftUI
import UIKit

/// What swapping a whole screen looks like: a picture of the old one clears toward the far side, then the new one
/// comes in from the side it was picked on, so the two are never readable on top of each other. A picture, so tabs and lists keep their own state and life cycle, and a
/// second tap halfway through starts from exactly what is on screen.
private struct TravelModifier<Value: Equatable>: ViewModifier {
    let value: Value
    /// -1 or 1 for the way the choice moved, 0 to only crossfade.
    let direction: (Value, Value) -> CGFloat
    @State private var stage = TravelStage()
    @State private var shift: CGFloat = 0
    @State private var isShown = true
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private static var distance: CGFloat { 36 }

    func body(content: Content) -> some View {
        content
            .opacity(isShown ? 1 : 0)
            .offset(x: shift)
            .background(Theme.canvas.ignoresSafeArea())
            .overlay { TravelStageView(stage: stage).allowsHitTesting(false).accessibilityHidden(true) }
            .onChange(of: value) { old, new in
                let way = reduceMotion ? 0 : direction(old, new) * Self.distance
                stage.cover()
                var instant = Transaction()
                instant.disablesAnimations = true
                withTransaction(instant) {
                    shift = way
                    isShown = false
                }
                Task { @MainActor in
                    // The new screen draws behind the picture first; a tab's first visit can take a few frames.
                    try? await Task.sleep(for: .milliseconds(34))
                    stage.depart(by: -way)
                    withAnimation(Motion.spring.delay(TravelStage.clearing / 2)) { shift = 0 }
                    withAnimation(.easeOut(duration: 0.18).delay(TravelStage.clearing)) { isShown = true }
                }
            }
    }
}

extension View {
    /// Moves between whole screens in the order of `order`.
    func travels<Value: Equatable>(with value: Value, order: [Value]) -> some View {
        modifier(TravelModifier(value: value) { old, new in
            guard let from = order.firstIndex(of: old), let to = order.firstIndex(of: new) else { return 0 }
            return to > from ? 1 : -1
        })
    }

    /// Crossfades to a redrawn version of the same screen.
    func crossfades<Value: Equatable>(with value: Value) -> some View {
        modifier(TravelModifier(value: value) { _, _ in 0 })
    }
}

/// Holds the pictures of what is leaving.
@MainActor
private final class TravelStage {
    /// How long the old screen takes to clear.
    static let clearing = 0.11
    let view = UIView()

    init() {
        view.isUserInteractionEnabled = false
        view.clipsToBounds = true
    }

    /// Runs before the change is drawn, so the picture still shows the old screen.
    func cover() {
        let previous = view.subviews
        defer { previous.forEach { $0.removeFromSuperview() } }
        // A picture would keep a PIN or a private link readable after its screen is gone.
        guard !SecretsOnScreen.any, let window = view.window, view.bounds.width > 0 else { return }
        let area = view.convert(view.bounds, to: window)
        guard let picture = window.resizableSnapshotView(from: area, afterScreenUpdates: false, withCapInsets: .zero) else { return }
        picture.frame = view.bounds
        view.addSubview(picture)
    }

    func depart(by distance: CGFloat) {
        guard let picture = view.subviews.last else { return }
        UIView.animate(withDuration: Self.clearing, delay: 0, options: [.curveEaseIn, .allowUserInteraction]) {
            picture.alpha = 0
            picture.transform = CGAffineTransform(translationX: distance, y: 0)
        } completion: { _ in picture.removeFromSuperview() }
    }
}

private struct TravelStageView: UIViewRepresentable {
    let stage: TravelStage

    func makeUIView(context: Context) -> UIView { stage.view }
    func updateUIView(_ view: UIView, context: Context) {}
}
