import SwiftUI
import UIKit

/// The app's own tab bar: opaque, with one highlight that glides to the current tab.
struct ForgeTabBar: View {
    @Binding var selection: AppTab
    /// Decisions posted but not opened yet.
    let newDecisions: Int
    @Namespace private var space
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(spacing: 0) {
            ForEach(AppTab.allCases, id: \.self) { tab in item(tab) }
        }
        .padding(.horizontal, Theme.Spacing.xs)
        .padding(.top, 6)
        .padding(.bottom, 2)
        .background {
            Theme.canvas.ignoresSafeArea(edges: .bottom)
                .overlay(alignment: .top) { Rectangle().fill(Theme.line).frame(height: 0.5) }
        }
        .sensoryFeedback(.selection, trigger: selection)
        .accessibilityElement(children: .contain)
        .accessibilityAddTraits(.isTabBar)
    }

    private func item(_ tab: AppTab) -> some View {
        let isOn = tab == selection
        let count = tab == .applications ? newDecisions : 0
        return Button { selection = tab } label: {
            VStack(spacing: 3) {
                Image(systemName: tab.systemImage)
                    .symbolVariant(isOn ? .fill : .none)
                    .font(.system(size: 19, weight: .medium))
                    .frame(width: 52, height: 30)
                    .background {
                        if isOn {
                            RoundedRectangle(cornerRadius: 10, style: .continuous)
                                .fill(Theme.raised)
                                .matchedGeometryEffect(id: reduceMotion ? "\(tab)" : "on", in: space)
                        }
                    }
                    .overlay(alignment: .topTrailing) {
                        if count > 0 { NewCount(count: count).offset(x: -2, y: -4).transition(.scale(scale: 0.95).combined(with: .opacity)) }
                    }
                Text(tab.title)
                    .font(.custom(ForgeFonts.Face.sans.family, fixedSize: 11).weight(isOn ? .semibold : .medium))
            }
            .foregroundStyle(isOn ? Theme.ink : Theme.mute)
            .frame(maxWidth: .infinity, minHeight: 48)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .motion(value: selection)
        .motion(value: count)
        .accessibilityLabel(tab.title)
        .accessibilityValue(count > 0 ? "\(count) new" : "")
        .accessibilityAddTraits(isOn ? [.isButton, .isSelected] : .isButton)
        .accessibilityShowsLargeContentViewer { Label(tab.title, systemImage: tab.systemImage) }
    }
}

/// True while the keyboard is up, so the tab bar can step out of the way.
struct KeyboardReader: ViewModifier {
    @Binding var isUp: Bool

    func body(content: Content) -> some View {
        content
            .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in isUp = true }
            .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in isUp = false }
    }
}
