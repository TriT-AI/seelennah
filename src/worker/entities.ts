// HTMLRewriter trả thuộc tính và chữ còn nguyên `&amp;`. Nhiều trang tiếng Việt cũ viết `&agrave;`, nên cần cả bảng Latin-1.
const LATIN = ("Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times "
  + "Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml "
  + "eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml").split(" ");
const NAMED = new Map<string, string>([
  ...LATIN.map((name, i): [string, string] => [name, String.fromCharCode(0xc0 + i)]),
  ["amp", "&"], ["lt", "<"], ["gt", ">"], ["quot", '"'], ["apos", "'"], ["nbsp", " "], ["hellip", "…"], ["ndash", "–"], ["mdash", "—"],
  ["lsquo", "‘"], ["rsquo", "’"], ["ldquo", "“"], ["rdquo", "”"], ["bull", "•"], ["middot", "·"], ["laquo", "«"], ["raquo", "»"], ["copy", "©"], ["reg", "®"], ["trade", "™"],
]);

/** Giải đúng MỘT lượt: `&amp;lt;` thành `&lt;`, không thành `<`. Kết quả chỉ được hiện như chữ thuần. */
export const decodeEntities = (text: string): string =>
  text.replace(/&(?:#(\d{1,7})|#[xX]([\da-fA-F]{1,6})|([A-Za-z]{2,8}));/g, (all, dec?: string, hex?: string, name?: string) => {
    if (name) return NAMED.get(name) ?? all;
    const code = dec ? Number(dec) : parseInt(hex!, 16);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
  });
