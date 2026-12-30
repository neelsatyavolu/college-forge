import SwiftUI
import Testing
@testable import Forge

/// Words and colors shared by every list (DESIGN.md: a dot and a word).
struct StatusStyleTests {
    @Test func tiersUseTheirDesignTones() {
        #expect(CollegeTier.reach.tone == Theme.warn)
        #expect(CollegeTier.target.tone == Theme.ink)
        #expect(CollegeTier.safety.tone == Theme.good)
    }
}
