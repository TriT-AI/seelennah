#!/bin/bash
# Chạy hành trình trên iPhone giả lập, trên máy Mac có Xcode. Không chạy trên GitHub (docs/tu-dong/iphone.md).
# Dùng: npm run iphone. Chỉ vài bước: npm run iphone -- test1_Install test2_SignUp test5_Xtheme (hai bước đầu luôn cần). Ảnh, cây giao diện và log nằm ở test-results/iphone.
set -euo pipefail
cd "$(dirname "$0")/.."
if ! xcrun --find simctl >/dev/null 2>&1; then
  export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
  [ -d "$DEVELOPER_DIR" ] || { echo "Chưa có Xcode: cài từ App Store trước."; exit 1; }
fi
for port in 4173 4174 4175; do
  if lsof -nP -iTCP:$port -sTCP:LISTEN >/dev/null 2>&1; then echo "Cổng $port đang bận (npm run dev?): tắt nó rồi chạy lại."; exit 1; fi
done

SHOTS="$PWD/test-results/iphone"
mkdir -p "$SHOTS"
rm -f "${SHOTS:?}"/*.png "${SHOTS:?}"/*.txt "${SHOTS:?}"/*.log "${SHOTS:?}"/*.ips "${SHOTS:?}"/BAO-CAO.md "${SHOTS:?}"/*.mp4
STARTED="$SHOTS/started"; touch "$STARTED"
PIDS=()
# Chỉ dọn tiến trình do script này mở. Mỗi cái là một nhóm riêng (set -m) nên tắt được cả con của nó.
clean() {
  if [ -n "${VIDEO:-}" ]; then kill -INT "$VIDEO" 2>/dev/null; wait "$VIDEO" 2>/dev/null; fi
  # Bằng chứng khi trang web chết giữa chừng: báo cáo crash của WebKit và log nói vì sao tiến trình bị tắt. Chỉ lấy của lượt này.
  find "$HOME/Library/Logs/DiagnosticReports" -name "com.apple.WebKit*" -newer "$STARTED" -exec cp {} "$SHOTS/" \; 2>/dev/null
  if [ -n "${UDID:-}" ]; then
    xcrun simctl spawn "$UDID" log show --last 6m --style compact --predicate '(process == "Web" OR process BEGINSWITH "com.apple.WebKit") AND (eventMessage CONTAINS[c] "crash" OR eventMessage CONTAINS[c] "terminat" OR eventMessage CONTAINS[c] "jetsam" OR eventMessage CONTAINS[c] "unresponsive" OR eventMessage CONTAINS[c] "memory limit" OR eventMessage CONTAINS[c] "didClose")' 2>/dev/null | tail -300 >"$SHOTS/webkit.log"
    xcrun simctl spawn "$UDID" log show --last 10m --info --style compact --predicate 'process CONTAINS "AuthenticationServices" OR subsystem CONTAINS "AuthenticationServices" OR (subsystem == "com.apple.WebKit" AND category == "WebAuthn")' 2>/dev/null | tail -400 >"$SHOTS/passkey.log"
  fi
  { vm_stat; sysctl hw.memsize vm.swapusage; uptime; } >"$SHOTS/may.log" 2>/dev/null
  for pid in "${PIDS[@]:-}"; do [ -n "$pid" ] && kill -- "-$pid" 2>/dev/null; done
  node ios/report.mjs "$SHOTS" || true
  return 0
}
trap clean EXIT

# Xcode 27 gỡ ổ iOS khi không máy ảo nào chạy: gắn lại trước, không thì máy ảo báo "runtime profile not found".
for _ in $(seq 30); do
  xcrun simctl list runtimes available | grep -q "^iOS" && break
  xcrun simctl runtime scan-and-mount >/dev/null 2>&1 || true
  sleep 2
done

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
# Sáng hay tối: LOOK=dark npm run iphone. Phải mở lại màn hình chính thì iOS 27 mới đổi hẳn.
if [ "${LOOK:-light}" = dark ]; then xcrun simctl ui "$UDID" appearance dark; sleep 2; xcrun simctl spawn "$UDID" launchctl stop com.apple.SpringBoard; sleep 10; fi
xcrun simctl spawn "$UDID" notifyutil -s com.apple.BiometricKit.enrollmentChanged 1
xcrun simctl spawn "$UDID" notifyutil -p com.apple.BiometricKit.enrollmentChanged

ios/cert.sh
xcrun simctl keychain "$UDID" add-root-cert test-results/cert/ca.pem
npm run build
set -m
E2E_PORT=4174 npm run preview:test -- --local-protocol https --https-key-path test-results/cert/site.key --https-cert-path test-results/cert/site.pem >"$SHOTS/server.log" 2>&1 & PIDS+=($!)
E2E_PORT=4174 node ios/server.mjs >"$SHOTS/proxy.log" 2>&1 & PIDS+=($!)
node ios/partner.mjs >"$SHOTS/partner.log" 2>&1 & PIDS+=($!)
ok=""
for _ in $(seq 60); do curl -sf --cacert test-results/cert/ca.pem https://localhost:4173/api/health >/dev/null && ok=1 && break; sleep 2; done
[ -n "$ok" ] || { echo "Server không lên:"; tail -30 "$SHOTS"/*.log; exit 1; }
# Làm nóng server: lần đầu trả một file có thể mất cả chục giây.
for path in / /manifest.webmanifest /icons/icon-192.png /icons/apple-touch-icon.png; do curl -sf --cacert test-results/cert/ca.pem "https://localhost:4173$path" >/dev/null || true; done
xcrun simctl openurl "$UDID" https://localhost:4173/ || true
# Face ID luôn “khớp mặt” khi máy hỏi.
(while sleep 4; do xcrun simctl spawn "$UDID" notifyutil -p com.apple.BiometricKit_Sim.pearl.match; done) >/dev/null 2>&1 & PIDS+=($!)

TEST=(-project ios/Seelennah.xcodeproj -scheme UITests -destination "id=$UDID" -derivedDataPath "$PWD/test-results/derived")
ONLY=(); for name in "$@"; do ONLY+=("-only-testing:UITests/Journey/$name"); done
xcodebuild build-for-testing -quiet "${TEST[@]}"
# Quay cả lượt, để xem được chuyển động mà ảnh tĩnh không cho thấy. recordVideo chỉ đóng file đúng khi nhận SIGINT.
xcrun simctl io "$UDID" recordVideo --codec=h264 --force "$SHOTS/hanh-trinh.mp4" >/dev/null 2>&1 & VIDEO=$!
TEST_RUNNER_SHOTS="$SHOTS" xcodebuild test-without-building "${TEST[@]}" ${ONLY[@]+"${ONLY[@]}"} 2>&1 | tee "$SHOTS/xcode.log" | grep -E "Test Case|error:|\*\* "
