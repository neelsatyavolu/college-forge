import SwiftUI

/// A tinted card with no border, for the few things that need to stand apart from the page. Never nested.
struct Card<Content: View>: View {
    var padding: CGFloat = Theme.Spacing.md
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.sm) { content }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(padding)
            .background(Theme.plane, in: RoundedRectangle(cornerRadius: Theme.Radius.card, style: .continuous))
    }
}

extension View {
    /// Card styling for any view.
    func forgeCard(padding: CGFloat = Theme.Spacing.md) -> some View {
        Card(padding: padding) { self }
    }

    /// The app's background behind lists and scroll views. Use on every screen's root.
    func forgeScreenBackground() -> some View {
        scrollContentBackground(.hidden)
            .font(.forge(.body))
            .background(Theme.canvas.ignoresSafeArea())
            .easesChanges()
    }

    /// A text field's box: a well on the page, or the page's color inside a card.
    func forgeField(onCard: Bool = false) -> some View {
        textFieldStyle(.plain)
            .padding(.horizontal, Theme.Spacing.sm)
            .padding(.vertical, 11)
            .frame(minHeight: 44)
            .background(onCard ? Theme.canvas : Theme.plane, in: RoundedRectangle(cornerRadius: Theme.Radius.well, style: .continuous))
    }

    /// The surface of something floating above the page: toasts and pop-ups. The only thing with a shadow.
    func forgeFloat(radius: CGFloat = Theme.Radius.well) -> some View {
        background {
            RoundedRectangle(cornerRadius: radius, style: .continuous)
                .fill(Theme.float)
                .shadow(color: .black.opacity(0.14), radius: 18, y: 8)
        }
    }
}

/// How a text field looks in every list and sheet: a well with 16pt text.
struct ForgeFieldStyle: TextFieldStyle {
    var onCard = false

    nonisolated func _body(configuration: TextField<Self._Label>) -> some View {
        configuration.modifier(ForgeFieldWell(onCard: onCard))
    }
}

private struct ForgeFieldWell: ViewModifier {
    let onCard: Bool

    nonisolated init(onCard: Bool) { self.onCard = onCard }

    func body(content: Content) -> some View {
        content.font(.forge()).forgeField(onCard: onCard).listRowSeparator(.hidden)
    }
}

/// A standard list row: leading view (logo, icon), title, subtitle and trailing accessory.
struct ForgeRow<Leading: View, Trailing: View>: View {
    let title: String
    var subtitle: String?
    @ViewBuilder var leading: Leading
    @ViewBuilder var trailing: Trailing
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        HStack(spacing: Theme.Spacing.sm) {
            leading
            SideBySide(alignment: .center, spacing: Theme.Spacing.sm) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(.forge(.body, weight: .medium))
                        .foregroundStyle(Theme.ink)
                    if let subtitle, !subtitle.isEmpty {
                        Text(subtitle)
                            .font(.forge(.footnote))
                            .foregroundStyle(Theme.mute)
                    }
                }
                .lineLimit(typeSize.isAccessibilitySize ? nil : 2)
                .frame(maxWidth: .infinity, alignment: .leading)
                trailing
            }
        }
        .accessibilityElement(children: .combine)
    }
}

extension ForgeRow where Trailing == EmptyView {
    init(title: String, subtitle: String? = nil, @ViewBuilder leading: () -> Leading) {
        self.init(title: title, subtitle: subtitle, leading: leading, trailing: { EmptyView() })
    }
}

/// A label and value pair for detail screens ("Deadline" — "Jan 1").
struct LabeledValueRow: View {
    let label: String
    let value: String
    var systemImage: String?

    var body: some View {
        LabeledContent {
            Text(value.isEmpty ? "Not set" : value)
                .foregroundStyle(value.isEmpty ? Theme.mute : Theme.ink)
                .multilineTextAlignment(.trailing)
        } label: {
            if let systemImage {
                Label(label, systemImage: systemImage).foregroundStyle(Theme.mute)
            } else {
                Text(label).foregroundStyle(Theme.mute)
            }
        }
    }
}

#Preview {
    ForgeList {
        ForgeRow(title: "Rice University", subtitle: "Regular Decision · Jan 4") {
            SchoolLogo(name: "Rice University", url: nil)
        } trailing: {
            StatusBadge(status: .submitted)
        }
        LabeledValueRow(label: "Deadline", value: "Jan 4", systemImage: "calendar")
    }
    .forgeScreenBackground()
}
