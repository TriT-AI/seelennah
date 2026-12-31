#!/usr/bin/env bash
# Audit cả thư viện dev, rồi giữ đúng một issue: có lỗ hổng thì mở hoặc cập nhật, sạch thì đóng.
# Không cài gói nào: job này có quyền ghi issue, nên không được chạy code của thư viện.
set -euo pipefail

title='npm audit: có lỗ hổng mức cao'
repo="repos/$GITHUB_REPOSITORY"
report=$(npm audit --package-lock-only --json || true)

# npm audit thoát 1 cả khi có lỗ hổng lẫn khi mất mạng. Thiếu số đếm nghĩa là chưa kiểm được: phải đỏ, không được coi là sạch.
count=$(jq -er '.metadata.vulnerabilities | .high + .critical' <<<"$report") || {
  echo 'npm audit không trả về kết quả' >&2
  exit 1
}

# Repo công khai: ai cũng tạo được issue trùng tên để bịt cảnh báo, nên chỉ nhận issue do chính bot mở.
issue=$(gh api --paginate "$repo/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100" |
  jq -rs --arg t "$title" '[.[][] | select(.title == $t and .pull_request == null)][0].number // empty')

if [ "$count" -eq 0 ]; then
  echo 'Sạch'
  [ -z "$issue" ] || gh api -X PATCH "$repo/issues/$issue" -f state=closed -f state_reason=completed --silent
  exit 0
fi

body=$(jq -r '
  "`npm audit` thấy lỗ hổng mức cao trở lên, tính cả thư viện dev.\n",
  (.vulnerabilities[] | select(.severity == "high" or .severity == "critical")
    | "- `\(.name)` (\(.severity)), bản \(.range | "`\(.)`")"
      + ([.via[] | objects | .url] | unique | map("\n  - " + .) | join(""))),
  "\nCách xử lý: `docs/learning/44-code-khong-doi-ma-van-do.md`. Vá xong, issue tự đóng ở lần chạy sau."
' <<<"$report")

if [ -n "$issue" ]; then
  gh api -X PATCH "$repo/issues/$issue" -f body="$body" --silent
else
  gh api "$repo/issues" -f title="$title" -f body="$body" --silent
fi
echo "Có $count lỗ hổng, đã ghi vào issue"
