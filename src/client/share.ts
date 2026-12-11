/** Mở bảng chia sẻ của điện thoại; máy không có thì sao chép. Trả về true nếu đã sao chép. */
export async function shareAppLink(): Promise<boolean> {
  // Chỉ gửi địa chỉ app. Mã mời có bí mật, không được nằm trong link.
  const url = location.origin;
  if (!navigator.share) {
    await navigator.clipboard.writeText(url);
    return true;
  }
  await navigator.share({ title: "Seelennah", url }).catch((e) => {
    if (e?.name !== "AbortError") throw e; // người dùng tự đóng bảng chia sẻ
  });
  return false;
}
