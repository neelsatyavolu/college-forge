import Foundation
import Testing
@testable import Forge

/// The copilot's Markdown, as the web's ocRich reads it (public/hub/ChatTiles.jsx).
@Suite("More: copilot Markdown")
struct MoreChatMarkdownTests {
    private let base = URL(string: "https://forge.example")!

    @Test func paragraphsAndLists() {
        let blocks = MoreChatMarkdown.blocks("First line\nsecond line\n\n- one\n- two\n\n1. Finish\n2) Send")
        #expect(blocks == [
            .paragraph(["First line", "second line"]),
            .bullets(["one", "two"]),
            .numbered([.init(number: "1", text: "Finish"), .init(number: "2", text: "Send")]),
        ])
    }

    @Test func mixedLinesStayAParagraph() {
        #expect(MoreChatMarkdown.blocks("1. Finish\nthen rest") == [.paragraph(["1. Finish", "then rest"])])
    }

    @Test func tableRightUnderText() {
        let md = "Your schools:\n| School | Chance |\n|---|--:|\n| Test U | 42% |\n| Sample | 18% |\nAfter"
        #expect(MoreChatMarkdown.blocks(md) == [
            .paragraph(["Your schools:"]),
            .table(header: ["School", "Chance"], rightAligned: [false, true], rows: [["Test U", "42%"], ["Sample", "18%"]]),
            .paragraph(["After"]),
        ])
    }

    @Test func shortRowsArePadded() {
        let blocks = MoreChatMarkdown.blocks("| A | B | C |\n| - - | --- | :---: |\n|x|y|z|")
        // "- -" isn't a rule cell, so this isn't a table.
        #expect(blocks.count == 1)
        let table = MoreChatMarkdown.blocks("| A | B |\n|---|---|\n| only |")
        #expect(table == [.table(header: ["A", "B"], rightAligned: [false, false], rows: [["only", ""]])])
    }

    @Test func onlyWebAndSameSiteLinksStay() {
        #expect(MoreChatMarkdown.safeLink("https://apply.test.edu/x", baseURL: base)?.absoluteString == "https://apply.test.edu/x")
        #expect(MoreChatMarkdown.safeLink("/hub/applications", baseURL: base)?.absoluteString == "https://forge.example/hub/applications")
        #expect(MoreChatMarkdown.safeLink("//evil.example/x", baseURL: base) == nil)
        #expect(MoreChatMarkdown.safeLink("javascript:alert(1)", baseURL: base) == nil)
        #expect(MoreChatMarkdown.safeLink("mailto:a@b.c", baseURL: base) == nil)
        #expect(MoreChatMarkdown.safeLink("relative/path", baseURL: base) == nil)
    }

    @Test func inlineKeepsBoldAndSafeLinks() {
        let text = MoreChatMarkdown.inline("**Test U** first. See [Applications](/hub/applications) or [bad](javascript:x).", baseURL: base)
        #expect(String(text.characters) == "Test U first. See Applications or bad.")
        let links = text.runs.compactMap(\.link).map(\.absoluteString)
        #expect(links == ["https://forge.example/hub/applications"])
        let bold = text.runs.contains { $0.inlinePresentationIntent?.contains(.stronglyEmphasized) == true }
        #expect(bold)
    }

    @Test func bareAddressesBecomeLinks() {
        let text = MoreChatMarkdown.inline("Apply at https://apply.test.edu/start.", baseURL: base)
        #expect(text.runs.compactMap(\.link).map(\.absoluteString) == ["https://apply.test.edu/start"])
        #expect(String(text.characters).hasSuffix("start."))
    }
}
