/** Thanh "Bước n/3" cho ba màn sau khi tạo tài khoản. Chỉ để nhìn; chữ nằm ở aria-label cho máy đọc màn hình. */
export function Steps({ at }: { at: 1 | 2 | 3 }) {
  return (
    <ol className="progress" aria-label={`Bước ${at}/3`}>
      {[1, 2, 3].map((i) => <li key={i} className={i <= at ? "on" : undefined} />)}
    </ol>
  );
}
