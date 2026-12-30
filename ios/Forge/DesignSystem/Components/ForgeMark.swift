import SwiftUI

/// The Forge mark: a campus building with a pediment and three columns (the web's ForgeBrand), in ink.
struct ForgeMark: View {
    var size: CGFloat = 44
    var color: Color = Theme.ink

    var body: some View {
        ForgeBuilding()
            .fill(color, style: FillStyle(eoFill: true))
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

/// The mark's SVG path in a 32-unit box, with the round window cut out of the pediment.
struct ForgeBuilding: Shape {
    func path(in rect: CGRect) -> Path {
        let s = min(rect.width, rect.height) / 32
        let ox = rect.midX - 16 * s, oy = rect.midY - 16 * s
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: ox + x * s, y: oy + y * s) }
        func box(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) -> CGRect {
            CGRect(origin: p(x, y), size: CGSize(width: w * s, height: h * s))
        }
        var path = Path()
        path.addLines([p(1, 9), p(16, 1), p(31, 9), p(31, 11), p(1, 11)])
        path.closeSubpath()
        path.addEllipse(in: box(14.2, 5.2, 3.6, 3.6))
        for column in [box(4, 13, 5, 13), box(13, 13, 6, 13), box(23, 13, 5, 13), box(1, 28, 30, 3)] { path.addRect(column) }
        return path
    }
}

/// The mark on its block of highlighter, like the app icon. For the few screens that introduce Forge.
struct ForgeTile: View {
    var size: CGFloat = 64

    var body: some View {
        RoundedRectangle(cornerRadius: size * 0.225, style: .continuous)
            .fill(Theme.mark)
            .frame(width: size, height: size)
            .overlay { ForgeMark(size: size * 0.54, color: Theme.onMark) }
            .accessibilityHidden(true)
    }
}

#Preview {
    HStack { ForgeMark(size: 120); ForgeTile(size: 120) }.padding()
}
