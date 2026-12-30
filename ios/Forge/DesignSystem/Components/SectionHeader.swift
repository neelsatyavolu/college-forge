import SwiftUI

/// A section title with optional detail text and a trailing action. Works inside `List` sections
/// (`Section { } header: { SectionHeader(...) }`) and in plain stacks.
struct SectionHeader: View {
    let title: String
    var detail: String?
    var actionTitle: String?
    var action: (() -> Void)?

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            VStack(alignment: .leading, spacing: 2) {
                SectionTitle(title)
                if let detail {
                    Text(detail).font(.forge(.footnote)).foregroundStyle(Theme.mute).contentTransition(.numericText())
                }
            }
            Spacer(minLength: Theme.Spacing.sm)
            if let actionTitle, let action {
                Button(actionTitle, action: action)
                    .font(.forge(.subheadline))
                    .buttonStyle(.forgeLink)
            }
        }
        .accessibilityElement(children: .contain)
    }
}

/// The title of a list section: 19pt ink, sentence case.
struct SectionTitle: View {
    private let text: Text

    init(_ title: some StringProtocol) { text = Text(title) }

    var body: some View {
        text
            .contentTransition(.numericText())
            .font(.forgeTitle(.title3))
            .foregroundStyle(Theme.ink)
            .textCase(nil)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
            .padding(.top, Theme.Spacing.xs)
            .padding(.bottom, 2)
    }
}

/// The words under a list section: small, quiet, never a second paragraph of body text.
struct SectionNote<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 6) { content }
            .font(.forge(.footnote))
            .foregroundStyle(Theme.mute)
            .textCase(nil)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.top, 2)
    }
}

/// A small title inside a group or card.
struct GroupLabel: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.forge(.subheadline, weight: .semibold))
            .foregroundStyle(Theme.ink)
            .accessibilityAddTraits(.isHeader)
    }
}

#Preview {
    VStack(spacing: 24) {
        SectionHeader(title: "Waiting to hear", detail: "4 schools", actionTitle: "See all") {}
        GroupLabel(text: "Activities")
    }
    .padding()
}
