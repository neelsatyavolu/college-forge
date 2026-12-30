import SwiftUI

/// A compact label for status lines inside a row: a small icon on the text's first baseline, a narrow gap,
/// and no list icon column, so it starts at the same x as the plain text lines around it.
struct InlineLabelStyle: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            configuration.icon.imageScale(.small)
            configuration.title
        }
    }
}

/// The label of an action row: an icon and its words, close together.
struct ActionLabelStyle: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.xs) {
            configuration.icon.imageScale(.medium)
            configuration.title
        }
    }
}

extension LabelStyle where Self == InlineLabelStyle {
    static var inline: InlineLabelStyle { InlineLabelStyle() }
}

extension LabelStyle where Self == ActionLabelStyle {
    static var forgeAction: ActionLabelStyle { ActionLabelStyle() }
}
