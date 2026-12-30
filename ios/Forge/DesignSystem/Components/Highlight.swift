import SwiftUI

/// The highlighter stroke: a block of marker color behind ink text that draws from the leading edge. It means
/// "this one, now", so use it once per view and only for the cases DESIGN.md lists.
private struct HighlightModifier: ViewModifier {
    let isOn: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var drawn = false

    func body(content: Content) -> some View {
        content
            .foregroundStyle(isOn ? AnyShapeStyle(Theme.onMark) : AnyShapeStyle(.foreground))
            .background {
                if isOn {
                    RoundedRectangle(cornerRadius: 4, style: .continuous)
                        .fill(Theme.mark)
                        .padding(.horizontal, -5)
                        .padding(.vertical, -2)
                        .scaleEffect(x: drawn || reduceMotion ? 1 : 0, anchor: .leading)
                        .onAppear {
                            guard !drawn else { return }
                            withAnimation(reduceMotion ? nil : Motion.stroke.delay(0.15)) { drawn = true }
                        }
                        .onDisappear { drawn = false }
                        .accessibilityHidden(true)
                }
            }
            // The stroke overhangs the text by 5pt; keep the text itself aligned with its neighbors when it isn't on.
            .padding(.leading, isOn ? 5 : 0)
    }
}

extension View {
    /// Draws the highlighter behind this text while `isOn`.
    func highlighted(_ isOn: Bool = true) -> some View {
        modifier(HighlightModifier(isOn: isOn))
    }
}

/// The highlighter sweeping back and forth: the app's only looping movement, for when the copilot or research works.
struct MarkerSweep: View {
    var width: CGFloat = 44
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        SwiftUI.TimelineView(.animation(paused: reduceMotion)) { context in
            // 1.4s there and back: the stroke grows from the left, then leaves to the right.
            let t = reduceMotion ? 0.5 : context.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1.4) / 1.4
            let start = t < 0.5 ? 0 : ease((t - 0.5) * 2), end = t < 0.5 ? ease(t * 2) : 1
            RoundedRectangle(cornerRadius: 3, style: .continuous)
                .fill(Theme.mark)
                .frame(width: max(0, width * (end - start)), height: 8)
                .offset(x: width * start)
                .frame(width: width, height: 8, alignment: .leading)
                .background(Theme.raised, in: RoundedRectangle(cornerRadius: 3, style: .continuous))
        }
        .changesAtOnce()
        .accessibilityHidden(true)
    }

    private func ease(_ x: Double) -> Double { x * x * (3 - 2 * x) }
}

/// A small count of things the student hasn't opened, on the marker.
struct NewCount: View {
    let count: Int

    var body: some View {
        Text("\(count)")
            .font(.custom(ForgeFonts.Face.sans.family, fixedSize: 11).weight(.semibold))
            .foregroundStyle(Theme.onMark)
            .padding(.horizontal, 5)
            .frame(minWidth: 17, minHeight: 17)
            .background(Theme.mark, in: Capsule())
            .rolls(count)
    }
}

#Preview {
    VStack(alignment: .leading, spacing: 20) {
        Text("Why this school").font(.forge(weight: .medium)).highlighted()
        MarkerSweep()
        NewCount(count: 2)
    }
    .padding()
}
