import SwiftUI

/// A row of choices with one highlight that glides to the picked one. Scrolls sideways when the words don't fit.
struct ForgeSegments<Value: Hashable>: View {
    let label: String
    @Binding var selection: Value
    let options: [(value: Value, title: String)]
    /// Things the student hasn't opened yet, shown on the marker beside an option.
    var newCounts: [Value: Int] = [:]
    /// How many things are under an option, in quiet text.
    var counts: [Value: Int] = [:]
    @Namespace private var space
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ViewThatFits(in: .horizontal) {
            row(fills: true)
            ScrollViewReader { proxy in
                ScrollView(.horizontal, showsIndicators: false) { row(fills: false) }
                    .onAppear { proxy.scrollTo(selection, anchor: .center) }
                    .onChange(of: selection) { _, value in withMotion { proxy.scrollTo(value, anchor: .center) } }
            }
        }
        .padding(3)
        .background(Theme.plane, in: RoundedRectangle(cornerRadius: Theme.Radius.well, style: .continuous))
        .clipShape(RoundedRectangle(cornerRadius: Theme.Radius.well, style: .continuous))
        .sensoryFeedback(.selection, trigger: selection)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(label)
    }

    private func row(fills: Bool) -> some View {
        HStack(spacing: 0) {
            ForEach(options, id: \.value) { option in
                segment(option, fills: fills).id(option.value)
            }
        }
    }

    private func segment(_ option: (value: Value, title: String), fills: Bool) -> some View {
        let isOn = option.value == selection
        let count = newCounts[option.value] ?? 0
        return Button {
            withMotion { selection = option.value }
        } label: {
            HStack(spacing: 5) {
                Text(option.title)
                    .font(.forge(.subheadline, weight: .medium))
                    .foregroundStyle(isOn ? Theme.ink : Theme.mute)
                    .lineLimit(1)
                    .fixedSize()
                if count > 0 {
                    NewCount(count: count)
                } else if let total = counts[option.value] {
                    Text("\(total)").font(.forge(.footnote, weight: .medium)).monospacedDigit().foregroundStyle(Theme.mute).rolls(total)
                }
            }
            .padding(.horizontal, 8)
            .frame(maxWidth: fills ? .infinity : nil)
            .frame(minHeight: 38)
            .background {
                if isOn {
                    RoundedRectangle(cornerRadius: 9, style: .continuous)
                        .fill(Theme.raised)
                        .matchedGeometryEffect(id: reduceMotion ? "\(option.value)" : "on", in: space)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(count > 0 ? "\(option.title), \(count) new" : option.title)
        .accessibilityValue(count == 0 ? counts[option.value].map(String.init) ?? "" : "")
        .accessibilityAddTraits(isOn ? [.isButton, .isSelected] : .isButton)
        .motion(value: isOn)
    }
}

extension View {
    /// A control in its own list row: no hairline, no inset.
    /// The insets keep the row's own rounded corners (iOS 26 clips to them) off the control.
    func forgeListControl() -> some View {
        listRowInsets(EdgeInsets(top: 14, leading: 0, bottom: 10, trailing: 0))
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
    }
}

#Preview {
    @Previewable @State var pick = "Today"
    ForgeSegments(label: "View", selection: $pick, options: ["Today", "Status", "Dates", "Decisions", "List"].map { ($0, $0) }, newCounts: ["Decisions": 2])
        .padding()
}
