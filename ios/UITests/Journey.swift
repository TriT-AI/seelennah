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
        tap(web, "Bật")
        // Khóa PRF đã lấy lúc tạo passkey thì vào thẳng. Máy không trả khóa lúc tạo thì app quét lần hai, và iOS đôi khi
        // từ chối ngay mà không hiện bảng: bấm lại một lần như người dùng.
        if find(web, "Chào An").waitForExistence(timeout: 15) { print("PRF LUC TAO: có, không quét lần hai") }
        else {
            print("PRF LUC TAO: không, phải quét lần hai")
            if !confirmPasskey("bat") {
                tap(web, "Bật")
                confirmPasskey("bat-lai")
            }
        }
        see(web, "Chào An", within: 120)
        shot("man-chinh", web)
    }

    func test3_Jobs() {
        web.activate()
        // Người mới: mở tab, gõ chức danh, bấm Tìm là thấy tin. Chưa ai hỏi AI hay CV.
        tap(web, "Việc", until: find(web, "Chức danh muốn tìm"))
        XCTAssert(find(web, "Học", .button).isHittable, "thanh tab nằm ngoài màn")
        shot("tim-viec", web)
        fill("Chức danh muốn tìm", "Backend Developer")
        tap(web, "Tìm", until: find(web, "5 tin"))
        shot("tin", web)
        tap(web, "Senior Backend Developer")
        see(web, "Mô tả")
        shot("chi-tiet-tin", web)
        // Soạn mới cần hồ sơ. AI, token và CV đều là giả; proxy test trả lời thay AI.
        tap(web, "Soạn CV và thư cho tin này")
        see(web, "Kết nối AI")
        shot("noi-ai", web)
        // Nơi nào cũng đổi được địa chỉ (Azure, cổng riêng), và màn hình nói khóa sẽ tới máy chủ nào.
        tap(web, "OpenAI", .any)
        fill("AI Base URL", "https://ten-toi.openai.azure.com")
        see(web, "Khóa và CV sẽ gửi tới ten-toi.openai.azure.com", .staticText)
        shot("noi-ai-azure", web)
        tap(web, "Nơi khác", .any)
        fill("AI Base URL", "https://ai.example.test/v1")
        fill("Khóa API", "sk-test-FAKE-1234")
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
        reach("Lưu và để AI đọc")
        see(web, "Lưu và tiếp tục", within: 90)
        shot("ho-so", web)
        reach("Lưu và tiếp tục")
        fill("Câu trả lời của bạn", "Toi giu he thong thanh toan chay on dinh.")
        tap(web, "Trả lời")
        see(web, "Đúng", .button, within: 60)
        shot("the-chuyen", web)
        reach("Đúng")
        // Xong hồ sơ thì quay lại đúng tin, AI đọc luôn.
        let done = find(web, "Xong", .button)
        if done.waitForExistence(timeout: 15) { done.tap() }
        see(web, "Họ cần gì", within: 60)
        shot("ho-can-gi-lan-dau", web)
    }

    func test4_Write() {
        web.activate()
        tap(web, "Quay lại", until: find(web, "Thông tin liên hệ", .button))
        tap(web, "Thông tin liên hệ")
        fill("Họ tên", "An Nguyen")
        fill("Đường và số nhà", "Musterstr. 1")
        fill("Mã bưu chính", "10115 Berlin")
        fill("Email", "an@example.org")
        fill("Điện thoại", "+49 30 1234567")
        shot("lien-he", web)
        reach("Lưu")
        see(web, "Thông tin liên hệ", .button)
        shot("soan-ho-so", web)
        tap(web, "Quay lại", until: find(web, "Mô tả"))
        tap(web, "Quay lại", until: find(web, "Xếp theo độ hợp", .button))
        reach("Xếp theo độ hợp")
        see(web, "Hợp nhất", within: 60)
        sleep(2)
        shot("tin-theo-diem", web)

        // Từ một tin tới Đã nộp.
        reach("Senior Backend Developer")
        see(web, "Mô tả")
        shot("chi-tiet-co-diem", web)
        tap(web, "Soạn CV và thư cho tin này")
        tap(web, "Mở bản đã có") // test3 đã đọc tin này: mở lại bản cũ, không gọi AI lần nữa
        // Nút bật/tắt (aria-pressed) là Switch với iOS, không phải Button.
        see(web, "Đúng", .switch, within: 60)
        shot("ho-can-gi", web)
        reach("Đúng", .switch)
        reach("Tiếp")
        see(web, "Viết với chuyện này", .button, within: 60)
        shot("chon-chuyen", web)
        reach("Viết với chuyện này")
        sleep(2)
        shot("dang-viet", web)
        let next = find(web, "Xem chỗ cần kiểm tra", .button), save = find(web, "Đã xem xong, lưu", .button)
        for _ in 0..<120 where !next.exists && !save.exists { sleep(1) }
        shot("xem-lai", web)
        var spots = 0
        while next.exists, spots < 30 {
            next.tap()
            spots += 1
            sleep(1)
            if spots == 1 { shot("xem-lai-cho-dau", web) }
        }
        print("CHO XEM: \(spots) chỗ cần kiểm tra")
        shot("xem-lai-het", web)
        tap(web, "Đã xem xong, lưu")
        see(web, "Chia sẻ cả hai", .button, within: 60)
        sleep(4)
        shot("xuat-file", web)
        tap(web, "Chia sẻ cả hai")
        // Bảng chia sẻ thật của iOS, với hai file PDF thật do app tạo trên máy.
        let files = NSPredicate(format: "label BEGINSWITH %@", "Save to Files")
        let found = [web, home].contains { $0.descendants(matching: .any).matching(files).firstMatch.waitForExistence(timeout: 20) }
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
        partner(["do": "say", "text": "🥰"])
        sleep(1)
        shot("chat-emoji-to", web)

        // Nhấn giữ một tin: bảng của app hiện ra, không phải bảng bôi đen hay xem trước link của iPhone.
        let love = find(web, "Yêu bạn", .staticText)
        love.press(forDuration: 0.8)
        see(web, "Thương", .switch, within: 5) // iOS gọi nút có aria-pressed là Switch
        sleep(1)
        shot("chat-bang-tin", web)
        tap(web, "Thương", .switch)
        partner(["do": "wait", "text": "An thả Thương"])
        sleep(1)
        shot("chat-tha-tim", web)
        love.press(forDuration: 0.8)
        tap(web, "Trả lời", within: 5)
        sleep(2)
        XCTAssert(keyboardOpen(), "bấm Trả lời mà bàn phím không mở")
        shot("chat-dang-tra-loi", web)
        box.typeText("Minh cung vay")
        web.buttons.matching(NSPredicate(format: "label == %@", "Gửi")).firstMatch.tap()
        partner(["do": "wait", "text": "Minh cung vay"])
        hideKeyboard()
        shot("chat-tra-loi", web)
        // Kéo ngang để trả lời: tin người ấy sang phải, tin mình sang trái. Bàn phím phải mở ngay khi nhả tay.
        for (text, dx, bar) in [("Được đó!", 110.0, "Trả lời Bình"), ("Minh cung vay", -110.0, "Trả lời tin của bạn")] {
            let from = find(web, text, .staticText).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: dx, dy: 4)), withVelocity: .default, thenHoldForDuration: 0.1)
            see(web, bar, .staticText, within: 5)
            sleep(2)
            XCTAssert(keyboardOpen(), "kéo \(text) để trả lời mà bàn phím không mở")
            shot("chat-keo-tra-loi", web)
            tap(web, "Bỏ trả lời")
            sleep(2)
            XCTAssert(keyboardOpen(), "bỏ trả lời mà bàn phím đóng mất")
            hideKeyboard()
        }
        find(web, "Minh cung vay", .staticText).press(forDuration: 0.8)
        tap(web, "Thu hồi", within: 5)
        see(web, "Giữ lại", .button, within: 5)
        sleep(1)
        shot("chat-thu-hoi-hoi-lai", web)
        tap(web, "Thu hồi")
        partner(["do": "wait", "text": "Tin đã thu hồi"])
        sleep(1)
        XCTAssertFalse(find(web, "Minh cung vay", .staticText).exists, "đã thu hồi mà chữ còn đó")
        shot("chat-thu-hoi", web)
        partner(["do": "say", "text": "https://example.com/pho"])
        let link = web.links.firstMatch
        XCTAssert(link.waitForExistence(timeout: 20), "không thấy link")
        link.press(forDuration: 1.2)
        see(web, "Sao chép", .button, within: 5)
        sleep(1)
        shot("chat-giu-link", web)
        tap(web, "Sao chép")
        sleep(1)

        // Gõ từ khóa thì dải sticker hiện, chạm là gửi, bàn phím vẫn mở. Nút ☺ mở cả bộ.
        box.tap()
        sleep(1)
        box.typeText("vui")
        see(web, "Gửi sticker Vui", .button, within: 10)
        sleep(1)
        shot("chat-dai-sticker", web)
        tap(web, "Gửi sticker Vui")
        partner(["do": "wait", "text": "😄"])
        XCTAssert(keyboardOpen(), "gửi sticker mà bàn phím đóng mất")
        XCTAssertFalse(find(web, "Gửi sticker Vui", .button).exists, "gửi rồi mà dải còn đó")
        shot("chat-sticker-da-gui", web)
        tap(web, "Chọn sticker", until: find(web, "Gửi sticker Trái tim", .button))
        sleep(1)
        shot("chat-bang-sticker", web)
        tap(web, "Gửi sticker Trái tim")
        partner(["do": "wait", "text": "❤️"])
        hideKeyboard()
        sleep(1)
        shot("chat-sticker-hai-tin", web)

        voice(icon)

        // Câu hỏi mỗi ngày: Bình trả lời trước, An chỉ biết là có. An trả lời xong thì cả hai máy cùng mở.
        tap(web, "Thêm")
        tap(web, "Câu hỏi mỗi ngày", within: 10)
        see(web, "Câu trả lời của bạn", within: 10)
        sleep(1)
        shot("cau-hoi", web)
        partner(["do": "answer", "text": "Muon di bien voi An"])
        see(web, "Bình đã trả lời", .staticText)
        XCTAssertFalse(find(web, "Muon di bien voi An", .staticText).exists, "chưa trả lời mà đã thấy câu của Bình")
        shot("cau-hoi-binh-da-tra-loi", web)
        let answer = web.textViews.matching(NSPredicate(format: "label BEGINSWITH %@", "Câu trả lời của bạn")).firstMatch
        answer.tap()
        sleep(2)
        skipKeyboardTip()
        answer.typeText("Minh cung muon di bien")
        if let top = keyboardTop() { XCTAssertLessThanOrEqual(answer.frame.maxY, top, "bàn phím che ô trả lời") }
        shot("cau-hoi-ban-phim", web)
        hideKeyboard()
        tap(web, "Gửi câu trả lời")
        see(web, "Muon di bien voi An", .staticText)
        partner(["do": "opened", "text": "Minh cung muon di bien"])
        sleep(1)
        shot("cau-hoi-da-mo", web)
        tap(web, "Đóng")
        sleep(1)

        // Ngày yêu: chọn bằng bảng lịch của iPhone, số ngày hiện cạnh tên ở cả hai máy.
        tap(web, "Thêm")
        tap(web, "Ngày yêu", within: 10)
        sleep(1)
        see(web, "Ngày bắt đầu").tap()
        sleep(2)
        shot("ngay-yeu-lich", web)
        web.buttons.matching(NSPredicate(format: "label CONTAINS %@", ", 1 ")).firstMatch.tap() // mùng 1 tháng này: luôn không quá hôm nay
        sleep(1)
        web.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12)).tap() // chạm ra ngoài lịch
        sleep(1)
        shot("ngay-yeu-da-chon", web)
        let day = web.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@ AND value CONTAINS %@", "Ngày bắt đầu", "1")).firstMatch
        if day.exists { XCTAssertLessThanOrEqual(day.frame.maxX, web.frame.width - 16, "ô ngày tràn mép phải") } else { XCTFail("không thấy ngày đã chọn") }
        tap(web, "Lưu")
        partner(["do": "love"])
        sleep(1)
        shot("ngay-yeu", web)

        // Lời nhớ nằm trong bảng "+", và rút lại được trong 4 giây.
        tap(web, "Thêm")
        sleep(1)
        shot("chat-bang-them", web)
        tap(web, "Lời nhớ")
        find(web, "Nhớ bạn quá").tap()
        see(web, "Hoàn tác", .button, within: 3)
        shot("chat-hoan-tac", web)
        find(web, "Hoàn tác", .button).tap()
        // Bấm rồi cất máy ngay: iOS sắp cho app ngủ, tin vẫn phải tới người ấy.
        tap(web, "Thêm")
        tap(web, "Lời nhớ")
        see(web, "Hoàn tác", .button, within: 3)
        XCUIDevice.shared.press(.home)
        partner(["do": "wait", "text": "Nhớ bạn quá"])
        sleep(1)
        icon.tap()
        sleep(3)
        shot("chat-quay-lai", web)
        tap(web, "Cài đặt")
        sleep(2)
        shot("cai-dat-app", web)
        tap(web, "Quay lại")
        tap(web, "Học")
        sleep(3)
        shot("hoc-tieng-duc", web)
    }

    /// Tin thoại: micro là micro của Mac, nên chỉ kiểm bản ghi chạy được, không kiểm tiếng gì trong đó.
    private func voice(_ icon: XCUIElement) {
        tap(web, "Ghi tin thoại")
        sleep(2)
        shot("thoai-hoi-quyen", web)
        // iOS hỏi cho app, rồi có khi hỏi thêm cho trang web. Bảng có thể thuộc app hoặc thuộc hệ thống.
        let stop = find(web, "Dừng ghi", .button)
        for _ in 0..<20 where !(stop.exists && stop.isEnabled) {
            for app in [web, home] {
                let yes = app.alerts.buttons.matching(NSPredicate(format: "label IN %@", ["Allow", "OK"])).firstMatch
                if yes.exists { print("QUYEN MICRO:", app == web ? "web" : "he thong", yes.label); yes.tap(); sleep(1) }
            }
            sleep(1)
        }
        XCTAssert(stop.exists && stop.isEnabled, "không bắt đầu ghi được")
        sleep(4)
        shot("thoai-dang-ghi", web)
        stop.tap()
        tap(web, "Nghe lại", within: 10)
        see(web, "Dừng phát", .button, within: 5)
        shot("thoai-nghe-lai", web)
        tap(web, "Gửi tin thoại")
        see(web, "Nghe tin thoại", .button)
        partner(["do": "hear"])
        sleep(1)
        shot("thoai-da-gui", web)

        partner(["do": "speak"])
        let all = web.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Nghe tin thoại"))
        for _ in 0..<20 where all.count < 2 { sleep(1) }
        XCTAssertEqual(all.count, 2, "không nhận được tin thoại của Bình")
        all.element(boundBy: 1).tap()
        see(web, "Dừng phát", .button, within: 5)
        sleep(2)
        XCTAssert(find(web, "Dừng phát", .button).exists, "tin của Bình dừng giữa chừng")
        shot("thoai-nghe-binh", web)

        // Cất máy lúc đang ghi: micro phải tắt, quay lại thì phần đã nói còn đó.
        tap(web, "Ghi tin thoại")
        for _ in 0..<10 where !(stop.exists && stop.isEnabled) {
            for app in [web, home] {
                let yes = app.alerts.buttons.matching(NSPredicate(format: "label IN %@", ["Allow", "OK"])).firstMatch
                if yes.exists { print("QUYEN MICRO LAN HAI:", yes.label); yes.tap(); sleep(1) }
            }
            sleep(1)
        }
        sleep(2)
        XCUIDevice.shared.press(.home)
        sleep(2)
        shot("thoai-cat-may", home) // chấm cam của iOS phải tắt
        icon.tap()
        see(web, "Nghe lại", .button, within: 10)
        shot("thoai-quay-lai", web)
        tap(web, "Bỏ bản ghi")
        see(web, "Ghi tin thoại", .button, within: 5)
    }

    /// Vào bài học, trả lời vài câu để thấy Momo: một câu sai, rồi các câu bấm đại nên đúng hay sai tùy lượt.
    private func lesson() {
        web.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Học 10' OR label BEGINSWITH 'Học tiếp' OR label BEGINSWITH 'Học thêm'")).firstMatch.tap()
        sleep(2)
        shot("bai-tu-moi", web)
        let next = find(web, "Tiếp", .button), quiz = web.descendants(matching: .any).matching(NSPredicate(format: "label == 'Nghĩa là gì?'")).firstMatch
        var right = 0, wrong = 0
        for _ in 0..<24 where right < 1 || wrong < 1 {
            if next.exists { learn(); next.tap(); sleep(1); continue }
            guard quiz.exists else { break } // dạng khác: đã đủ thấy bố cục
            if right + wrong == 0 { shot("bai-dang-hoi", web) }
            quiz.buttons.element(boundBy: 0).tap()
            usleep(350_000)
            if find(web, "Nhớ lại nè").exists {
                if wrong == 0 { sleep(1); shot("bai-sai", web) }
                wrong += 1
            } else {
                if right == 0 { shot("bai-dung", web) }
                right += 1
                sleep(2)
            }
        }
        tap(web, "Dừng học")
        sleep(1)
    }

    /// Giao diện và mèo Momo: từng theme trong bảng chọn, rồi cả app mặc Dâu tây. Xem bản tối: LOOK=dark npm run iphone.
    func test5_Xtheme() {
        web.activate()
        tap(web, "Chat", until: find(web, "Cài đặt", .button))
        tap(web, "Cài đặt", until: find(web, "Giao diện", .button))
        tap(web, "Giao diện", until: find(web, "Dâu tây", .staticText))
        shot("giao-dien-mac-dinh", web)
        for (name, file) in [("Latte", "latte"), ("Oải hương", "oai-huong"), ("Matcha", "matcha"), ("Dâu tây", "dau")] {
            see(web, name, .staticText).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() // ô chọn vô hình phủ lên chữ, nên chạm theo tọa độ
            sleep(1)
            shot("giao-dien-\(file)", web)
        }
        tap(web, "Đóng")
        sleep(1)
        shot("cai-dat-dau", web)
        tap(web, "Quay lại")
        sleep(1)
        tap(web, "Học")
        sleep(2)
        shot("hoc-dau", web) // hôm nay chưa ai học: chỉ có Momo, vừa chào xong
        let momo = see(web, "Vuốt ve Momo", .button)
        let cheek = momo.coordinate(withNormalizedOffset: CGVector(dx: 0.4, dy: 0.45))
        cheek.tap()
        shot("momo-cham", web)
        let tail = momo.coordinate(withNormalizedOffset: CGVector(dx: 0.12, dy: 0.75))
        tail.tap()
        shot("momo-cham-duoi", web)
        for _ in 0..<8 { tail.tap() } // chọc mãi thì dỗi; máy thử bấm chậm, nên chọc chỗ Momo ghét nhất
        shot("momo-doi", web)
        cheek.press(forDuration: 0.05, thenDragTo: momo.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.45)))
        shot("momo-lam-lanh", web)
        XCTAssertTrue(momo.exists, "vuốt Momo thì không được rời màn Học")
        tap(web, "Sổ Momo", until: find(web, "Đóng", .button))
        sleep(1)
        shot("so-momo", web)
        web.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Dỗi'")).firstMatch.tap()
        usleep(600_000)
        shot("so-momo-dien", web)
        tap(web, "Đóng")
        sleep(1)
        sleep(23) // để yên: Momo ngủ
        shot("momo-ngu", web)
        lesson()
        tap(web, "Chat")
        sleep(1)
        shot("chat-dau", web)
        tap(web, "Việc")
        sleep(2)
        shot("viec-dau", web)
    }

    /// Chữ trên mỗi thẻ "Từ mới ✨" đã gặp, theo thứ tự trên màn: (mạo từ), từ, …, nghĩa, câu ví dụ, nghĩa của câu.
    static var met: [[String]] = []
    private func texts() -> [String] { web.staticTexts.allElementsBoundByIndex.map { $0.label.trimmingCharacters(in: .whitespaces) } }
    private func learn() {
        let all = texts()
        if let at = all.firstIndex(where: { $0.hasPrefix("Từ mới") }) { Journey.met.append(Array(all[(at + 1)...])) }
    }

    /// Làm đúng thẻ đang hiện bằng những gì đã thấy ở thẻ từ mới. Dạng không nhận ra được từ thì bấm đại.
    private func answer() {
        let next = find(web, "Tiếp", .button), knew = find(web, "Nhớ rồi", .button), flip = find(web, "Lật thẻ", .button)
        let quiz = web.descendants(matching: .any).matching(NSPredicate(format: "label == 'Nghĩa là gì?'")).firstMatch
        if next.exists { learn(); next.tap(); return }
        if knew.exists { knew.tap(); return }
        // Giữa bài có một điểm ngữ pháp ngắn: đọc quy tắc rồi bấm đại một đáp án, sai thì lượt sau bấm Tiếp.
        let rule = find(web, "Luyện thử", .button), asked = web.descendants(matching: .any).matching(NSPredicate(format: "label == 'Chọn câu trả lời'")).firstMatch
        if rule.exists { rule.tap(); return }
        if asked.exists { asked.buttons.element(boundBy: 0).tap(); return }
        let shown = texts()
        let card = Journey.met.first { met in met.prefix(2).contains { word in shown.contains { $0 == word || word.hasSuffix(" " + $0) } } } ?? []
        if web.buttons["der"].exists {
            let article = card.prefix(1).compactMap { $0.split(separator: " ").first.map(String.init) }.first { ["der", "die", "das"].contains($0) }
            web.buttons[article ?? "der"].tap()
        } else if quiz.exists {
            let choices = quiz.buttons.allElementsBoundByIndex
            (choices.first { card.contains($0.label) } ?? choices[0]).tap()
        } else if flip.exists { flip.tap() }
    }

    /// Thứ tự các miếng ghép lại đúng thành `rest` (viết thường, không dấu cuối). Miếng thừa thì bỏ lại.
    private func order(_ tiles: [String], _ rest: String) -> [String]? {
        if rest.isEmpty { return [] }
        for (i, tile) in tiles.enumerated() where rest == tile.lowercased() || rest.hasPrefix(tile.lowercased() + " ") || rest.hasPrefix(tile.lowercased() + ",") {
            var others = tiles
            others.remove(at: i)
            let left = rest.dropFirst(tile.count).trimmingCharacters(in: .whitespaces)
            if let more = order(others, left) { return [tile] + more }
        }
        return nil
    }

    /// Nối cặp, ngay sau các câu xếp: trượt một lần rồi nối hết. Nút có aria-pressed thì iOS coi là công tắc.
    private func connect() {
        let group = { (label: String) in self.web.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label)).firstMatch }
        let left = group("Từ"), right = group("Nghĩa")
        XCTAssert(right.waitForExistence(timeout: 15), "không thấy bài nối cặp")
        sleep(1)
        shot("noi-cap", web)
        let words = left.switches.allElementsBoundByIndex.map(\.label), meanings = right.switches.allElementsBoundByIndex.map(\.label)
        let meaning = { (word: String) -> String? in
            let card = Journey.met.first { $0.first == word || $0.prefix(2).joined(separator: " ") == word || $0.dropFirst().first == word }
            return card.flatMap { card in meanings.first { card.contains($0) } }
        }
        guard let first = words.first, let own = meaning(first), let other = meanings.first(where: { $0 != own }) else { return XCTFail("không nhận ra từ: \(words), \(meanings)") }
        left.switches[first].tap()
        right.switches[other].tap()
        shot("noi-cap-sai", web)
        XCTAssertEqual(left.switches.matching(NSPredicate(format: "isEnabled == true")).count, words.count, "trượt mà mất cặp")
        for (i, word) in words.enumerated() {
            guard let its = meaning(word) else { return XCTFail("không nhận ra từ “\(word)”") }
            left.switches[word].tap()
            right.switches[its].tap()
            if i == 1 { shot("noi-cap-dang-do", web) }
        }
        shot("noi-cap-xong", web)
        sleep(5)
        XCTAssertFalse(right.exists, "nối xong mà không sang thẻ")
    }

    private func middle(_ element: XCUIElement) -> XCUICoordinate { element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)) }

    /// Bài xếp câu: kéo bằng ngón tay thật. Chỗ này chỉ iPhone mới trả lời được: trang có cuộn theo không, cú kéo có bị iOS giành không.
    func test5_Yxepcau() {
        web.activate()
        if find(web, "Chat", .button).exists { tap(web, "Học") }
        sleep(2)
        web.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Học 10' OR label BEGINSWITH 'Học tiếp' OR label BEGINSWITH 'Học thêm'")).firstMatch.tap()
        sleep(2)
        let bank = web.descendants(matching: .any).matching(NSPredicate(format: "label == 'Các miếng'")).firstMatch
        let line = web.descendants(matching: .any).matching(NSPredicate(format: "label == 'Câu đang xếp'")).firstMatch
        for _ in 0..<80 where !bank.exists { answer(); usleep(1_300_000) }
        XCTAssert(bank.exists, "học hết bài mà không gặp xếp câu")
        sleep(2)
        shot("xep-trong", web)

        var failed = false, passed = false
        for _ in 0..<4 where bank.exists && !passed {
            let shown = texts(), tiles = bank.buttons.allElementsBoundByIndex.map(\.label)
            guard let card = Journey.met.first(where: { met in met.dropFirst(2).contains { shown.contains($0) && $0.count > 8 } }),
                  let at = card.firstIndex(where: { shown.contains($0) && $0.count > 8 }),
                  let right = order(tiles, card[at - 1].lowercased().trimmingCharacters(in: CharacterSet(charactersIn: ".!?"))) else {
                return XCTFail("không ghép được: \(tiles), trên màn: \(shown)")
            }
            let end = line.coordinate(withNormalizedOffset: CGVector(dx: 0.96, dy: 0.88)), title = see(web, "Xếp thành câu", .staticText)
            let top = title.frame.minY
            let wanted = failed ? right : right.reversed()
            for (i, tile) in wanted.enumerated() {
                middle(bank.buttons[tile].firstMatch).press(forDuration: 0.05, thenDragTo: end)
                usleep(600_000)
                XCTAssertEqual(line.buttons.count, i + 1, "kéo “\(tile)” không vào câu")
                XCTAssertEqual(title.frame.minY, top, accuracy: 1, "trang cuộn theo miếng đang kéo")
                if i == 1 && !failed {
                    shot("xep-dang-do", web)
                    // Đổi chỗ trong câu: kéo miếng hai ra trước miếng một, rồi kéo lại.
                    for _ in 0..<2 {
                        let first = line.buttons.element(boundBy: 0).label.lowercased(), second = line.buttons.element(boundBy: 1)
                        middle(second).press(forDuration: 0.05, thenDragTo: line.buttons.element(boundBy: 0).coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.5)))
                        usleep(600_000)
                        XCTAssertNotEqual(line.buttons.element(boundBy: 0).label.lowercased(), first, "không đổi được chỗ")
                    }
                }
            }
            shot(failed ? "xep-du-dung" : "xep-du-sai", web)
            tap(web, "Kiểm tra")
            if failed {
                usleep(300_000)
                shot("xep-dung", web)
                passed = true
            } else {
                see(web, "Gần được rồi", within: 5)
                sleep(1)
                shot("xep-sai", web)
                tap(web, "Tiếp")
                failed = true
                sleep(2)
            }
        }
        XCTAssert(failed && passed, "chưa thấy đủ một câu sai và một câu đúng")
        connect()
        if find(web, "Dừng học", .button).exists { tap(web, "Dừng học") }
        sleep(1)
    }

    /// Một điểm ngữ pháp qua cả ba bậc: hiểu, xếp, gõ. Gõ cả câu bằng bàn phím thật là chỗ dễ hỏng nhất: tự sửa chữ, che nút.
    func test5_Zgrammar() {
        web.activate()
        if !find(web, "Ngữ pháp", .button).waitForExistence(timeout: 5) { tap(web, "Học") } // đang ở màn Học mà chạm "Học" là trúng nút Học thêm
        sleep(1)
        reach("Ngữ pháp")
        see(web, "Mỗi điểm bốn bậc")
        sleep(1)
        shot("ngu-phap", web)
        tap(web, "Chia động từ")
        see(web, "Luyện thử", .button)
        sleep(1)
        shot("ngu-phap-quy-tac", web)
        tap(web, "Luyện thử")
        see(web, "tôi (ich)", .button)
        sleep(1)
        shot("ngu-phap-hieu", web)
        tap(web, "tôi (ich)")
        see(web, "Ai học tiếng Đức?", within: 15)
        sleep(1)
        tap(web, "bạn (du)")

        // Đúng hai lần là lên bậc xếp.
        let bank = web.descendants(matching: .any).matching(NSPredicate(format: "label == 'Các miếng'")).firstMatch
        for sentence in ["trinkst du tee mit zucker", "wir trinken abends tee"] {
            XCTAssert(bank.waitForExistence(timeout: 15), "không lên bậc xếp")
            sleep(2)
            guard let tiles = order(bank.buttons.allElementsBoundByIndex.map(\.label), sentence) else { return XCTFail("không ghép được “\(sentence)”") }
            if sentence.hasPrefix("wir") { shot("ngu-phap-xep", web) }
            for tile in tiles { bank.buttons[tile].firstMatch.tap(); usleep(400_000) }
            tap(web, "Kiểm tra")
            sleep(4) // giọng đọc hết câu rồi mới sang
        }

        // Bậc gõ: câu đầu sai một đuôi, câu sau đúng.
        let box = web.textFields["Câu trả lời"].firstMatch
        XCTAssert(box.waitForExistence(timeout: 15), "không lên bậc gõ")
        sleep(1)
        shot("ngu-phap-go", web)
        box.tap()
        sleep(2)
        skipKeyboardTip()
        box.typeText("Ich trinkt zwei Liter am Tag")
        XCTAssertEqual(box.value as? String, "Ich trinkt zwei Liter am Tag", "bàn phím tự sửa chữ")
        if let top = keyboardTop() { XCTAssertLessThanOrEqual(box.frame.maxY, top, "bàn phím che ô gõ") }
        shot("ngu-phap-ban-phim", web)
        box.typeText("\n")
        see(web, "Gần được rồi", within: 10)
        sleep(2)
        shot("ngu-phap-go-sai", web)
        tap(web, "Tiếp")
        XCTAssert(box.waitForExistence(timeout: 15), "không sang câu gõ sau")
        sleep(1)
        box.tap()
        sleep(1)
        box.typeText("wie feiert ihr neujahr\n")
        usleep(500_000)
        shot("ngu-phap-go-dung", web)
        sleep(4)
        if find(web, "Dừng học", .button).exists { tap(web, "Dừng học") }
        see(web, "Mỗi điểm bốn bậc")
        sleep(1)
        shot("ngu-phap-len-bac", web)
        XCTAssert(find(web, "Chia động từ Gõ", .button).exists || find(web, "Chia động từGõ", .button).exists, "danh sách không ghi bậc gõ: \(find(web, "Chia động từ", .button).label)")
        tap(web, "Quay lại")
        sleep(1)
    }

    /// Chờ micro mở, bấm Cho phép nếu iOS hỏi. Bảng có thể thuộc app hoặc thuộc hệ thống.
    private func allowMic(_ stop: XCUIElement) {
        for _ in 0..<20 where !(stop.exists && stop.isEnabled) {
            for app in [web, home] {
                let yes = app.alerts.buttons.matching(NSPredicate(format: "label IN %@", ["Allow", "OK"])).firstMatch
                if yes.exists { print("QUYEN MICRO NOI THEO:", yes.label); yes.tap(); sleep(1) }
            }
            sleep(1)
        }
        XCTAssert(stop.exists && stop.isEnabled, "không bắt đầu ghi được")
    }

    /// Nghe chép, nói theo, rồi gửi người ấy một câu.
    func test5_Znghenoi() {
        web.activate()
        if !find(web, "Nghe và nói", .button).waitForExistence(timeout: 5) { tap(web, "Học") }
        sleep(1)
        reach("Nghe và nói")
        see(web, "Nghe rồi chép", .staticText)
        sleep(2)
        shot("nghe-chep", web)
        tap(web, "Chậm hơn")
        let box = web.textFields["Câu trả lời"].firstMatch
        box.tap()
        sleep(2)
        skipKeyboardTip()
        shot("nghe-chep-ban-phim", web)
        box.typeText("ich\n")
        see(web, "Gần được rồi", within: 10)
        sleep(2)
        shot("nghe-chep-sai", web)
        tap(web, "Tiếp")

        tap(web, "Nói theo")
        let stop = web.buttons.matching(NSPredicate(format: "label == 'Dừng'")).firstMatch
        allowMic(stop)
        sleep(3)
        shot("noi-dang-ghi", web)
        stop.tap()
        tap(web, "Nghe lại mình", within: 10)
        see(web, "Dừng phát", .button, within: 5)
        shot("noi-nghe-lai", web)
        tap(web, "Giống rồi")
        usleep(500_000)
        shot("noi-giong", web)
        sleep(4)

        // Làm nốt cho hết bài: câu chép thì xem đáp án, câu nói thì để sau.
        let done = see(web, "Dừng học", .button)
        for _ in 0..<30 where done.exists && !find(web, "Xong bài nghe nói").exists {
            for name in ["Tiếp", "Không nhớ", "Để sau"] where find(web, name, .button).exists { find(web, name, .button).tap(); sleep(1); break }
        }
        see(web, "Nói cho", within: 10)
        sleep(1)
        shot("nhiem-vu-noi", web)
        tap(web, "Ghi tin thoại")
        let end = find(web, "Dừng ghi", .button)
        allowMic(end)
        sleep(2)
        end.tap()
        see(web, "Gửi tin thoại", .button, within: 10)
        shot("nhiem-vu-nghe-lai", web)
        tap(web, "Gửi tin thoại")
        see(web, "Đã gửi cho", within: 20)
        shot("nhiem-vu-da-gui", web)
        tap(web, "Xong")
        sleep(1)
    }

    /// Lộ trình: chọn nhịp, bật, rồi màn Học có hàng lộ trình.
    func test5_Zplan() {
        web.activate()
        if !find(web, "Ngữ pháp", .button).waitForExistence(timeout: 5) { tap(web, "Học") }
        sleep(1)
        reach("Lộ trình")
        see(web, "Xong A1 khoảng")
        sleep(1)
        shot("lo-trinh", web)
        let five = web.descendants(matching: .any).matching(NSPredicate(format: "label == '5'")).firstMatch
        XCTAssert(five.waitForExistence(timeout: 5), "không thấy lựa chọn 5 buổi")
        five.tap()
        sleep(1)
        shot("lo-trinh-nam-buoi", web)
        reach("Muốn học quá A1?", .any)
        sleep(1)
        shot("lo-trinh-cuoi", web)
        reach("Bật lộ trình")
        see(web, "Lộ trình Tuần này", .button, within: 10) // VoiceOver đọc cả hàng thành một câu
        sleep(1)
        shot("hoc-co-lo-trinh", web)
        let row = find(web, "Lộ trình", .button).label
        XCTAssertTrue(row.contains("/5 buổi"), "chưa lưu nhịp vừa chọn: \(row)")
    }

    /// Đăng xuất phải ra được màn chào (từng treo ở đây), rồi chỉ passkey là đọc lại được tin:
    /// khóa PRF lấy lúc tạo và lúc quét phải là một.
    /// Đăng xuất xóa sạch máy, nên vào lại cũng là thử "máy mới": số từ đã gặp phải về đủ từ bản sao mã hóa.
    func test6_SignOut() {
        web.activate()
        let learned = progress("ban-sao-truoc")
        tap(web, "Chat", until: find(web, "Cài đặt", .button))
        tap(web, "Cài đặt", until: find(web, "Đăng xuất", .button))
        see(web, "Đọc tin ở máy mới")
        reach("Đăng xuất")
        sleep(2)
        shot("hoi-dang-xuat", web)
        tap(web, "Đăng xuất")
        see(web, "Tôi đã có tài khoản", .button, within: 30)
        sleep(3)
        XCTAssertFalse(find(web, "Bạn đã bị đăng xuất").exists, "tự đăng xuất mà khóa còn trên máy")
        shot("da-dang-xuat", web)
        tap(web, "Tôi đã có tài khoản", until: find(web, "Passkey", .button))
        tap(web, "Passkey")
        confirmPasskey("vao-lai")
        see(web, "Yêu bạn", .staticText, within: 60)
        shot("doc-lai-tin", web)
        XCTAssertEqual(progress("ban-sao-sau"), learned, "đăng nhập lại mà tiến độ học không về đủ")
    }

    /// Dòng chủ đề đang học ("Đang học · 10/116") sau khi bản sao đã lưu xong.
    private func progress(_ name: String) -> String {
        let saved = web.staticTexts.matching(NSPredicate(format: "label == 'Đã lưu bản sao'")).firstMatch
        // Đang ở màn Học rồi thì đừng chạm: chữ "Học" khớp cả nút "Học thêm", bấm vào là mở bài mới.
        if !saved.waitForExistence(timeout: 10) { tap(web, "Học", until: saved) }
        let topic = web.buttons.matching(NSPredicate(format: "label CONTAINS 'Đang học'")).firstMatch.label
        XCTAssertTrue(topic.contains("/"), "không thấy số từ đã gặp: \(topic)")
        let grammar = find(web, "Ngữ pháp", .button).label
        XCTAssertFalse(grammar.contains(" 0/"), "chưa thấy điểm ngữ pháp nào đã học: \(grammar)")
        reach("Đã lưu bản sao", .staticText)
        shot(name, web)
        return topic + grammar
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
