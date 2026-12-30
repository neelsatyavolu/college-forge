import SwiftUI

/// Every list and form in the app: rows sit directly on the page with a hairline between them, a 20pt gutter, and
/// space between sections in place of boxes. Built on `List`, so swipe actions, refresh and editing still work.
struct ForgeList<Content: View>: View {
    var rowSpacing: CGFloat = 12
    @ViewBuilder var content: Content
    @State private var width: CGFloat = 0

    var body: some View {
        let measured = $width
        List {
            Group { content }
                .listRowBackground(Theme.canvas)
                .listRowInsets(EdgeInsets(top: rowSpacing, leading: 0, bottom: rowSpacing, trailing: 0))
                .listRowSeparatorTint(Theme.line)
                .alignmentGuide(.listRowSeparatorLeading) { _ in 0 }
                .alignmentGuide(.listRowSeparatorTrailing) { [width] in max($0.width, width) }
        }
        .onGeometryChange(for: CGFloat.self, of: \.size.width) { new in
            var instant = Transaction()
            instant.disablesAnimations = true
            withTransaction(instant) { measured.wrappedValue = new - 2 * Theme.Spacing.gutter }
        }
        .listStyle(.insetGrouped)
        .listSectionSpacing(Theme.Spacing.lg)
        .contentMargins(.horizontal, Theme.Spacing.gutter, for: .scrollContent)
        .contentMargins(.top, Theme.Spacing.xs, for: .scrollContent)
        .contentMargins(.bottom, Theme.Spacing.xl, for: .scrollContent)
        .modifier(CrispEdges())
        .environment(\.defaultMinListRowHeight, 44)
        .font(.forge())
        .foregroundStyle(Theme.ink)
        .toggleStyle(ForgeToggleStyle())
        .textFieldStyle(ForgeFieldStyle())
        .disclosureGroupStyle(ForgeDisclosureStyle())
        .scrollDismissesKeyboard(.interactively)
        .scrollContentBackground(.hidden)
        .background(Theme.canvas.ignoresSafeArea())
        .easesChanges()
    }
}

/// Rows slide straight under the opaque bars instead of fading into iOS 26's blurred edge.
struct CrispEdges: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26, *) { content.scrollEdgeEffectHidden(true, for: .all) } else { content }
    }
}

/// A disclosure whose chevron turns and whose content slides out from under its label.
struct ForgeDisclosureStyle: DisclosureGroupStyle {
    func makeBody(configuration: Configuration) -> some View {
        Button {
            withMotion { configuration.isExpanded.toggle() }
        } label: {
            HStack(spacing: Theme.Spacing.xs) {
                configuration.label.frame(maxWidth: .infinity, alignment: .leading)
                ForgeChevron(isOpen: configuration.isExpanded)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityValue(configuration.isExpanded ? "Expanded" : "Collapsed")
        if configuration.isExpanded {
            configuration.content.transition(.unfold)
        }
    }
}

/// The chevron of anything that opens in place.
struct ForgeChevron: View {
    let isOpen: Bool

    var body: some View {
        Image(systemName: "chevron.down")
            .font(.forge(.footnote, weight: .semibold))
            .foregroundStyle(Theme.mute)
            .rotationEffect(.degrees(isOpen ? 180 : 0))
            .motion(value: isOpen)
            .accessibilityHidden(true)
    }
}
