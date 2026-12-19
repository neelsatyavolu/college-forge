import Foundation
import Testing
@testable import Forge

@Suite("Aid estimate")
struct AidEstimateTests {
    private func reply(_ json: String) throws -> AidEstimateReply {
        try JSONDecoder().decode(DataEnvelope<AidEstimateReply>.self, from: Data(json.utf8)).data
    }

    @Test func moneyAndIndexMatchTheWeb() {
        #expect(AidEstimateFormat.money(12000) == "$12,000")
        #expect(AidEstimateFormat.money(-1500) == "-$1,500")
        #expect(AidEstimateFormat.money(0) == "$0")
        #expect(AidEstimateFormat.index(12198) == "12,198")
        #expect(AidEstimateFormat.index(-1500) == "-1,500")
    }

    @Test func rangesCollapseWhenEndsMatch() {
        #expect(AidEstimateFormat.range(nil) == "—")
        #expect(AidEstimateFormat.range(AidRange(low: 5000, high: 5000)) == "$5,000")
        #expect(AidEstimateFormat.range(AidRange(low: 5000, high: 9000)) == "$5,000 to $9,000")
        #expect(AidEstimateFormat.range(AidRange(low: -1500, high: 2000), AidEstimateFormat.index) == "-1,500 to 2,000")
    }

    @Test func pellText() {
        #expect(AidEstimateFormat.pell(nil) == "—")
        #expect(AidEstimateFormat.pell(AidPell(eligible: "no", amount: AidRange(low: 0, high: 0))) == "Not likely")
        #expect(AidEstimateFormat.pell(AidPell(eligible: "maybe", amount: AidRange(low: 0, high: 3000))) == "Maybe, up to $3,000")
        #expect(AidEstimateFormat.pell(AidPell(eligible: "yes", amount: AidRange(low: 7395, high: 7395))) == "Likely, $7,395")
        #expect(AidEstimateFormat.pellDetail(nil) == "Pell goes to families with lower SAIs.")
    }

    @Test func budgetFitAndBasisLabels() {
        #expect(AidEstimateFormat.budget(nil) == "No cap set")
        #expect(AidEstimateFormat.budget(30000) == "Up to $30,000")
        #expect(AidEstimateFormat.fit("yes")?.label == "Fits budget")
        #expect(AidEstimateFormat.fit("maybe")?.fit == .close)
        #expect(AidEstimateFormat.fit("no")?.label == "Over budget")
        #expect(AidEstimateFormat.fit(nil) == nil)
        #expect(AidEstimateFormat.basis("full_need") == "Meets full need")
        #expect(AidEstimateFormat.basis("something_new") == "No data yet")
        #expect(AidEstimateFormat.detailsToggle(given: 0) == "Add aid details for a better estimate")
        #expect(AidEstimateFormat.detailsToggle(given: 3) == "Edit your aid details (3 of 12)")
    }

    @Test func decodesTheServerShape() throws {
        let r = try reply("""
        {"success":true,"data":{"schools":[],"totals":{},
        "estimate":{"status":"ok","awardYear":"2027-28","sai":{"low":4000,"high":9000},"pell":{"eligible":"maybe","amount":{"low":0,"high":2500}},
        "assumptions":["Household of 3."],"source":"https://example.gov/guide","budgetCap":40000,
        "schools":[{"slug":"test-u","name":"Test University","coa":"82000","need":null,"netPrice":{"low":20000,"high":26000},"basis":"full_need","fitsBudget":"yes","note":"Meets full need."},
        {"slug":"other","name":"Other College","coa":null,"netPrice":null,"basis":"none","fitsBudget":null,"note":"No data."}]},
        "checklist":[{"id":"fsa-id","title":"Make FSA IDs","why":"You need one.","items":["Student","Parent"],"links":[{"label":"FSA ID","url":"https://example.gov/fsa"}],"done":true}],
        "details":{"householdSize":4,"parentStatus":"married","parentAgi":85000},
        "why":{"householdSize":"Bigger households get a larger allowance."}}}
        """)
        let e = try #require(r.estimate)
        #expect(e.status == "ok")
        #expect(e.sai == AidRange(low: 4000, high: 9000))
        #expect(e.budgetCap == 40000)
        #expect(e.schools.count == 2)
        #expect(e.schools[0].coa == 82000)
        #expect(e.schools[1].netPrice == nil)
        #expect(r.checklist.first?.done == true)
        #expect(r.checklist.first?.links.first?.label == "FSA ID")
        #expect(r.details == ["householdSize": "4", "parentStatus": "married", "parentAgi": "85000"])
        #expect(r.why["householdSize"]?.isEmpty == false)
    }

    @Test func notApplyingDecodesWithNoSchools() throws {
        let r = try reply(#"{"data":{"estimate":{"status":"not_applying","awardYear":"2027-28","sai":null,"pell":null,"assumptions":[],"source":"","schools":[],"budgetCap":null}}}"#)
        #expect(r.estimate?.status == "not_applying")
        #expect(r.estimate?.budgetCap == nil)
        #expect(r.details.isEmpty)
    }

    @Test func formHasTheWebsTwelveQuestions() {
        #expect(AidDetailField.all.count == 12)
        #expect(Set(AidDetailField.all.map(\.key)).count == 12)
    }

    @Test func draftPatchSendsEveryFieldAndClearsSkippedOnes() {
        var draft = AidDetailsDraft(saved: ["householdSize": "4", "parentStatus": "married"])
        #expect(!draft.isDirty(comparedTo: ["householdSize": "4", "parentStatus": "married"]))
        draft["parentAgi"] = "$85,000"
        draft["parentStatus"] = ""
        #expect(draft.isDirty(comparedTo: ["householdSize": "4", "parentStatus": "married"]))
        let patch = draft.patch
        #expect(patch.count == 12)
        #expect(patch["householdSize"] == .number(4))
        #expect(patch["parentAgi"] == .number(85000))
        #expect(patch["parentStatus"] == .null)
        #expect(patch["benefits"] == .null)
    }

    @Test func draftFlagsOutOfRangeNumbers() {
        var draft = AidDetailsDraft(saved: [:])
        #expect(draft.problem == nil)
        draft["householdSize"] = "20"
        #expect(draft.problem == "People in your household must be a number from 1 to 15.")
        draft["householdSize"] = "abc"
        #expect(draft.problem != nil)
        draft["householdSize"] = "5"
        draft["inCollege"] = "0"
        #expect(draft.problem == "Family members in college in 2027-28 must be a number from 1 to 8.")
    }
}
