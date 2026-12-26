import Foundation
import Testing
@testable import Forge

@Suite("Verify with Duo")
struct DuoVerifyTests {
    private func app(_ extra: String) throws -> TrackedApplication {
        try JSONDecoder().decode(TrackedApplication.self, from: Data(#"{"id":"a","name":"Alpha U","status":"complete"\#(extra)}"#.utf8))
    }

    @Test func readsTheCodeThenTheAnswer() throws {
        guard case .code("123")? = try DuoStreamLine.parse(#"{"duoCode":"123"}"#) else { Issue.record("no code"); return }
        guard case .finished(let reply)? = try DuoStreamLine.parse(#"{"success":true,"checked":[{"id":"a","name":"Alpha U"}]}"#) else { Issue.record("no answer"); return }
        #expect(reply.checked?.first?.id == "a")
        #expect(try DuoStreamLine.parse("not json") == nil)
        #expect(try DuoStreamLine.parse("{}") == nil)
        #expect(throws: APIError.server(status: 200, message: "Try later.")) { try DuoStreamLine.parse(#"{"success":false,"error":"Try later."}"#) }
    }

    @Test func offeredWhenTheLatestCheckStoppedAtDuo() throws {
        let failed = try app(#","portal":{"checkedAt":1,"ok":false,"error":"Duo","code":"mfa","duo":true}"#)
        #expect(PortalPresentation.needsDuo(failed))
        #expect(!PortalPresentation.isLoginProblem(failed.portal), "the login is right; it only needs a push approved")
        #expect(PortalPresentation.needsDuo(try app(#","portal":{"checkedAt":1,"ok":true},"lastFailure":{"at":2,"error":"Duo","duo":true}"#)))
        #expect(!PortalPresentation.needsDuo(try app(#","portal":{"checkedAt":1,"ok":true}"#)))
        #expect(!PortalPresentation.needsDuo(try app(#","portal":{"checkedAt":1,"ok":false,"code":"mfa"}"#)))
        #expect(!PortalPresentation.needsDuo(try app("")))
    }

    @Test func saysHowItWent() throws {
        #expect(PortalPresentation.duoResult(name: "Alpha U", checked: try app(#","portal":{"checkedAt":1,"ok":true}"#)).ok)
        let denied = PortalPresentation.duoResult(name: "Alpha U", checked: try app(#","portal":{"checkedAt":1,"ok":true},"lastFailure":{"at":2,"error":"The push was denied."}"#))
        #expect(!denied.ok)
        #expect(denied.text == "Alpha U: The push was denied.")
        #expect(PortalPresentation.duoResult(name: "Alpha U", checked: nil).text == "Alpha U: Duo didn’t finish.")
    }
}
