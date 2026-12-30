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
npm run secrets:make     # tạo khóa thông báo vào .env.deploy
npm run secrets:upload
```

Ai cũng đăng ký được, tối đa `DAILY_SIGNUPS` người mỗi ngày. Muốn khóa đăng ký thì đổi `SIGNUP_OPEN` thành `"false"` trong `wrangler.jsonc`.

**Chốt tên miền trước khi có người dùng:** passkey gắn với tên miền, đổi thì mọi người phải dùng mã khôi phục.

### Tự deploy từ GitHub

Merge vào `main` là GitHub chạy test, qua hết thì sửa database rồi deploy. Chuẩn bị một lần:

1. Environment `production`, chỉ cho nhánh `main`, có secret `CLOUDFLARE_ACCOUNT_ID` và `CLOUDFLARE_API_TOKEN`. Token chỉ cần quyền **Workers Scripts: Edit** và **D1: Edit**.
2. Biến `DEPLOY_ENABLED` = `true`. Muốn ngừng tự deploy thì đổi thành `false`.

## Công nghệ

React, TypeScript, Hono, Cloudflare Workers, D1, Durable Objects, libsodium. Giấy phép [AGPL-3.0](LICENSE).

Hình mèo Momo (`scripts/art/momo.webp`, `src/client/momo.bin`) không thuộc giấy phép AGPL. Muốn dùng lại thì phải hỏi.

Tiếng Momo (`scripts/art/meow/`) cắt từ bản thu mèo thật, giấy phép CC0. Trên Freesound: [Kitten Playing, Growling](https://freesound.org/people/ecfike/sounds/476731/) của ecfike, [tiny meow 2](https://freesound.org/people/Ineedfreesoundeffectspls/sounds/877612/) của Ineedfreesoundeffectspls, [meow-1](https://freesound.org/people/nathan-osman/sounds/686775/) của nathan-osman, [catpurrchirp](https://freesound.org/people/dreamstobecome/sounds/535318/) của dreamstobecome, [cat-meow-annoyed](https://freesound.org/people/steprock/sounds/845517/) của steprock, [female cat short meoow](https://freesound.org/people/Lupsi/sounds/448018/) của Lupsi. Trên OpenGameArt: [Cat Purr & Meow](https://opengameart.org/content/cat-purr-meow) của Kerzoven, [Meow](https://opengameart.org/content/meow) của IgnasD, [Cat Flapping Ears sound](https://opengameart.org/content/cat-flapping-ears-sound) của Bashar3A.
