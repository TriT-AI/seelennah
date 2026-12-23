import XCTest

/// Thăm dò: cái gì chạm được trên iPhone giả lập. Mỗi bước chụp ảnh và ghi cây giao diện ra máy chủ.
final class Probe: XCTestCase {
    let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    let out = ProcessInfo.processInfo.environment["SHOTS"] ?? "/tmp/shots"
    var step = 0

    func shot(_ name: String, _ app: XCUIApplication) {
        step += 1
        let base = "\(out)/x\(String(format: "%02d", step))-\(name)"
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: base + ".png"))
        try? app.debugDescription.write(toFile: base + ".txt", atomically: true, encoding: .utf8)
    }
    func tap(_ app: XCUIApplication, _ label: String, _ seconds: TimeInterval = 10) -> Bool {
        let hit = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", label)).firstMatch
        guard hit.waitForExistence(timeout: seconds) else { print("KHÔNG THẤY \(label)"); return false }
        hit.tap()
        return true
    }

    func testProbe() {
        continueAfterFailure = true
        safari.launch()
        sleep(3)
        shot("safari", safari)
        XCUIDevice.shared.system.open(URL(string: "http://localhost:4173/")!)
        sleep(8)
        shot("welcome", safari)
        print("BẮT ĐẦU", tap(safari, "Bắt đầu"))
        sleep(2)
        shot("name", safari)
        let field = safari.webViews.textFields.firstMatch
        if field.waitForExistence(timeout: 5) { field.tap(); sleep(2); shot("keyboard", safari); field.typeText("An") }
        shot("typed", safari)
        print("PASSKEY", tap(safari, "Tạo bằng passkey"))
        sleep(5)
        shot("passkey-app", safari)
        shot("passkey-home", home)
        print("CONTINUE", tap(home, "Continue", 5))
        sleep(6)
        shot("after-passkey", home)
        shot("after-passkey-safari", safari)
        safari.terminate()
        safari.launch()
        XCUIDevice.shared.system.open(URL(string: "http://localhost:4173/")!)
        sleep(6)
        shot("again", safari)
        print("MORE", tap(safari, "More", 5) || tap(safari, "Page Menu", 5))
        sleep(2)
        shot("more", safari)
        print("SHARE", tap(safari, "Share", 5))
        sleep(4)
        shot("share", safari)
        safari.swipeUp()
        sleep(1)
        shot("share-up", safari)
        print("ADD", tap(safari, "Add to Home Screen", 5))
        sleep(3)
        shot("add", safari)
        print("ADD2", tap(safari, "Add", 5))
        sleep(4)
        shot("home", home)
        print("ICON", tap(home, "Seelennah", 5))
        sleep(6)
        shot("standalone", home)
    }
}
