#!/bin/bash
# Chạy hành trình trên iPhone giả lập, giống nhau trên Mac cá nhân và GitHub Actions.
# Dùng: npm run iphone. Ảnh, cây giao diện và log nằm ở test-results/iphone.
set -euo pipefail
cd "$(dirname "$0")/.."
if ! xcrun --find simctl >/dev/null 2>&1; then
  export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
  [ -d "$DEVELOPER_DIR" ] || { echo "Chưa có Xcode: cài từ App Store trước."; exit 1; }
fi
for port in 4173 4174; do
  if lsof -nP -iTCP:$port -sTCP:LISTEN >/dev/null 2>&1; then echo "Cổng $port đang bận (npm run dev?): tắt nó rồi chạy lại."; exit 1; fi
done

SHOTS="$PWD/test-results/iphone"
mkdir -p "$SHOTS"
rm -f "${SHOTS:?}"/*.png "${SHOTS:?}"/*.txt "${SHOTS:?}"/*.log
PIDS=()
# Chỉ dọn tiến trình do script này mở. Mỗi cái là một nhóm riêng (set -m) nên tắt được cả con của nó.
clean() {
  for pid in "${PIDS[@]:-}"; do [ -n "$pid" ] && kill -- "-$pid" 2>/dev/null; done
  return 0
}
trap clean EXIT

# Một máy ảo riêng, xóa trắng mỗi lần: không đụng máy ảo khác, và lượt nào cũng như iPhone mới.
NAME="Seelennah Test"
UDID=$(xcrun simctl list devices available -j | node -e '
  const all = Object.values(JSON.parse(require("fs").readFileSync(0)).devices).flat();
  console.log(all.find((d) => d.name === process.argv[1])?.udid ?? "")' "$NAME")
if [ -n "$UDID" ]; then
  xcrun simctl shutdown "$UDID" 2>/dev/null || true
  xcrun simctl erase "$UDID"
else
  PICK=$(xcrun simctl list runtimes available -j | node -e '
    const newest = (list, key) => list.sort((a, b) => a[key].localeCompare(b[key], "en", { numeric: true })).at(-1);
    const ios = newest(JSON.parse(require("fs").readFileSync(0)).runtimes.filter((r) => r.platform === "iOS"), "version");
    if (!ios) { console.error("Chưa có iOS: chạy xcodebuild -downloadPlatform iOS"); process.exit(1); }
    console.log(newest(ios.supportedDeviceTypes.filter((d) => /^iPhone \d+$/.test(d.name)), "name").identifier, ios.identifier)')
  UDID=$(xcrun simctl create "$NAME" "${PICK% *}" "${PICK#* }")
fi
xcrun simctl bootstatus "$UDID" -b
xcrun simctl spawn "$UDID" notifyutil -s com.apple.BiometricKit.enrollmentChanged 1
xcrun simctl spawn "$UDID" notifyutil -p com.apple.BiometricKit.enrollmentChanged

npm run build
set -m
E2E_PORT=4174 npm run preview:test >"$SHOTS/server.log" 2>&1 & PIDS+=($!)
E2E_PORT=4174 node ios/server.mjs >"$SHOTS/proxy.log" 2>&1 & PIDS+=($!)
ok=""
for _ in $(seq 60); do curl -sf http://localhost:4173/api/health >/dev/null && ok=1 && break; sleep 2; done
[ -n "$ok" ] || { echo "Server không lên:"; tail -30 "$SHOTS"/*.log; exit 1; }
# Làm nóng server: lần đầu trả một file có thể mất cả chục giây.
for path in / /manifest.webmanifest /icons/icon-192.png /icons/apple-touch-icon.png; do curl -sf "http://localhost:4173$path" >/dev/null || true; done
xcrun simctl openurl "$UDID" http://localhost:4173/ || true
# Face ID luôn “khớp mặt” khi máy hỏi.
(while sleep 2; do xcrun simctl spawn "$UDID" notifyutil -p com.apple.BiometricKit_Sim.pearl.match; done) >/dev/null 2>&1 & PIDS+=($!)

TEST=(-project ios/Seelennah.xcodeproj -scheme UITests -destination "id=$UDID" -derivedDataPath "$PWD/test-results/derived")
xcodebuild build-for-testing -quiet "${TEST[@]}"
TEST_RUNNER_SHOTS="$SHOTS" xcodebuild test-without-building "${TEST[@]}" 2>&1 | tee "$SHOTS/xcode.log" | grep -E "Test Case|error:|\*\* "
