// Worker đọc PDF. Tên file có trong `public/_headers` (`/assets/pdfSandbox-*`): đổi tên thì đổi cả hai.
// Thứ tự hai dòng này là ranh giới an toàn: tước quyền trước, nạp pdf.js sau.
import "./lockdown";
import "pdfjs-dist/legacy/build/pdf.worker.mjs";
