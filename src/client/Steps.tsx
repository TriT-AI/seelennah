// Task 3 sẽ vẽ thanh "Bước n/3" ở đây; tạm trả null để các màn khác gọi được từ giờ.
export function Steps({ at }: { at: 1 | 2 | 3 }) {
  void at;
  return null;
}
