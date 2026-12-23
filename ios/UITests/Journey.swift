import XCTest

final class Journey: Phone {
    func test1_Install() {
        // Lần đầu trên máy ảo chậm, Safari có thể mở quá giờ: đã được mở sẵn từ ngoài, ở đây chỉ đưa lên trước.
        safari.activate()
        XCUIDevice.shared.system.open(site)
        see(safari, "Cài Seelennah", within: 90)
        shot("cai-dat", safari)
        let tip = safari.buttons["Close"].firstMatch
        if tip.exists { tip.tap() }
        shot("cai-dat-2", safari)
        let more = safari.buttons.matching(NSPredicate(format: "label IN %@ OR identifier IN %@", ["More", "Page Menu", "More Menu"], ["MoreMenuButton", "MoreButton", "PageFormatMenuButton"])).firstMatch
        XCTAssert(more.waitForExistence(timeout: 10), "không thấy nút ⋯")
        more.tap()
        sleep(2)
        shot("menu", safari)
        tap(safari, "Share", .any)
        sleep(4)
        shot("chia-se", safari)
        if !find(safari, "Add to Home Screen").exists, find(safari, "View More").exists { find(safari, "View More").tap(); sleep(1) }
        if !find(safari, "Add to Home Screen").isHittable { safari.swipeUp(); sleep(1) }
        shot("chia-se-2", safari)
        tap(safari, "Add to Home Screen", .any)
        // Đợi trang này tải xong tên và icon: bấm Add sớm thì icon chỉ là một chữ “S”.
        let title = safari.textFields.matching(NSPredicate(format: "value == %@", "Seelennah")).firstMatch
        XCTAssert(title.waitForExistence(timeout: 60), "trang thêm vào màn hình chính không tải xong")
        sleep(10)
        shot("them", safari)
        safari.buttons["Add"].firstMatch.tap()
        sleep(4)
        shot("man-hinh-chinh", home)
    }

    func test2_SignUp() {
        XCUIDevice.shared.press(.home)
        sleep(2)
        let icon = home.icons["Seelennah"].firstMatch
        for _ in 0..<4 where !icon.isHittable { home.swipeLeft(); sleep(1) } // nút Home đưa về trang 1, icon mới nằm trang sau
        icon.tap()
        if !web.wait(for: .runningForeground, timeout: 60) { print("WEBAPP state", web.state.rawValue, "safari", safari.state.rawValue) }
        sleep(5)
        shot("mo-tu-icon", home)
        shot("mo-tu-icon-web", web)
        // Tiến trình web có thể chết ngay sau khi tải: ghi lại rồi mở lại app, để vẫn thấy được các bước sau.
        for _ in 0..<2 where !find(web, "Bắt đầu", .button).waitForExistence(timeout: 40) {
            print("TRANG CHET, mở lại")
            shot("trang-chet", web)
            web.terminate()
            sleep(2)
            for _ in 0..<4 where !icon.isHittable { home.swipeLeft(); sleep(1) }
            icon.tap()
        }
        let name = web.textFields.firstMatch
        tap(web, "Bắt đầu", until: name)
        name.tap()
        sleep(2)
        shot("ban-phim", web)
        name.typeText("An")
        shot("da-go", web)
        // Bàn phím che nút bên dưới: đóng nó như người dùng, bằng dấu ✓. Không đóng thì cú chạm trúng phím.
        tap(web, "Done")
        sleep(2)
        XCTAssertEqual(name.value as? String, "An")
        shot("dong-ban-phim", web)
        tap(web, "Tạo bằng passkey")
        sleep(6)
        shot("passkey", web)
        shot("passkey-home", home)
        for app in [home, web, XCUIApplication(bundleIdentifier: "com.apple.AuthenticationServicesUI"), XCUIApplication(bundleIdentifier: "com.apple.AuthKitUIService")] {
            let go = app.buttons["Continue"].firstMatch
            if go.exists { print("CONTINUE ở", app); go.tap(); break }
        }
        sleep(8)
        shot("sau-passkey", web)
        shot("sau-passkey-home", home)
        see(web, "Đã cất", within: 60)
        shot("ma-khoi-phuc", web)
        tap(web, "Đã cất", until: find(web, "Để sau", .button))
        shot("doi-may", web)
        tap(web, "Bật", until: find(web, "Chào An")) // quét passkey lần nữa, lấy khóa PRF
        shot("man-chinh", web)
        tap(web, "Học và Tìm việc", until: find(web, "Tìm việc", .button))
        shot("ung-dung", web)
        tap(web, "Tìm việc", until: find(web, "Địa chỉ AI"))
        shot("tim-viec", web)
    }
}
