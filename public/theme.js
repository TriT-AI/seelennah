// Chạy trước lần vẽ đầu tiên. Chỉ nhận mã theme đã biết. Danh sách phải khớp THEMES trong src/client/theme.ts (test giữ).
try {
  const saved = localStorage.getItem("theme");
  if (["dau", "matcha", "oaihuong", "latte"].includes(saved)) document.documentElement.dataset.theme = saved;
} catch {
  // Trình duyệt chặn bộ nhớ: dùng màu mặc định.
}
