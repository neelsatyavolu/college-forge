import SwiftUI

/// Two things on one line, or one under the other when the student reads at an accessibility text size.
struct SideBySide<Content: View>: View {
    var alignment: VerticalAlignment = .firstTextBaseline
    var spacing: CGFloat = Theme.Spacing.xs
    @ViewBuilder var content: Content
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
            : AnyLayout(HStackLayout(alignment: alignment, spacing: spacing))
        layout { content }
    }
}
