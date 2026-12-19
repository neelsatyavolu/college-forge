import SwiftUI

/// The AI's Markdown in the setup chat: line breaks, `- ` lists as bullets, **bold** and links. Only http(s)
/// links stay links; a bare https:// address shows as its site name ("apply.example.edu"). Mirrors `ocRich`
/// and `ocInline` in public/hub/ChatTiles.jsx.
enum SetupRich {
    static func render(_ text: String) -> AttributedString {
        let bulleted = text.split(separator: "\n", omittingEmptySubsequences: false)
            .map { line in String(line).replacing(#/^\s*[-*•]\s+/#, with: "• ") }
            .joined(separator: "\n")
        let options = AttributedString.MarkdownParsingOptions(interpretedSyntax: .inlineOnlyPreservingWhitespace)
        var out = (try? AttributedString(markdown: bulleted, options: options)) ?? AttributedString(bulleted)
        for run in out.runs {
            if let url = run.link, !isWeb(url) { out[run.range].link = nil }
        }
        linkBareAddresses(&out)
        return out
    }

    static func isWeb(_ url: URL) -> Bool {
        let scheme = url.scheme?.lowercased()
        return (scheme == "https" || scheme == "http") && url.host() != nil
    }

    /// The site name shown for a bare address.
    static func siteName(_ url: URL) -> String {
        let host = url.host() ?? url.absoluteString
        return host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
    }

    /// Turns bare addresses outside existing links into links that show the site name. Works from the end so
    /// earlier offsets stay valid.
    private static func linkBareAddresses(_ text: inout AttributedString) {
        let plain = String(text.characters)
        let matches = plain.matches(of: #/https?://[^\s)<>"]+[^\s)<>".,;:!?]/#).reversed()
        for match in matches {
            guard let url = URL(string: String(match.output)), isWeb(url) else { continue }
            let lower = plain.distance(from: plain.startIndex, to: match.range.lowerBound)
            let length = plain.distance(from: match.range.lowerBound, to: match.range.upperBound)
            let start = text.characters.index(text.startIndex, offsetBy: lower)
            let end = text.characters.index(start, offsetBy: length)
            // Markdown may have linked the address already; only a link to somewhere else is left as it is.
            guard !text[start..<end].runs.contains(where: { $0.link.map { $0 != url } ?? false }) else { continue }
            var link = AttributedString(siteName(url))
            if let first = text[start..<end].runs.first { link.mergeAttributes(first.attributes) }
            link.link = url
            text.replaceSubrange(start..<end, with: link)
        }
    }
}

/// One message in the setup thread: the AI's as rendered Markdown, the student's as typed.
struct SetupBubble: View {
    let role: String
    let content: String

    private var isUser: Bool { role == "user" }

    var body: some View {
        HStack {
            if isUser { Spacer(minLength: 48) }
            Text(isUser ? AttributedString(content) : SetupRich.render(content))
                .font(.forgeSans(.body))
                .foregroundStyle(isUser ? Theme.canvas : Theme.ink)
                .tint(isUser ? Theme.canvas : Theme.accent)
                .textSelection(.enabled)
                .padding(.horizontal, Theme.Spacing.sm)
                .padding(.vertical, 10)
                .background(isUser ? Theme.accent : Theme.card, in: shape)
                .overlay { if !isUser { shape.strokeBorder(Theme.hairline, lineWidth: 0.5) } }
                .contextMenu {
                    Button("Copy", systemImage: "doc.on.doc") { UIPasteboard.general.string = content }
                }
            if !isUser { Spacer(minLength: 32) }
        }
        .accessibilityLabel("\(isUser ? "You" : "Forge"): \(content)")
    }

    private var shape: some InsettableShape {
        RoundedRectangle(cornerRadius: Theme.Radius.large, style: .continuous)
    }
}
