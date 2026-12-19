import SwiftUI

/// A copilot reply laid out from `MoreChatMarkdown` blocks: paragraphs, lists and tables.
struct MoreChatRichText: View {
    let blocks: [MoreChatMarkdown.Block]
    let baseURL: URL

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            ForEach(Array(blocks.enumerated()), id: \.offset) { _, block in
                view(for: block)
            }
        }
    }

    @ViewBuilder private func view(for block: MoreChatMarkdown.Block) -> some View {
        switch block {
        case .paragraph(let lines):
            Text(joined(lines))
        case .bullets(let items):
            list(items.map { ("•", $0) })
        case .numbered(let items):
            list(items.map { ("\($0.number).", $0.text) })
        case let .table(header, right, rows):
            MoreChatTable(header: header.map(inline), rightAligned: right, rows: rows.map { $0.map(inline) })
        }
    }

    private func list(_ items: [(marker: String, text: String)]) -> some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xxs) {
            ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.xs) {
                    Text(item.marker).monospacedDigit().foregroundStyle(Theme.muted)
                    Text(inline(item.text)).frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
    }

    private func inline(_ text: String) -> AttributedString {
        MoreChatMarkdown.inline(text, baseURL: baseURL)
    }

    private func joined(_ lines: [String]) -> AttributedString {
        var out = AttributedString()
        for (i, line) in lines.enumerated() {
            if i > 0 { out.append(AttributedString("\n")) }
            out.append(inline(line))
        }
        return out
    }
}

/// A Markdown table that scrolls sideways when it's wider than the bubble.
private struct MoreChatTable: View {
    let header: [AttributedString]
    let rightAligned: [Bool]
    let rows: [[AttributedString]]

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            Grid(alignment: .leading, horizontalSpacing: Theme.Spacing.sm, verticalSpacing: Theme.Spacing.xxs) {
                GridRow {
                    ForEach(header.indices, id: \.self) { i in
                        cell(header[i], column: i).font(.forgeSans(.subheadline).weight(.semibold))
                    }
                }
                Divider().gridCellUnsizedAxes(.horizontal)
                ForEach(rows.indices, id: \.self) { r in
                    GridRow {
                        ForEach(header.indices, id: \.self) { i in
                            cell(i < rows[r].count ? rows[r][i] : AttributedString(), column: i).font(.forgeSans(.subheadline))
                        }
                    }
                }
            }
            .padding(.vertical, Theme.Spacing.xxs)
        }
    }

    private func cell(_ text: AttributedString, column: Int) -> some View {
        let right = column < rightAligned.count && rightAligned[column]
        return Text(text)
            .monospacedDigit()
            .multilineTextAlignment(right ? .trailing : .leading)
            .frame(maxWidth: 220, alignment: right ? .trailing : .leading)
            .gridColumnAlignment(right ? .trailing : .leading)
            .fixedSize(horizontal: false, vertical: true)
    }
}

#Preview {
    MoreChatRichText(
        blocks: MoreChatMarkdown.blocks("""
        Here's where things stand:
        | School | Round | Chance |
        |---|---|--:|
        | **Test U** | EA | 42% |
        | Sample College | RD | 18% |

        1. Finish the supplement
        2. Send scores

        See [your Applications](/hub/applications).
        """),
        baseURL: URL(string: "https://forge.invalid")!
    )
    .padding()
}
