import XCTest

/// Tay lái của một chiếc iPhone giả lập: chạm, gõ, đợi, và sau mỗi bước chụp ảnh kèm cây giao diện vào thư mục `SHOTS`.
class Phone: XCTestCase {
    let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    let web = XCUIApplication(bundleIdentifier: "com.apple.webapp")
    let site = URL(string: "https://localhost:4173/")!
    /// Từ iOS 27, bàn phím thuộc tiến trình riêng, không còn trong cây giao diện của app.
    let input = XCUIApplication(bundleIdentifier: "com.apple.InputUI")
    static var step = 0

    override func setUp() { continueAfterFailure = false }

    override func record(_ issue: XCTIssue) {
        shot("HONG", web.state == .runningForeground ? web : home)
        super.record(issue)
    }

    func shot(_ name: String, _ app: XCUIApplication? = nil) {
        Phone.step += 1
        let dir = ProcessInfo.processInfo.environment["SHOTS"] ?? "/tmp/shots"
        let base = "\(dir)/\(String(format: "%02d", Phone.step))-\(name)"
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: base + ".png"))
        if let app {
            var tree = app.debugDescription
            if app == web, let top = keyboardTop() { tree += "\n    Toolbar, 0x0, {{0.0, \(top - 68)}, {402.0, 68.0}}, label: 'Bàn phím iOS 27'\n" }
            try? tree.write(toFile: base + ".txt", atomically: true, encoding: .utf8)
        }
    }

    /// Mép trên của bàn phím iOS 27 (kể cả hàng gợi ý chữ); nil nếu bàn phím không mở hoặc iOS cũ hơn.
    func keyboardTop() -> CGFloat? {
        guard #available(iOS 27, *) else { return nil } // iOS 26 có tiến trình này nhưng hỏi nó thì treo tới hết giờ
        guard input.state != .notRunning, input.state != .unknown else { return nil }
        let keys = input.keyboards.firstMatch, hints = input.otherElements["SystemInputAssistantView"].firstMatch
        guard keys.exists, keys.frame.height > 100 else { return nil }
        return hints.exists && hints.frame.height > 0 ? min(hints.frame.minY, keys.frame.minY) : keys.frame.minY
    }

    func keyboardOpen() -> Bool { web.buttons["Done"].firstMatch.exists || keyboardTop() != nil }

    /// iPhone mới thỉnh thoảng phủ lời mách "vuốt để gõ" lên cả bàn phím: bấm Continue như người dùng.
    func skipKeyboardTip() {
        guard keyboardTop() != nil else { return }
        let tip = find(input, "Continue")
        if tip.exists { tip.tap(); sleep(1) }
    }

    /// Bấm ✓ như người dùng: bàn phím che nút bên dưới, không đóng thì cú chạm trúng phím.
    func hideKeyboard(file: StaticString = #filePath, line: UInt = #line) {
        skipKeyboardTip()
        let done = web.buttons["Done"].firstMatch
        if done.exists { done.tap() }
        else if let top = keyboardTop() {
            // iOS 27 không đặt tên cho ✓: nó nằm bên phải thanh cao 68 pt ngay trên bàn phím.
            web.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: web.frame.width - 40, dy: top - 34)).tap()
        }
        sleep(2)
        if keyboardOpen() { XCTFail("bàn phím không đóng", file: file, line: line) }
    }

    /// Phần tử đầu tiên có nhãn bắt đầu bằng `label` (chữ trên nút, tiêu đề, dòng chữ).
    func find(_ app: XCUIApplication, _ label: String, _ type: XCUIElement.ElementType = .any) -> XCUIElement {
        app.descendants(matching: type).matching(NSPredicate(format: "label BEGINSWITH %@", label)).firstMatch
    }

    @discardableResult
    func see(_ app: XCUIApplication, _ label: String, _ type: XCUIElement.ElementType = .any, within seconds: TimeInterval = 30, file: StaticString = #filePath, line: UInt = #line) -> XCUIElement {
        let hit = find(app, label, type)
        if !hit.waitForExistence(timeout: seconds) { XCTFail("Không thấy “\(label)”", file: file, line: line) }
        return hit
    }

    func tap(_ app: XCUIApplication, _ label: String, _ type: XCUIElement.ElementType = .button, within seconds: TimeInterval = 30, file: StaticString = #filePath, line: UInt = #line) {
        see(app, label, type, within: seconds, file: file, line: line).tap()
    }

    /// Chạm rồi đợi `next` hiện ra. Chạm đúng lúc màn đang vẽ có thể bị hụt: chạm lại, và ghi "CHAM HUT" ra log để còn biết.
    func tap(_ app: XCUIApplication, _ label: String, until next: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        let button = see(app, label, .button, within: 60, file: file, line: line)
        sleep(2)
        for _ in 0..<3 {
            if button.exists { button.tap() }
            if next.waitForExistence(timeout: 10) { return }
            print("CHAM HUT", label)
        }
        XCTFail("Chạm “\(label)” mà màn không đổi", file: file, line: line)
    }

    /// Nút nằm dưới mép màn: kéo lên tới khi bấm được. Kéo sát mép phải để không trúng ô nhập hay nút.
    func reach(_ label: String, _ type: XCUIElement.ElementType = .button, file: StaticString = #filePath, line: UInt = #line) {
        let hit = see(web, label, type, file: file, line: line)
        for _ in 0..<12 where !hit.isHittable || hit.frame.maxY > web.frame.height - 60 {
            web.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.7)).press(forDuration: 0.05, thenDragTo: web.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.4)), withVelocity: .default, thenHoldForDuration: 0.1)
            usleep(400_000)
        }
        hit.tap()
    }

    /// Gõ vào ô có nhãn `label` rồi đóng bàn phím.
    func fill(_ label: String, _ text: String, file: StaticString = #filePath, line: UInt = #line) {
        let types: [XCUIElement.ElementType] = [.textField, .secureTextField, .textView]
        let match = NSPredicate(format: "label BEGINSWITH %@ AND elementType IN %@", label, types.map { $0.rawValue })
        let field = web.descendants(matching: .any).matching(match).firstMatch
        if !field.waitForExistence(timeout: 30) { XCTFail("Không thấy ô “\(label)”", file: file, line: line) }
        field.tap()
        sleep(2)
        field.typeText(text)
        shot("go-\(label.replacingOccurrences(of: " ", with: "-"))", web)
        hideKeyboard(file: file, line: line)
    }

    /// Bảng passkey của iOS nằm ngoài app (SpringBoard), nút xanh của nó không phải kiểu Button. Face ID do ios/run.sh “khớp mặt”.
    /// Trả về false nếu iOS không hiện bảng.
    @discardableResult
    func confirmPasskey(_ name: String) -> Bool {
        let go = home.descendants(matching: .any).matching(identifier: "ASAuthorizationControllerContinueButton").firstMatch
        guard go.waitForExistence(timeout: 30) else { print("PASSKEY không có bảng:", name); shot("khong-co-bang", web); return false }
        shot("passkey-\(name)", home)
        go.tap()
        sleep(5)
        shot("passkey-\(name)-sau", home)
        return true
    }
}
