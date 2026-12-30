import SwiftUI
import UIKit

extension View {
    /// A screen's title in an opaque bar the color of the page, with Forge's own back button. Use in place of
    /// `navigationTitle`. `holdsBack` removes the way back while there are unsaved edits.
    func forgeBar(_ title: some StringProtocol, holdsBack: Bool = false) -> some View {
        modifier(ForgeBarModifier(title: String(title), holdsBack: holdsBack))
    }

    /// The bar of a tab's first screen: a 26pt title at the leading edge, on the same line as its actions.
    func forgeRootBar(_ title: String) -> some View {
        modifier(ForgeRootBarModifier(title: title))
    }
}

private struct ForgeRootBarModifier: ViewModifier {
    let title: String

    func body(content: Content) -> some View {
        content
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(Theme.canvas, for: .navigationBar)
            .toolbarBackgroundVisibility(.visible, for: .navigationBar)
            .toolbar {
                ForgeBarItem(placement: .topBarLeading) {
                    Text(title)
                        .font(.custom(ForgeFonts.Face.sans.family, fixedSize: 26).weight(.semibold))
                        .foregroundStyle(Theme.ink)
                        .fixedSize()
                        .padding(.leading, 4)
                        .accessibilityAddTraits(.isHeader)
                }
                // The title is already at the leading edge.
                ToolbarItem(placement: .principal) { Color.clear.frame(width: 1, height: 1).accessibilityHidden(true) }
            }
    }
}

private struct ForgeBarModifier: ViewModifier {
    let title: String
    let holdsBack: Bool
    @State private var isPushed = false
    @Environment(\.dismiss) private var dismiss

    func body(content: Content) -> some View {
        content
            .navigationTitle(title)
            .toolbarBackground(Theme.canvas, for: .navigationBar)
            .toolbarBackgroundVisibility(.visible, for: .navigationBar)
            .navigationBarBackButtonHidden(true)
            .background { StackProbe(isPushed: $isPushed, holdsBack: holdsBack).frame(width: 0, height: 0) }
            .toolbar {
                if isPushed, !holdsBack {
                    ForgeBarItem(placement: .topBarLeading) {
                        Button { dismiss() } label: {
                            Image(systemName: "chevron.left").frame(width: 32, height: 44, alignment: .leading).contentShape(Rectangle())
                        }
                        .accessibilityLabel("Back")
                    }
                }
            }
    }
}

/// A bar button drawn as plain ink text or an icon, without the system's glass.
struct ForgeBarItem<Content: View>: ToolbarContent {
    let placement: ToolbarItemPlacement
    @ViewBuilder var content: Content

    init(placement: ToolbarItemPlacement = .automatic, @ViewBuilder content: () -> Content) {
        self.placement = placement
        self.content = content()
    }

    private var isConfirm: Bool { "\(placement)".contains("confirm") }

    var body: some ToolbarContent {
        if #available(iOS 26, *) {
            ToolbarItem(placement: placement) { styled }.sharedBackgroundVisibility(.hidden)
        } else {
            ToolbarItem(placement: placement) { styled }
        }
    }

    private var styled: some View {
        HStack(spacing: Theme.Spacing.md) { content }.buttonStyle(ForgeBarButtonStyle(isConfirm: isConfirm)).tint(Theme.ink).fixedSize()
    }
}

struct ForgeBarButtonStyle: ButtonStyle {
    var isConfirm = false
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.forge(.body, weight: isConfirm ? .semibold : .medium))
            .foregroundStyle(isEnabled ? Theme.ink : Theme.faint)
            .fixedSize()
            .frame(minWidth: 32, minHeight: 44)
            .contentShape(Rectangle())
            .opacity(configuration.isPressed ? 0.5 : 1)
    }
}

/// Reports whether this screen was pushed (rather than being the first in its stack), and keeps the edge swipe
/// working while the system back button is hidden.
private struct StackProbe: UIViewControllerRepresentable {
    @Binding var isPushed: Bool
    let holdsBack: Bool

    func makeUIViewController(context: Context) -> Probe {
        let probe = Probe()
        probe.report = { pushed in if isPushed != pushed { isPushed = pushed } }
        probe.holdsBack = holdsBack
        return probe
    }

    func updateUIViewController(_ controller: Probe, context: Context) { controller.holdsBack = holdsBack }

    final class Probe: UIViewController, UIGestureRecognizerDelegate {
        var report: ((Bool) -> Void)?
        var holdsBack = false

        override func viewWillAppear(_ animated: Bool) {
            super.viewWillAppear(animated)
            update()
        }

        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            update()
            navigationController?.interactivePopGestureRecognizer?.delegate = self
            navigationController?.interactivePopGestureRecognizer?.isEnabled = true
        }

        private func update() {
            guard let stack = navigationController?.viewControllers else { return }
            let mine = stack.firstIndex { screen in sequence(first: self as UIViewController, next: \.parent).contains { $0 === screen } }
            report?((mine ?? 0) > 0)
        }

        func gestureRecognizerShouldBegin(_ gesture: UIGestureRecognizer) -> Bool {
            !holdsBack && (navigationController?.viewControllers.count ?? 0) > 1
        }

        func gestureRecognizer(_ gesture: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool { true }
    }
}
