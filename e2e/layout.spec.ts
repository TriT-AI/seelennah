import { expect, test } from "@playwright/test";

for (const [width, height] of [[375, 667], [390, 844], [402, 874], [420, 912], [440, 956]] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${width}x${height} ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme });
      await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
      await page.goto("/");
      await expect(page.getByRole("button")).toHaveText(["Bắt đầu", "Tôi đã có tài khoản"]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      for (const button of await page.getByRole("button").all()) {
        const box = await button.boundingBox();
        expect(box!.height).toBeGreaterThanOrEqual(44);
        expect(box!.y + box!.height).toBeLessThanOrEqual(height);
      }
    });
  }
}

test("ô nhập chữ đủ 16px để Safari không tự phóng to", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await page.goto("/");
  await page.getByRole("button", { name: "Tôi đã có tài khoản" }).tap();
  await page.getByRole("dialog").getByRole("button", { name: /^Mã khôi phục/ }).tap();
  await expect(page.getByLabel("Mã khôi phục")).toBeVisible();
  for (const input of await page.locator("input, textarea").all()) {
    expect(await input.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  }
});

// iOS tô thanh trạng thái bằng một màu đặc, lấy từ phần tử cố định ở mép trên: rộng hết màn hình, cao hơn 10px, màu đặc.
// Lệch màu với đầu trang là thành một mảng đen ở tai thỏ.
for (const colorScheme of ["light", "dark"] as const) {
  test(`thanh trạng thái liền màu với app, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    const edge = await page.locator(".top-edge").evaluate((el) => {
      const { position, backgroundColor } = getComputedStyle(el);
      const { top, width, height } = el.getBoundingClientRect();
      return { position, backgroundColor, top, full: width === window.innerWidth, tall: height > 10 };
    });
    const hex = (await page.locator(`meta[name="theme-color"][media*="${colorScheme}"]`).getAttribute("content"))!;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    expect(edge).toEqual({ position: "fixed", backgroundColor: `rgb(${r}, ${g}, ${b})`, top: 0, full: true, tall: true });
  });
}

for (const ready of [true, false]) {
  test(`máy ${ready ? "đã" : "chưa"} có passkey: ${ready ? "không làm phiền" : "chỉ cách bật, nhưng vẫn cho tạo"}`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.addInitScript((value) => {
      Object.defineProperty(navigator, "standalone", { value: true });
      Object.defineProperty(window, "PublicKeyCredential", { value: { isUserVerifyingPlatformAuthenticatorAvailable: async () => value } });
    }, ready);
    await page.goto("/");
    await page.getByRole("button", { name: "Bắt đầu" }).tap();
    await page.getByLabel("Tên gọi").fill("An");
    await expect(page.getByText("Đồng bộ hóa iPhone này")).toBeVisible({ visible: !ready });
    await expect(page.getByRole("button", { name: "Tạo bằng passkey" })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  });
}

// setup.css từng viết đè lớp .chip và button.link của cả app: nút chip ở Study co còn 36px, link ở Chat bị đổi màu.
test("CSS của màn thiết lập không lan sang .chip và .link dùng chung", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Bắt đầu" })).toBeVisible();
  const seen = await page.evaluate(() => {
    document.body.insertAdjacentHTML("beforeend", `<button id="probe-chip" class="chip">x</button><button id="probe-link" class="link">y</button>`);
    const chip = document.getElementById("probe-chip")!;
    const link = document.getElementById("probe-link")!;
    return {
      chipMin: getComputedStyle(chip).minHeight,
      chipHeight: chip.getBoundingClientRect().height,
      linkColor: getComputedStyle(link).color,
      linkWeight: getComputedStyle(link).fontWeight,
      bodyColor: getComputedStyle(document.body).color,
    };
  });
  expect(seen.chipMin).toBe("44px");
  expect(seen.chipHeight).toBeGreaterThanOrEqual(44);
  // button.link gốc: color: inherit và chữ thường, không được thành màu --muted hay đậm 500.
  expect(seen.linkColor).toBe(seen.bodyColor);
  expect(seen.linkWeight).not.toBe("500");
});

// Bảng trượt mở theo đường cong của iOS (--ease-ios); tắt hẳn khi người dùng giảm chuyển động.
for (const motion of ["no-preference", "reduce"] as const) {
  test(`bảng trượt: đường cong iOS, chuyển động ${motion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true })); // không thì WebKit hiện màn hướng dẫn cài app
    await page.goto("/");
    const open = page.getByRole("button", { name: "Tôi đã có tài khoản" });
    if (test.info().project.name === "webkit") await open.tap(); // iPhone giả lập chỉ nhận chạm
    else await open.click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    const style = await sheet.evaluate((el) => {
      const { animationName, animationTimingFunction, animationDuration } = getComputedStyle(el);
      return { animationName, animationTimingFunction, animationDuration };
    });
    if (motion === "reduce") expect(style.animationName).toBe("none");
    else expect(style).toEqual({ animationName: "rise", animationTimingFunction: "cubic-bezier(0.32, 0.72, 0, 1)", animationDuration: "0.4s" });
  });
}
