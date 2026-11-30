import Foundation
import Testing
@testable import Forge

@Suite("College keeps fields it doesn't model")
struct CollegePassThroughTests {
    private let json = #"""
    {"slug":"example","name":"Example University","short":"Example","tier":"target","major":"History",
     "research":[{"key":"notes","value":"Two teacher recs"}],"netPriceForYou":{"low":18000,"high":24000},
     "supplementsNeeded":true,"deadlines":[{"plan":"RD","date":"2027-01-05","sourceUrl":"https://example.edu/apply","cycle":2026}],
     "tags":[{"label":"Test-optional","tone":"good","source":"catalog"}],"plans":[{"plan":"ED","rate":"18%","year":2025}]}
    """#

    @Test func roundTripKeepsUnknownFields() throws {
        let college = try JSONDecoder().decode(College.self, from: Data(json.utf8))
        #expect(college.major == "History")
        #expect(college.extras["supplementsNeeded"] == .bool(true))
        let out = try JSONSerialization.jsonObject(with: JSONEncoder().encode(college)) as! [String: Any]
        #expect((out["research"] as? [[String: Any]])?.first?["value"] as? String == "Two teacher recs")
        #expect((out["netPriceForYou"] as? [String: Any])?["high"] as? Double == 24000)
        #expect(out["supplementsNeeded"] as? Bool == true)
        let deadline = (out["deadlines"] as? [[String: Any]])?.first
        #expect(deadline?["sourceUrl"] as? String == "https://example.edu/apply")
        #expect(deadline?["cycle"] as? Double == 2026)
        #expect((out["tags"] as? [[String: Any]])?.first?["source"] as? String == "catalog")
        #expect((out["plans"] as? [[String: Any]])?.first?["year"] as? Double == 2025)
        #expect(out["tier"] as? String == "target")
        #expect(out["extras"] == nil)
    }

    @Test func nilOptionalsAreLeftOut() throws {
        let out = try JSONSerialization.jsonObject(with: JSONEncoder().encode(College(slug: "a", name: "A"))) as! [String: Any]
        #expect(Set(out.keys) == ["slug", "name", "short"])
    }

    @Test func editedFieldsWinOverExtras() throws {
        var college = try JSONDecoder().decode(College.self, from: Data(json.utf8))
        college.major = "Economics"
        let out = try JSONSerialization.jsonObject(with: JSONEncoder().encode(college)) as! [String: Any]
        #expect(out["major"] as? String == "Economics")
    }
}
