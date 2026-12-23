import XCTest

/// Tay lái của một chiếc iPhone giả lập: chạm, gõ, đợi, và sau mỗi bước chụp ảnh kèm cây giao diện vào thư mục `SHOTS`.
class Phone: XCTestCase {
    let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    let web = XCUIApplication(bundleIdentifier: "com.apple.webapp")
    let site = URL(string: "https://localhost:4173/")!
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
        if let app { try? app.debugDescription.write(toFile: base + ".txt", atomically: true, encoding: .utf8) }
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

    /// Gõ vào ô có nhãn `label` rồi bấm ✓ đóng bàn phím, như người dùng: bàn phím che nút bên dưới, không đóng thì cú chạm trúng phím.
    func fill(_ label: String, _ text: String, file: StaticString = #filePath, line: UInt = #line) {
        let types: [XCUIElement.ElementType] = [.textField, .secureTextField, .textView]
        let match = NSPredicate(format: "label BEGINSWITH %@ AND elementType IN %@", label, types.map { $0.rawValue })
        let field = web.descendants(matching: .any).matching(match).firstMatch
        if !field.waitForExistence(timeout: 30) { XCTFail("Không thấy ô “\(label)”", file: file, line: line) }
        field.tap()
        sleep(2)
        field.typeText(text)
        shot("go-\(label.replacingOccurrences(of: " ", with: "-"))", web)
        tap(web, "Done", file: file, line: line)
        sleep(2)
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
