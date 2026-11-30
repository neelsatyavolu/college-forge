import Foundation

/// The copilot's Markdown as blocks, like the web's `ocRich` (public/hub/ChatTiles.jsx): paragraphs with line
/// breaks, "- " lists, numbered lists and tables. Inline text keeps bold, italics and links; only http(s) and
/// same-site ("/path") links stay links, everything else is plain text.
enum MoreChatMarkdown {
    struct Numbered: Hashable, Sendable {
        /// The number the reply gave it.
        var number: String
        var text: String
    }

    enum Block: Hashable, Sendable {
        case paragraph([String])
        case bullets([String])
        case numbered([Numbered])
        case table(header: [String], rightAligned: [Bool], rows: [[String]])
    }

    static func blocks(_ markdown: String) -> [Block] {
        var out: [Block] = []
        for chunk in paragraphs(markdown) {
            // A table can sit right under a line of text with no blank line between them.
            let lines = chunk.components(separatedBy: "\n")
            var text: [String] = []
            var j = 0
            while j < lines.count {
                if isRow(lines[j]), j + 1 < lines.count, isRule(lines[j + 1]) {
                    if !text.isEmpty { out.append(block(text)); text = [] }
                    var end = j + 2
                    while end < lines.count, isRow(lines[end]) { end += 1 }
                    out.append(table(Array(lines[j..<end])))
                    j = end
                } else {
                    text.append(lines[j])
                    j += 1
                }
            }
            if !text.isEmpty { out.append(block(text)) }
        }
        return out
    }

    /// Splits on blank lines (two or more line breaks), dropping empty chunks.
    private static func paragraphs(_ markdown: String) -> [String] {
        let normalized = markdown.replacingOccurrences(of: "\r\n", with: "\n")
        return normalized.components(separatedBy: "\n\n")
            .map { $0.trimmingCharacters(in: CharacterSet(charactersIn: "\n")) }
            .filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
    }

    private static func block(_ lines: [String]) -> Block {
        if lines.allSatisfy({ $0.firstMatch(of: bullet) != nil }) {
            return .bullets(lines.map { $0.replacing(bullet, with: "") })
        }
        let numbers = lines.map { $0.firstMatch(of: number) }
        if numbers.allSatisfy({ $0 != nil }) {
            return .numbered(zip(lines, numbers).compactMap { line, match in
                match.map { Numbered(number: String($0.output.1), text: String(line[$0.range.upperBound...])) }
            })
        }
        return .paragraph(lines)
    }

    private static func table(_ lines: [String]) -> Block {
        let header = cells(lines[0])
        let rule = cells(lines[1])
        let right = header.indices.map { i in i < rule.count && rule[i].wholeMatch(of: rightRule) != nil }
        let rows = lines.dropFirst(2).map { line in
            let c = cells(line)
            return header.indices.map { $0 < c.count ? c[$0] : "" }
        }
        return .table(header: header, rightAligned: right, rows: Array(rows))
    }

    private static func cells(_ line: String) -> [String] {
        var s = line.trimmingCharacters(in: .whitespaces)
        if s.hasPrefix("|") { s.removeFirst() }
        if s.hasSuffix("|") { s.removeLast() }
        return s.components(separatedBy: "|").map { $0.trimmingCharacters(in: .whitespaces) }
    }

    private static func isRow(_ line: String) -> Bool { line.wholeMatch(of: row) != nil }
    private static func isRule(_ line: String) -> Bool { line.wholeMatch(of: ruleRow) != nil }

    nonisolated(unsafe) private static let bullet = /^\s*[-*•]\s+/
    nonisolated(unsafe) private static let number = /^\s*(\d+)[.)]\s+/
    nonisolated(unsafe) private static let row = /\s*\|.*\|\s*/
    nonisolated(unsafe) private static let ruleRow = /\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*/
    nonisolated(unsafe) private static let rightRule = /-+:/

    // MARK: Inline

    /// One line's inline Markdown with links made safe. `baseURL` resolves same-site "/path" links.
    static func inline(_ text: String, baseURL: URL) -> AttributedString {
        let options = AttributedString.MarkdownParsingOptions(interpretedSyntax: .inlineOnlyPreservingWhitespace)
        var result = (try? AttributedString(markdown: text, options: options)) ?? AttributedString(text)
        for run in result.runs {
            guard let link = run.link else { continue }
            result[run.range].link = safeLink(link.absoluteString, baseURL: baseURL)
        }
        linkBareAddresses(&result)
        return result
    }

    /// http(s) links as they are; "/path" on this site resolved against `baseURL`; anything else dropped.
    static func safeLink(_ raw: String, baseURL: URL) -> URL? {
        let lower = raw.lowercased()
        if lower.hasPrefix("https://") || lower.hasPrefix("http://") {
            guard let url = URL(string: raw), url.host?.isEmpty == false else { return nil }
            return url
        }
        guard raw.hasPrefix("/"), !raw.hasPrefix("//"), !raw.contains("\\") else { return nil }
        guard let url = URL(string: raw, relativeTo: baseURL)?.absoluteURL, url.host == baseURL.host else { return nil }
        return url
    }

    /// A bare "https://…" in the text becomes a link (trailing punctuation stays text), as on the web.
    private static func linkBareAddresses(_ text: inout AttributedString) {
        let plain = String(text.characters)
        for match in plain.matches(of: bare) {
            let url = String(plain[match.range])
            guard let link = URL(string: url), link.host?.isEmpty == false else { continue }
            let chars = text.characters
            let lower = chars.index(chars.startIndex, offsetBy: plain.distance(from: plain.startIndex, to: match.range.lowerBound))
            let upper = chars.index(lower, offsetBy: plain.distance(from: match.range.lowerBound, to: match.range.upperBound))
            if text[lower..<upper].runs.contains(where: { $0.link != nil }) { continue }
            text[lower..<upper].link = link
        }
    }

    nonisolated(unsafe) private static let bare = /https?:\/\/[^\s)<>"]+[^\s)<>".,;:!?]/
}
