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
        fill("Tên gọi", "An")
        XCTAssertEqual(name.value as? String, "An")
        tap(web, "Tạo bằng passkey")
        confirmPasskey("tao")
        see(web, "Đã cất", within: 120)
        shot("ma-khoi-phuc", web)
        tap(web, "Đã cất", until: find(web, "Để sau", .button))
        shot("doi-may", web)
        tap(web, "Bật") // quét passkey lần nữa, lấy khóa PRF
        // iOS đôi khi từ chối ngay mà không hiện bảng; app mời thử lại, nên bấm lại một lần như người dùng. Báo cáo có ghi.
        if !confirmPasskey("bat") {
            tap(web, "Bật")
            confirmPasskey("bat-lai")
        }
        see(web, "Chào An", within: 120)
        shot("man-chinh", web)
    }

    func test3_Jobs() {
        web.activate()
        tap(web, "Học và Tìm việc", until: find(web, "Tìm việc", .button))
        shot("ung-dung", web)
        tap(web, "Tìm việc", until: find(web, "Địa chỉ AI"))
        shot("tim-viec", web)
        // AI, token và CV đều là giả; proxy test trả lời thay AI.
        fill("Địa chỉ AI", "https://ai.example.test/v1")
        fill("Token", "sk-test-FAKE-1234")
        fill("Tên model", "test-model")
        tap(web, "Thử kết nối")
        // iOS 27 tưởng token là mật khẩu và mời lưu. Từ chối như người cẩn thận, và ghi vào báo cáo.
        let later = web.buttons["Not Now"].firstMatch
        if later.waitForExistence(timeout: 15) {
            print("LUU MAT KHAU: iOS mời lưu token AI")
            shot("moi-luu-mat-khau", web)
            later.tap()
        }
        see(web, "Nội dung CV", within: 60)
        shot("cv-trong", web)
        fill("Nội dung CV", "Backend-Entwickler bei Nordpay GmbH in Berlin von 2021 bis heute: Zahlungssystem für 2 Mio. Nutzer betrieben. TypeScript und SQL.")
        tap(web, "Lưu CV")
        see(web, "Lưu và tiếp tục", within: 90)
        shot("ho-so", web)
        tap(web, "Lưu và tiếp tục")
        fill("Câu trả lời của bạn", "Toi giu he thong thanh toan chay on dinh.")
        tap(web, "Trả lời")
        see(web, "Đúng", .button, within: 60)
        shot("the-chuyen", web)
        tap(web, "Đúng")
        see(web, "Soạn hồ sơ ứng tuyển", within: 60)
        shot("tong-quan", web)
    }

    func test4_Write() {
        web.activate()
        tap(web, "Soạn hồ sơ ứng tuyển")
        tap(web, "Thông tin liên hệ")
        fill("Họ tên", "An Nguyen")
        fill("Đường và số nhà", "Musterstr. 1")
        fill("Mã bưu chính", "10115 Berlin")
        fill("Email", "an@example.org")
        fill("Điện thoại", "+49 30 1234567")
        shot("lien-he", web)
        tap(web, "Lưu")
        tap(web, "Soạn cho một tin mới")
        fill("Tin tuyển dụng", "Backend-Entwickler bei Beispiel GmbH. TypeScript und SQL. Erfahrung mit Zahlungen. Kleines Team.")
        tap(web, "Đọc tin")
        // Nút bật/tắt (aria-pressed) là Switch với iOS, không phải Button.
        see(web, "Đúng", .switch, within: 60)
        shot("ho-can-gi", web)
        tap(web, "Đúng", .switch)
        tap(web, "Tiếp")
        see(web, "Dùng chuyện này", .button, within: 60)
        shot("chon-chuyen", web)
        tap(web, "Dùng chuyện này")
        tap(web, "Viết thư và CV")
        sleep(2)
        shot("dang-viet", web)
        see(web, "Đã xem xong, lưu", .button, within: 120)
        shot("xem-lai", web)
        tap(web, "Đã xem xong, lưu")
        see(web, "Thư (PDF)", .button, within: 60)
        shot("xuat-file", web)
        tap(web, "Thư (PDF)")
        tap(web, "Chia sẻ hoặc lưu", within: 60)
        // Bảng chia sẻ thật của iOS, với file PDF thật do app tạo trên máy.
        let save = NSPredicate(format: "label BEGINSWITH %@", "Save to Files")
        let found = [web, home].contains { $0.descendants(matching: .any).matching(save).firstMatch.waitForExistence(timeout: 20) }
        shot("bang-chia-se", web)
        XCTAssert(found, "bảng chia sẻ của iOS không hiện")
    }

    func test5_Chat() {
        // Mở lại app từ icon như người dùng: khỏi phải lần ngược ra khỏi màn Tìm việc.
        web.terminate()
        XCUIDevice.shared.press(.home)
        sleep(2)
        let icon = home.icons["Seelennah"].firstMatch
        for _ in 0..<4 where !icon.isHittable { home.swipeLeft(); sleep(1) }
        icon.tap()
        confirmPasskey("mo-khoa") // app khóa khi mở lại: quét Face ID như người dùng
        tap(web, "Tôi mời", within: 90)
        tap(web, "Tạo mã mời")
        let code = web.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "SN1.")).firstMatch
        XCTAssert(code.waitForExistence(timeout: 30), "không đọc được mã mời")
        shot("ma-moi", web)
        partner(["do": "join", "code": code.label])
        see(web, "Giống nhau", .button, within: 60)
        shot("bon-hinh", web)
        tap(web, "Giống nhau")
        let box = web.textViews.firstMatch
        XCTAssert(box.waitForExistence(timeout: 90), "không vào được phòng chat")
        sleep(3)
        shot("chat-trong", web)
        partner(["do": "say", "text": "Chào An, tối nay mình ăn gì?"])
        see(web, "Chào An, tối nay", .staticText)
        shot("chat-nhan-tin", web)
        box.tap()
        sleep(2)
        shot("chat-ban-phim", web)
        box.typeText("Pho nha, 7 gio minh qua don")
        shot("chat-dang-go", web)
        web.buttons.matching(NSPredicate(format: "label == %@", "Gửi")).firstMatch.tap() // khớp đúng chữ: còn nút “Gửi lời nhớ”
        partner(["do": "wait", "text": "Pho nha, 7 gio minh qua don"])
        sleep(2)
        shot("chat-da-gui", web)
        for text in ["Được đó!", "Nhớ mang theo áo mưa nha, dự báo nói chiều nay mưa to từ năm giờ tới tận khuya, đừng để bị ướt rồi cảm.", "Yêu bạn 💛"] {
            partner(["do": "say", "text": text])
        }
        see(web, "Yêu bạn", .staticText)
        shot("chat-nhieu-tin", web)
        hideKeyboard()
        shot("chat-dong-ban-phim", web)
        tap(web, "Cài đặt")
        sleep(2)
        shot("cai-dat-app", web)
        tap(web, "Quay lại")
        tap(web, "Ứng dụng")
        sleep(1)
        tap(web, "Học tiếng Đức")
        sleep(3)
        shot("hoc-tieng-duc", web)
    }

    /// Sai “người ấy” (ios/partner.mjs) làm một việc và đợi xong.
    private func partner(_ body: [String: String], file: StaticString = #filePath, line: UInt = #line) {
        var request = URLRequest(url: URL(string: "http://127.0.0.1:4175/")!)
        request.httpMethod = "POST"
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        request.timeoutInterval = 120
        let done = expectation(description: "partner")
        var answer = "không trả lời"
        URLSession.shared.dataTask(with: request) { data, response, error in
            answer = (response as? HTTPURLResponse)?.statusCode == 200 ? "" : (data.flatMap { String(data: $0, encoding: .utf8) } ?? "\(String(describing: error))")
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 130)
        if !answer.isEmpty { XCTFail("Người ấy không làm được “\(body["do"] ?? "")”: \(answer)", file: file, line: line) }
    }
}
