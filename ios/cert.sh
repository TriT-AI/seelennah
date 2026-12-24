#!/bin/bash
# Chứng chỉ HTTPS tạm cho https://localhost, tạo mới mỗi lượt. Cần HTTPS vì Safari bỏ cookie `Secure` (cookie phiên của app) trên http.
# Chỉ iPhone ảo tin nó (simctl keychain), máy Mac thì không. Khóa nằm ngoài test-results/iphone nên không bị tải lên cùng ảnh.
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)/test-results/cert"
mkdir -p "$DIR"; cd "$DIR"; umask 077
new() { openssl req -new -newkey rsa:2048 -nodes -keyout "$1.key" -out "$1.csr" -subj "/CN=$2" 2>/dev/null; }
printf 'basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign\n' >ca.ext
printf 'basicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:localhost\n' >site.ext
new ca "Seelennah test"
openssl x509 -req -in ca.csr -signkey ca.key -days 2 -sha256 -extfile ca.ext -out ca.pem 2>/dev/null
new site localhost
openssl x509 -req -in site.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 2 -sha256 -extfile site.ext -out site.pem 2>/dev/null
rm -f ca.key
