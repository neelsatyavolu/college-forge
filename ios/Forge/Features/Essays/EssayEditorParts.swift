import SwiftUI

/// Group badge, limit, title and the prompt. The prompt folds away while writing.
struct EssayEditorHeader: View {
    let item: EssayItem
    @Binding var expanded: Bool
    /// The picked option of a choose-one prompt (`Workspace.essayOption`).
    var chosenOption: Int?
    var onChooseOption: (Int) -> Void = { _ in }

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            HStack(spacing: Theme.Spacing.xs) {
                Badge(text: item.badge, showsDot: false)
                Text("Limit \(item.essay.limit) \(EssayMetrics.unitLabel(item.essay))")
                    .font(.forge(.caption, weight: .medium)).monospacedDigit()
                    .foregroundStyle(Theme.mute)
                if EssayMetrics.isPersonalStatement(item.essay) {
                    Text("min \(EssayMetrics.personalStatementMinimum)")
                        .font(.forge(.caption, weight: .medium)).monospacedDigit()
                        .foregroundStyle(Theme.mute)
                }
            }
            Button { withMotion { expanded.toggle() } } label: {
                HStack(alignment: .firstTextBaseline) {
                    Text(item.essay.label)
                        .font(.forgeTitle(.title3))
                        .foregroundStyle(Theme.ink)
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    ForgeChevron(isOpen: expanded)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint(expanded ? "Hides the prompt" : "Shows the prompt")
            if expanded && !item.essay.prompt.isEmpty {
                // Short prompts take only their own height; long ones scroll inside 180 pt.
                ScrollView { promptText }
                    .scrollBounceBehavior(.basedOnSize)
                    .frame(maxHeight: 180)
                    .fixedSize(horizontal: false, vertical: true)
                .transition(.opacity.combined(with: .move(edge: .top)))
            }
        }
        .padding(.horizontal, Theme.Spacing.gutter)
        .padding(.top, Theme.Spacing.sm)
        .padding(.bottom, Theme.Spacing.sm)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var promptText: some View {
        EssayPromptText(essay: item.essay, chosen: chosenOption, onChoose: onChooseOption)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// The count, limit bar, warnings and save state under the editor.
struct EssayCountBar: View {
    let essay: Essay
    let count: Int
    let state: EssayDraftQueue.SaveState

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.sm) {
                Text("\(count) / \(essay.limit) \(EssayMetrics.unitLabel(essay))")
                    .font(.forge(.subheadline, weight: .medium)).monospacedDigit()
                    .foregroundStyle(EssayMetrics.isOver(count, essay) ? Theme.bad : Theme.ink)
                EssayLengthWarning(essay: essay, count: count)
                Spacer(minLength: Theme.Spacing.xs)
                EssaySaveStatusLabel(state: state)
            }
            EssayLengthBar(count: count, essay: essay)
        }
        .padding(.horizontal, Theme.Spacing.gutter)
        .padding(.vertical, Theme.Spacing.sm)
        .background(Theme.canvas)
        .overlay(alignment: .top) { Divider().overlay(Theme.line) }
    }
}

/// "12 over" or "under 250 min".
struct EssayLengthWarning: View {
    let essay: Essay
    let count: Int

    var body: some View {
        if EssayMetrics.isOver(count, essay) {
            Text("\(count - essay.limit) over")
                .font(.forge(.caption, weight: .medium)).monospacedDigit()
                .foregroundStyle(Theme.bad)
        } else if EssayMetrics.isUnderMinimum(count, essay) {
            Text("under \(EssayMetrics.personalStatementMinimum) min")
                .font(.forge(.caption, weight: .medium)).monospacedDigit()
                .foregroundStyle(Theme.warn)
        }
    }
}

/// The compact count shown above the keyboard.
struct EssayKeyboardCount: View {
    let essay: Essay
    let count: Int
    let state: EssayDraftQueue.SaveState

    var body: some View {
        HStack(spacing: 6) {
            Circle()
                .fill(state == .failed ? Theme.bad : state == .saving ? Theme.mute : Theme.good)
                .frame(width: 6, height: 6)
            Text("\(count)/\(essay.limit)")
                .font(.forge(.footnote, weight: .medium)).monospacedDigit()
                .foregroundStyle(EssayMetrics.isOver(count, essay) ? Theme.bad : Theme.ink)
        }
        .fixedSize()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(count) of \(essay.limit) \(EssayMetrics.unitLabel(essay)), \(stateLabel)")
    }

    private var stateLabel: String {
        switch state {
        case .saved: "saved"
        case .saving: "saving"
        case .failed: "not saved"
        }
    }
}

/// Advisor comments left on this essay through a share link.
struct EssayAdvisorNotesSheet: View {
    let notes: [AdvisorNote]
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List(notes) { note in
                VStack(alignment: .leading, spacing: 4) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(note.author.isEmpty ? "Advisor" : note.author)
                            .font(.forge(.subheadline, weight: .semibold))
                            .foregroundStyle(Theme.ink)
                        Spacer()
                        Text(ForgeDates.ago(milliseconds: note.createdAt))
                            .font(.forge(.caption))
                            .foregroundStyle(Theme.mute)
                    }
                    Text(note.body)
                        .font(.forge(.subheadline))
                        .foregroundStyle(Theme.body)
                        .textSelection(.enabled)
                }
                .padding(.vertical, 2)
            }
            .forgeScreenBackground()
            .forgeBar("Advisor notes")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ForgeBarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
        }
    }
}

struct EssaySuggestionPanel: View {
    let text: String
    let essay: Essay
    let replace: () -> Void
    let dismiss: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            Text("Copilot suggestion · \(EssayMetrics.count(text, for: essay)) \(essay.unit)")
                .font(.forge(.subheadline, weight: .semibold))
            Text(text)
                .font(.forge(.subheadline))
                .foregroundStyle(Theme.body)
                .textSelection(.enabled)
            ViewThatFits(in: .horizontal) {
                HStack { buttons }
                VStack(alignment: .leading) { buttons }
            }
        }
        .padding(Theme.Spacing.sm)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.plane, in: RoundedRectangle(cornerRadius: Theme.Radius.well))
    }

    @ViewBuilder private var buttons: some View {
        Button("Replace my draft", action: replace).buttonStyle(.forgeSmall)
        Button("Dismiss", action: dismiss).buttonStyle(.forgeSmallQuiet)
    }
}
