import SwiftUI

/// Filled ink button: the one main action on a screen. `.buttonStyle(.forgePrimary)`.
struct ForgePrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.forge(.body, weight: .semibold))
            .foregroundStyle(isEnabled ? Theme.onPrimary : Theme.mute)
            .padding(.horizontal, Theme.Spacing.lg)
            .padding(.vertical, 13)
            .frame(minHeight: 50)
            .background(isEnabled ? Theme.ink : Theme.raised, in: RoundedRectangle(cornerRadius: Theme.Radius.well, style: .continuous))
            .press(configuration.isPressed)
    }
}

/// Quiet filled button for secondary actions. `.buttonStyle(.forgeSecondary)`.
struct ForgeSecondaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.forge(.body, weight: .medium))
            .foregroundStyle(isEnabled ? Theme.ink : Theme.faint)
            .padding(.horizontal, Theme.Spacing.lg)
            .padding(.vertical, 12)
            .frame(minHeight: 48)
            .background(Theme.raised, in: RoundedRectangle(cornerRadius: Theme.Radius.well, style: .continuous))
            .press(configuration.isPressed)
    }
}

/// A button inside a row or card. `.forgeSmall` is ink, `.forgeSmallQuiet` is a raised fill.
struct ForgeSmallButtonStyle: ButtonStyle {
    let isPrimary: Bool
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.forge(.subheadline, weight: .medium))
            .foregroundStyle(!isEnabled ? Theme.mute : isPrimary ? Theme.onPrimary : Theme.ink)
            .lineLimit(1)
            .padding(.horizontal, 12)
            .padding(.vertical, 7)
            .frame(minHeight: 36)
            .background(isPrimary && isEnabled ? Theme.ink : Theme.raised, in: RoundedRectangle(cornerRadius: Theme.Radius.control, style: .continuous))
            .press(configuration.isPressed)
            // 44pt to touch, 36 to look at.
            .contentShape(Rectangle().inset(by: -4))
    }
}

/// A text link: ink with a thin underline.
struct ForgeLinkButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .fontWeight(.medium)
            .foregroundStyle(isEnabled ? Theme.ink : Theme.faint)
            .underline(true, color: Theme.lineStrong)
            .opacity(configuration.isPressed ? 0.55 : 1)
            .contentShape(Rectangle().inset(by: -10))
    }
}

/// An action that has an icon beside its words ("+ Add task"): ink, no underline.
struct ForgeActionButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .labelStyle(.forgeAction)
            .fontWeight(.medium)
            .foregroundStyle(isEnabled ? Theme.ink : Theme.faint)
            .opacity(configuration.isPressed ? 0.55 : 1)
            .contentShape(Rectangle().inset(by: -10))
    }
}

private extension View {
    /// Anything filled gives a little when pressed.
    func press(_ isPressed: Bool) -> some View {
        scaleEffect(isPressed ? 0.975 : 1)
            .opacity(isPressed ? 0.86 : 1)
            .motion(.spring(duration: 0.25, bounce: 0.2), value: isPressed)
    }
}

extension ButtonStyle where Self == ForgePrimaryButtonStyle {
    static var forgePrimary: ForgePrimaryButtonStyle { .init() }
}

extension ButtonStyle where Self == ForgeSecondaryButtonStyle {
    static var forgeSecondary: ForgeSecondaryButtonStyle { .init() }
}

extension ButtonStyle where Self == ForgeSmallButtonStyle {
    static var forgeSmall: ForgeSmallButtonStyle { .init(isPrimary: true) }
    static var forgeSmallQuiet: ForgeSmallButtonStyle { .init(isPrimary: false) }
}

extension ButtonStyle where Self == ForgeLinkButtonStyle {
    static var forgeLink: ForgeLinkButtonStyle { .init() }
}

extension ButtonStyle where Self == ForgeActionButtonStyle {
    static var forgeAction: ForgeActionButtonStyle { .init() }
}

/// A full-width primary button that shows it is working while `isLoading`.
struct PrimaryButton: View {
    let title: String
    var systemImage: String?
    var isLoading = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            ZStack {
                Label {
                    Text(title)
                } icon: {
                    if let systemImage { Image(systemName: systemImage) }
                }
                .opacity(isLoading ? 0 : 1)
                if isLoading {
                    ProgressView().tint(Theme.mute)
                }
            }
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(.forgePrimary)
        .disabled(isLoading)
        .accessibilityValue(isLoading ? "Working" : "")
    }
}

/// An ink track when on. The system switch can't draw a dark knob on the light track dark mode needs.
struct ForgeToggleStyle: ToggleStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: Theme.Spacing.sm) {
            configuration.label.frame(maxWidth: .infinity, alignment: .leading)
            Capsule()
                .fill(configuration.isOn ? Theme.ink : Theme.lineStrong)
                .frame(width: 46, height: 28)
                .overlay(alignment: configuration.isOn ? .trailing : .leading) {
                    Circle().fill(configuration.isOn ? Theme.onPrimary : Color.white).padding(3)
                }
                .motion(value: configuration.isOn)
                .opacity(isEnabled ? 1 : 0.4)
        }
        .contentShape(Rectangle())
        .onTapGesture {
            guard isEnabled else { return }
            configuration.isOn.toggle()
        }
        .sensoryFeedback(.selection, trigger: configuration.isOn)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isToggle)
        .accessibilityValue(configuration.isOn ? "1" : "0")
        .accessibilityAction { configuration.isOn.toggle() }
    }
}

#Preview {
    VStack(spacing: 16) {
        PrimaryButton(title: "Continue with Xanom", systemImage: "person.badge.key") {}
        PrimaryButton(title: "Saving", isLoading: true) {}
        Button("Not now") {}.buttonStyle(.forgeSecondary)
        HStack {
            Button("Continue draft") {}.buttonStyle(.forgeSmall)
            Button("Review") {}.buttonStyle(.forgeSmallQuiet)
            Button("See all") {}.buttonStyle(.forgeLink)
        }
        Toggle("Email me changes", isOn: .constant(true)).toggleStyle(ForgeToggleStyle())
    }
    .padding()
}
