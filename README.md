# Seelennah

Web app nhắn tin và xem khoảng cách cho cặp đôi trên iPhone, mã hóa đầu cuối. *Seelennah*: gần nhau trong tâm hồn.

- **Không email, không mật khẩu:** đăng nhập bằng Face ID.
- **Server không đọc được** tin nhắn, tên hay vị trí.
- **Ghép cặp bằng QR**, so bốn emoji để chống nghe lén.
- **Mất máy** thì dùng mã khôi phục.

## Bảo mật tới đâu?

Lộ toàn bộ mã nguồn và database vẫn không đọc được nội dung. App **không** chống được người vận hành cố ý phát hành bản bị sửa, máy đã nhiễm mã độc, hay người có mã khôi phục của bạn. Chưa có bên độc lập kiểm định. Chi tiết: [mô hình đe dọa](docs/superpowers/specs/2026-12-10-couple-app-design.md#4-mô-hình-đe-dọa), [giao thức](docs/protocol.md), [báo lỗi](SECURITY.md).

## Chạy trên máy

```bash
npm ci
npm run dev        # http://localhost:4173
npm test           # test đơn vị và test tấn công
npx playwright install webkit chromium
npm run e2e        # test hai người dùng thật từ đầu tới cuối
```

## Deploy (Cloudflare, miễn phí)

```bash
npx wrangler login
npm run deploy           # tự tạo database và deploy
npm run secrets:make     # tạo mã đăng ký và khóa thông báo vào .env.deploy
npm run secrets:upload
```

Mặc định phải có mã đăng ký (`SIGNUP_CODE` trong `.env.deploy`). Muốn ai cũng đăng ký được thì đổi `SIGNUP_OPEN` thành `"true"` trong `wrangler.jsonc`.

**Chốt tên miền trước khi có người dùng:** passkey gắn với tên miền, đổi thì mọi người phải dùng mã khôi phục.

Tự deploy từ GitHub: thêm secret `CLOUDFLARE_API_TOKEN` và `CLOUDFLARE_ACCOUNT_ID` vào environment `production`, rồi đặt biến `DEPLOY_ENABLED` = `true`.

## Công nghệ

React, TypeScript, Hono, Cloudflare Workers, D1, Durable Objects, libsodium. Giấy phép [AGPL-3.0](LICENSE).
