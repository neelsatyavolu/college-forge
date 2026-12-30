import SwiftUI

/// A circular progress indicator with an optional center label ("3/8", "62%").
struct ProgressRing: View {
    /// 0...1
    let progress: Double
    var lineWidth: CGFloat = 6
    var tint: Color = Theme.ink
    var label: String?
    var size: CGFloat = 56

    private var clamped: Double { min(max(progress, 0), 1) }

    var body: some View {
        ZStack {
            Circle().stroke(Theme.raised, lineWidth: lineWidth)
            Circle()
                .trim(from: 0, to: clamped)
                .stroke(tint, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .motion(value: clamped)
            if let label {
                Text(label)
                    .font(.custom(ForgeFonts.Face.sans.family, fixedSize: size * 0.26).weight(.semibold))
                    .monospacedDigit()
                    .contentTransition(.numericText())
                    .motion(value: label)
                    .foregroundStyle(Theme.ink)
                    .minimumScaleFactor(0.6)
                    .lineLimit(1)
                    .padding(lineWidth)
            }
        }
        .padding(lineWidth / 2)
        .frame(width: size, height: size)
        .accessibilityElement()
        .accessibilityLabel("Progress")
        .accessibilityValue(label ?? "\(Int(clamped * 100)) percent")
    }
}

/// A straight progress track: ink on raised.
struct ProgressTrack: View {
    /// 0...1
    let progress: Double
    var tint: Color = Theme.ink
    var height: CGFloat = 6

    var body: some View {
        Capsule()
            .fill(Theme.raised)
            .overlay {
                GeometryReader { geo in
                    Capsule().fill(tint)
                        .frame(width: geo.size.width * min(1, max(0, progress)))
                        .motion(value: progress)
                }
            }
            .clipShape(Capsule())
            .frame(height: height)
            .accessibilityHidden(true)
    }
}

#Preview {
    VStack(spacing: 24) {
        ProgressRing(progress: 0.375, label: "3/8")
        ProgressRing(progress: 0.9, tint: Theme.good, label: "90%", size: 72)
        ProgressTrack(progress: 0.4)
    }
    .padding()
}
