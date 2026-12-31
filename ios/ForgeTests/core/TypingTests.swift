import Testing
import UIKit
@testable import Forge

@MainActor
struct TypingTests {
    @Test func keystrokesHoldMotionUntilEditingEnds() {
        Typing.watch()
        let field = UITextField()
        NotificationCenter.default.post(name: UITextField.textDidEndEditingNotification, object: field)
        #expect(!Typing.isActive)
        NotificationCenter.default.post(name: UITextField.textDidChangeNotification, object: field)
        #expect(Typing.isActive)
        NotificationCenter.default.post(name: UITextField.textDidEndEditingNotification, object: field)
        #expect(!Typing.isActive)
    }
}
