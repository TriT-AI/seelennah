"""Cắt một hình Momo thành các lớp cử động được, rồi gộp cùng tiếng kêu (scripts/make-meow.py) thành một file. Dạng gói: xem src/study/audio.ts

Một file cho mọi dáng: tải riêng từng dáng thì server biết lúc nào mèo ngủ, tức là lúc nào bạn thôi học.
Chỉ chạy tay khi đổi hình: uv run --no-project --python 3.12 --with pillow==11.3.0 --with numpy==2.3.5 scripts/make-momo.py
Thêm một đường dẫn .png ở cuối thì vẽ luôn các dáng ghép thử ra đó.
"""
import io
import json
import struct
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SOURCE, OUT = "scripts/art/momo.webp", "src/client/momo.bin"
WIDTH = 400  # bề ngang khung ngồi trong gói; to nhất trên màn là khoảng 130 điểm, gấp ba cho màn nét
INK, LID = (92, 54, 36), (74, 38, 24)
rng = np.random.default_rng(4)
src = Image.open(SOURCE).convert("RGBA")
W, H = src.size
SIT, BED = (W, H + 25), (760, 800)  # khung ngồi chừa 25 điểm trên đầu; khung giường
raw = np.array(src).astype(float)
rgb = raw[..., :3]
yy, xx = np.mgrid[0:H, 0:W].astype(float)


# ----- Dụng cụ -----

def gray(a, *filters):
    im = Image.fromarray(np.clip(a * 255, 0, 255).astype("uint8"))
    for f in filters:
        im = im.filter(f)
    return np.array(im).astype(float) / 255


def soft(a, r): return gray(a, ImageFilter.GaussianBlur(r))
def grow(a, n): return gray(a, ImageFilter.MaxFilter(n))
def to_image(o): return Image.fromarray(np.clip(o, 0, 255).astype("uint8"))


def spline(points, closed=True, n=10):
    p, out = np.array(points, float), []
    size = len(p)
    for i in range(size if closed else size - 1):
        a, b, c, d = (p[(i + k) % size] if closed else p[min(max(i + k, 0), size - 1)] for k in (-1, 0, 1, 2))
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3)))
    return out if closed else [*out, tuple(p[-1])]


def oval(cx, cy, rx, ry, turn=0):
    t = np.linspace(0, 2 * np.pi, 60, endpoint=False)
    c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn))
    return [(cx + rx * np.cos(k) * c - ry * np.sin(k) * s, cy + rx * np.cos(k) * s + ry * np.sin(k) * c) for k in t]


def shape(points, blur=0.7, size=(W, H)):
    im = Image.new("L", (size[0] * 3, size[1] * 3))
    ImageDraw.Draw(im).polygon([(x * 3, y * 3) for x, y in points], fill=255)
    return np.array(im.resize(size, Image.LANCZOS).filter(ImageFilter.GaussianBlur(blur))).astype(float) / 255


def blur3(a, r):
    return np.stack([np.array(Image.fromarray(np.clip(a[..., k], 0, 255).astype("uint8")).filter(ImageFilter.GaussianBlur(r))).astype(float) for k in range(3)], -1)


cheek = rgb[383:430, 335:378]
GRAIN = float((cheek - blur3(cheek, 4)).std())


def grain(h, w):
    """Hạt giấy, cùng độ mạnh với hình gốc."""
    g = soft(0.5 + np.random.default_rng(7).normal(0, 0.16, (h, w)), 0.8) - 0.5
    return (g / g.std() * GRAIN)[..., None] * np.ones(3)


def fill(o, hole, known, steps=2500):
    """Vá `hole` bằng màu loang, chỉ lấy màu từ `known`."""
    ys, xs = np.where(hole)
    y0, y1, x0, x1 = max(ys.min() - 6, 1), ys.max() + 7, max(xs.min() - 6, 1), xs.max() + 7
    c, h, k = o[y0:y1, x0:x1, :3].copy(), hole[y0:y1, x0:x1], known[y0:y1, x0:x1] & ~hole[y0:y1, x0:x1]
    weight = blur3(k[..., None] * 255.0 * np.ones(3), 4) / 255
    smooth = blur3(c * k[..., None], 4) / np.maximum(weight, 0.02)
    c[k], c[~k] = smooth[k], smooth[k].mean(0)
    for _ in range(steps):
        p = np.pad(c, ((1, 1), (1, 1), (0, 0)), "edge")
        c[~k] = ((p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4)[~k]
    c += grain(*h.shape) * 1.15
    edge = np.maximum(gray(h * 1.0, ImageFilter.MaxFilter(5), ImageFilter.GaussianBlur(3)) * (k | h), h)[..., None]
    out = o.copy()
    out[y0:y1, x0:x1, :3] = c * edge + o[y0:y1, x0:x1, :3] * (1 - edge)
    return out


def ink(o, points, width, color=INK, taper=False):
    h, w = o.shape[:2]
    im = Image.new("RGBA", (w * 3, h * 3), (*color, 0))
    d, n = ImageDraw.Draw(im), len(points)
    for i, (x, y) in enumerate(points):
        r = width * 1.5 * (0.45 + 0.55 * np.sin(np.pi * i / (n - 1)) if taper else 1)
        d.ellipse([x * 3 - r, y * 3 - r, x * 3 + r, y * 3 + r], fill=(*color, 255))
        if i:
            d.line([(points[i - 1][0] * 3, points[i - 1][1] * 3), (x * 3, y * 3)], fill=(*color, 255), width=max(1, int(r * 2)))
    base = to_image(o)
    base.alpha_composite(im.resize((w, h), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.5)))
    return np.array(base).astype(float)


def paint(o, color, m):
    h, w = o.shape[:2]
    c = np.asarray(color, float) * np.ones((h, w, 3)) + grain(h, w) * 1.2
    under, over = o[..., 3:] / 255, m[..., None]
    a = over + under * (1 - over)
    out = o.copy()
    out[..., :3] = np.where(a > 0, (c * over + o[..., :3] * under * (1 - over)) / np.maximum(a, 1e-6), 0)
    out[..., 3] = a[..., 0] * 255
    return out


def draw(o, points, color, width=3.2, shade=None):
    h, w = o.shape[:2]
    c = np.asarray(color, float) * np.ones((h, w, 3)) * (1 if shade is None else shade[..., None])
    return ink(paint(o, c, shape(points, 0.6, (w, h))), [*points, points[0]], width)


def dash(o, points, width, color, on=5, off=5):
    for i in range(0, len(points) - 1, on + off):
        o = ink(o, points[i:i + on], width, color)
    return o


def cut(o, m):
    out = o.copy()
    out[..., 3] = out[..., 3] * m
    return out


def crop(o):
    im = to_image(o)
    return im.crop(im.getchannel("A").point(lambda v: 255 if v > 4 else 0).getbbox())


def place(size, im, cx, cy, turn=0, scale=1.0):
    im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS).rotate(-turn, Image.BICUBIC, expand=True)
    out = Image.new("RGBA", size)
    out.paste(im, (int(cx - im.width / 2), int(cy - im.height / 2)))
    return out


# ----- Bỏ viền trắng kiểu nhãn dán: loang từ ngoài vào qua chỗ trong hoặc trắng, dừng ở nét nâu -----

pale = (rgb.min(2) > 225) & (np.ptp(rgb, 2) < 22) | (yy > 690) & (rgb.min(2) > 170) & (np.ptp(rgb, 2) < 26)
free, seen = (raw[..., 3] < 200) | pale, np.zeros((H, W), bool)
queue = deque([(y, x) for y in range(H) for x in range(W) if y in (0, H - 1) or x in (0, W - 1)])
for spot in queue:
    seen[spot] = True
while queue:
    y, x = queue.popleft()
    for v, u in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
        if 0 <= v < H and 0 <= u < W and not seen[v, u] and free[v, u]:
            seen[v, u] = True
            queue.append((v, u))
alpha = gray(~seen * 1.0, ImageFilter.MinFilter(3), ImageFilter.GaussianBlur(0.8))
flat = np.dstack([rgb, alpha * 255])

# ----- Hai tay và quả dâu. Tọa độ đo trên hình phóng ba lần, gốc ở (180, 360) -----

zoom = lambda points: [(180 + x / 3, 360 + y / 3) for x, y in points]
ARM_L = shape(spline(zoom([(590, 261), (640, 272), (684, 318), (703, 395), (695, 470), (655, 540), (600, 630), (545, 690), (490, 724), (420, 734), (350, 716), (336, 672), (352, 612), (388, 560), (402, 512), (388, 478), (425, 410), (470, 335), (520, 285)])))
ARM_R = shape(spline(zoom([(824, 415), (838, 340), (880, 285), (940, 268), (995, 290), (1034, 350), (1043, 430), (1040, 520), (1060, 600), (1040, 665), (985, 709), (930, 690), (890, 625), (868, 540), (838, 480)])))
berry_line = spline(zoom([(700, 142), (650, 170), (620, 220), (618, 275), (640, 350), (672, 415), (712, 458), (757, 469), (808, 450), (858, 400), (905, 335), (938, 275), (944, 225), (925, 190), (880, 160), (800, 140)]))
BERRY = shape(berry_line, 0.6)
LEAF = shape(spline(zoom([(690, 105), (735, 82), (790, 92), (815, 98), (830, 70), (865, 60), (886, 72), (870, 100), (860, 120), (900, 120), (922, 110), (925, 135), (915, 150), (950, 180), (962, 215), (935, 222), (890, 205), (880, 225), (850, 232), (825, 210), (805, 180), (780, 195), (740, 198), (745, 170), (765, 145), (715, 135)]), n=6), 0.8)
arm_l, arm_r = crop(cut(flat, ARM_L)), crop(cut(flat, ARM_R))
# quả dâu nguyên: vẽ cả quả, rồi đặt phần thấy được của hình gốc lên trên
red = np.array([214, 66, 56]) * (1 - 0.16 * np.clip(np.hypot(xx - 428, yy - 455) / 62, 0, 1.2))[..., None]
berry = ink(paint(np.zeros((H, W, 4)), red, BERRY), [*berry_line, berry_line[0]], 3.2, (110, 40, 30))
for x, y, turn in ((640, 300, 15), (655, 330, 15), (880, 330, -15), (860, 365, -15), (900, 290, -15), (700, 400, 10)):
    berry = paint(berry, (248, 196, 140), shape(oval(180 + x / 3, 360 + y / 3, 2.7, 4.6, turn), 0.5))
shown = np.maximum(gray(BERRY * (1 - ARM_L) * (1 - ARM_R), ImageFilter.MinFilter(7)), LEAF)[..., None]
berry[..., :3] = np.where(berry[..., 3:] > 0, flat[..., :3] * shown + berry[..., :3] * (1 - shown), flat[..., :3])
berry[..., 3] = np.maximum(berry[..., 3], 255 * LEAF)
# hai tay giữ thêm một viền mỏng của hình gốc, để chỗ áo vá bên dưới không lộ ra quanh tay
rim = np.maximum(grow(ARM_L, 9), grow(ARM_R, 9))
hands = np.array(Image.alpha_composite(to_image(berry), to_image(cut(flat, np.maximum(rim, BERRY * shown[..., 0]))))).astype(float)


def blush(o, cx, cy, rx, ry, k):
    m = (k * np.exp(-(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2) * 1.4))[..., None]
    return np.dstack([o[..., :3] * (1 - m) + np.array([243, 142, 134]) * m, o[..., 3]])


# dâu cũng ngủ: mặt nhỏ, má hồng
face = shape(oval(425, 470, 30, 22), 4)[..., None]
sleepy = berry.copy()
sleepy[..., :3] = sleepy[..., :3] * (1 - face) + np.array([216, 72, 62]) * face
for points, width in (([(405, 464), (411, 469), (418, 465)], 2.6), ([(433, 465), (440, 469), (446, 464)], 2.6), ([(422, 473), (425.5, 476), (429, 473)], 2.2)):
    sleepy = ink(sleepy, spline(points, False), width, (48, 24, 20))
sleepy = blush(blush(sleepy, 403, 474, 7, 5, 0.75), 449, 474, 7, 5, 0.75)

# ----- Đầu: cằm liền, rồi các miếng dán mắt và miệng -----

chin = spline([(237, 476), (250, 470), (263, 465), (287, 462), (313, 463), (330, 470), (346, 469), (356, 476), (380, 474), (395, 480), (425, 475), (440, 479), (462, 469), (476, 470), (490, 460), (505, 451), (515, 445)], False)
HEAD = shape([(0, 0), (0, 455), (100, 455), (150, 468), (172, 473), (190, 461), (205, 472), (217, 471), (226, 466), *chin, (530, 440), (560, 430), (600, 404), (667, 400), (667, 0)], 0.6)
held = shape(spline(zoom([(420, 320), (470, 300), (560, 240), (600, 130), (680, 60), (830, 40), (960, 60), (990, 180), (985, 300), (900, 330), (700, 360), (480, 350)])), 0) > 0.3
cream = (rgb[..., 0] > 205) & (rgb[..., 1] > 170) & (rgb[..., 2] > 130) & (alpha > 0.9) & (yy > 352) & (yy < 455) & (xx > 325) & (xx < 520)
head = fill(flat, (grow(held * 1.0, 7) > 0.5) & (HEAD > 0.02), cream, 3000)
head[..., 3] = 255 * np.maximum(HEAD * alpha, HEAD * held)
head = ink(head, chin, 3.2)

EYE_L = np.maximum(shape(oval(289, 341, 65, 59), 0), shape([(216, 322), (250, 318), (250, 360), (214, 356)], 0)) > 0.4
EYE_R = np.maximum(shape(oval(495, 297, 54, 57), 0), shape([(505, 250), (546, 250), (552, 282), (535, 300)], 0)) > 0.4
dark, tan, solid = grow((rgb.max(2) < 150) * 1.0, 9) > 0.5, rgb[..., 0] - rgb[..., 2] > 70, alpha > 0.9
# mảng nâu và mảng kem gặp nhau ngay sau mắt trái: vá riêng từng mảng, rồi nối bằng mép lông
seam = spline([(150, 408), (215, 398), (250, 383), (290, 372), (322, 352), (341, 328), (363, 296)], False, 14)
above = shape([*seam, (363, 150), (150, 150)], 0) > 0.5
fur = [p for a, b in zip(seam, seam[1:]) for p in (a, ((a[0] + b[0]) / 2 + rng.uniform(0, 2), (a[1] + b[1]) / 2 + rng.uniform(1, 7)))]
near = grow(EYE_L * 1.0, 9) > 0.5
brown = fill(head, EYE_L & (grow(above * 1.0, 17) > 0.5), above & solid & ~near & (xx < 350) & (rgb[..., 0] > 85))
strokes = Image.new("L", (W * 2, H * 2), 128)
pen = ImageDraw.Draw(strokes)
for _ in range(900):
    x, y, length, turn = rng.uniform(225, 350), rng.uniform(280, 380), rng.uniform(5, 12), np.radians(rng.normal(118, 12))
    pen.line([(x * 2, y * 2), ((x + length * np.cos(turn)) * 2, (y + length * np.sin(turn)) * 2)], fill=int(128 + rng.choice([-1, 1]) * rng.uniform(15, 45)), width=2)
strokes = np.array(strokes.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.7))).astype(float) - 128
brown[..., :3] += (strokes * soft(EYE_L * 1.0, 4) * 0.55)[..., None]
white = fill(head, EYE_L & ~above, ~dark & ~above & ~tan & solid & ~EYE_L)
join = shape([*fur, seam[-1], (363, 150), (150, 150)], 0.9)[..., None]
bare = head.copy()
bare[EYE_L, :3] = (brown[..., :3] * join + white[..., :3] * (1 - join))[EYE_L]
bare = fill(bare, EYE_R, ~dark & ~tan & solid & ~EYE_R & (yy < 345), 3000)


def patch(o):
    """Chỉ giữ chỗ khác với đầu gốc, để đặt lên trên là đổi nét mặt."""
    m = gray((np.abs(o[..., :3] - head[..., :3]).max(2) > 5) * 1.0, ImageFilter.MaxFilter(5), ImageFilter.GaussianBlur(1.5))
    return cut(o, m)


def lids(lines, lashes=()):
    o = bare
    for points, width in lines:
        o = ink(o, spline(points, False, 14), width, LID, True)
    for points in lashes:
        o = ink(o, spline(points, False), 3, LID)
    return patch(blush(blush(o, 272, 412, 38, 26, 0.38), 532, 356, 36, 24, 0.38))


closed = lids([([(243, 352), (256, 366), (276, 373), (298, 371), (318, 361), (332, 345)], 6.5), ([(462, 313), (474, 323), (490, 326), (506, 322), (519, 312), (528, 298)], 6)],
              [[(247, 358), (240, 364), (231, 366)], [(258, 367), (253, 374), (246, 378)], [(525, 304), (533, 307), (541, 306)], [(517, 314), (524, 320), (531, 321)]])
happy = lids([([(246, 367), (256, 345), (276, 332), (298, 329), (318, 338), (333, 355)], 7), ([(458, 321), (467, 301), (483, 289), (501, 287), (517, 296), (527, 311)], 6.5)])
mouth = fill(head, shape(oval(411, 357, 44, 18), 0) > 0.5, cream | (~dark & ~tan & solid & (xx > 360) & (xx < 455) & (yy > 335)), 900)
mouth = ink(mouth, spline([(385, 351), (395, 358), (407, 355), (412, 348), (421, 353), (432, 350), (438, 342)], False), 5, LID)
jaw = spline([(393, 357), (411, 353), (430, 351), (430, 372), (417, 387), (401, 380)])
mouth = ink(paint(mouth, (128, 44, 46), shape(jaw)), [*jaw, jaw[0]], 3.5, LID)
mouth = patch(paint(mouth, (236, 128, 132), shape(oval(415, 377, 9, 6, -15)) * shape(jaw)))

# cau có: mi trên sụp xéo về phía mũi, phần mắt bên dưới giữ nguyên
frown = head.copy()
LID_L = spline([(222, 325), (262, 326), (308, 334), (352, 349)], False)
LID_R = spline([(438, 323), (468, 299), (508, 272), (551, 253)], False)
over = np.maximum(shape([*LID_L, (365, 262), (205, 262)], 0) * EYE_L, shape([*LID_R, (560, 225), (430, 225)], 0) * EYE_R)[..., None]
frown[..., :3] = frown[..., :3] * (1 - over) + bare[..., :3] * over
for points in (LID_L, LID_R):
    frown = ink(frown, points, 8, LID, True)
frown = patch(frown)
shut = fill(head, shape(oval(411, 357, 44, 18), 0) > 0.5, cream | (~dark & ~tan & solid & (xx > 360) & (xx < 455) & (yy > 335)), 900)
pout = patch(ink(shut, spline([(393, 366), (401, 357), (412, 354), (423, 355), (433, 361)], False), 5.5, LID, True))
tongue = spline([(401, 357), (412, 351), (425, 352), (427, 367), (418, 380), (406, 374)])
blep = patch(ink(ink(paint(head, (240, 132, 138), shape(tongue)), [*tongue, tongue[0]], 3, LID), [(414, 357), (416, 368)], 2, (196, 84, 96)))

# ----- Thân: đuôi rời, và phần áo bị tay che -----

TAIL = shape([(0, 480), (215, 480), (208, 560), (196, 590), (150, 604), (128, 604), (126, 640), (131, 668), (116, 690), (114, 716), (118, 745), (118, 762), (0, 790)])
tail = cut(flat, TAIL)
body = cut(flat, (1 - TAIL) * shape([(212, 470), (230, 462), (330, 455), (345, 440), (500, 440), (560, 470), (575, 520), (565, 600), (640, 630), (640, 845), (100, 845), (100, 620), (205, 596)], 0.6)
           * (1 - shape([(126, 590), (206, 590), (206, 611), (150, 618), (126, 640)], 0.5)))
CHEST = shape(spline([(300, 480), (330, 455), (420, 440), (500, 445), (535, 480), (545, 540), (530, 590), (505, 606), (330, 612), (290, 598), (292, 540)]))
chest = paint(np.zeros((H, W, 4)), (244, 226, 200), CHEST)
bib = [(388, 535), (478, 535), (500, 606), (352, 612)]
chest = paint(chest, np.array([206, 106, 110]) * (1.03 - 0.0009 * (yy - 560))[..., None], shape(bib))
for points, width in (([bib[0], (352, 610)], 2.8), ([bib[1], (498, 604)], 2.8), ([(404, 540), (401, 580)], 2.6), (spline([(352, 582), (420, 579), (496, 576)], False), 2.6)):
    chest = ink(chest, points, width)
frill = [p for cx in (486, 456, 426, 396, 366) for p in oval(cx, 524, 15.5, 14)[:30]]
chest = ink(paint(chest, (246, 230, 204), shape([(330, 440), (520, 440), (505, 520), *frill, (348, 520)])), frill, 2.6)
hidden = np.maximum.reduce([grow(ARM_L, 7), grow(ARM_R, 7), BERRY, shape([(350, 440), (505, 440), (500, 545), (350, 545)])])[..., None] * CHEST[..., None]
buttons = np.maximum(shape(oval(367, 596, 18, 18)), shape(oval(472, 588, 17, 17)))[..., None]
torso = np.where(body[..., 3:] > 10, body[..., :3] * (1 - hidden) + chest[..., :3] * hidden, chest[..., :3])
body = np.dstack([torso * (1 - buttons) + flat[..., :3] * buttons, body[..., 3] * (1 - hidden[..., 0]) + chest[..., 3] * hidden[..., 0]])

# ----- Giường -----

bw, bh = BED
by = np.mgrid[0:bh, 0:bw][0]


def small(o, cx, cy, s):
    o = draw(o, spline([(cx - 9 * s, cy - 6 * s), (cx, cy - 9 * s), (cx + 9 * s, cy - 6 * s), (cx + 7 * s, cy + 4 * s), (cx, cy + 12 * s), (cx - 7 * s, cy + 4 * s)], n=5), (206, 60, 56), 1.6 * s)
    o = draw(o, spline([(cx - 9 * s, cy - 9 * s), (cx - 3 * s, cy - 9 * s), (cx, cy - 15 * s), (cx + 3 * s, cy - 9 * s), (cx + 9 * s, cy - 9 * s), (cx + 3 * s, cy - 4 * s), (cx - 3 * s, cy - 4 * s)], n=4), (136, 158, 74), 1.3 * s)
    for a, b in ((-3, -1), (3, 1), (0, 5)):
        o = paint(o, (250, 214, 160), shape(oval(cx + a * s, cy + b * s, s, 1.7 * s), 0.4, BED))
    return o


edge = spline([(70, 150), (200, 95), (380, 85), (560, 95), (690, 150), (722, 300), (715, 470), (640, 540), (380, 555), (120, 540), (45, 470), (38, 300)])
pillow = draw(np.zeros((bh, bw, 4)), edge, (252, 238, 226), 3.4, 1.02 - 0.12 * np.clip((by - 300) / 260, 0, 1))
pillow = dash(pillow, [(380 + (x - 380) * 0.93, 320 + (y - 320) * 0.92) for x, y in edge], 3, (236, 170, 170), 5, 6)
blanket = draw(np.zeros((bh, bw, 4)), spline([(64, 545), (190, 506), (380, 494), (570, 506), (696, 545), (730, 640), (738, 742), (700, 770), (560, 764), (380, 778), (200, 764), (60, 770), (22, 742), (30, 640)]),
               (226, 132, 138), 3.4, 1.06 - 0.2 * np.clip((by - 560) / 230, 0, 1))
for x, y, s in ((112, 690, 1.7), (228, 728, 1.5), (335, 682, 1.7), (446, 732, 1.5), (552, 684, 1.7), (660, 722, 1.5)):
    blanket = small(blanket, x, y, s)
for points in ([(70, 628), (58, 680), (66, 735)], [(692, 628), (704, 680), (694, 735)], [(286, 610), (276, 650), (284, 690)], [(500, 610), (508, 650), (500, 700)]):
    blanket = ink(blanket, spline(points, False), 2.6, (168, 84, 88), True)
blanket = draw(blanket, spline([(52, 556), (190, 512), (380, 498), (570, 512), (708, 556), (720, 600), (704, 628), (640, 612), (570, 600), (480, 592), (380, 588), (280, 592), (190, 600), (120, 612), (56, 628), (40, 600)]),
               (252, 236, 220), 3.4, 1.02 - 0.1 * np.clip((by - 520) / 100, 0, 1))
blanket = dash(blanket, spline([(60, 612), (190, 584), (380, 573), (570, 584), (700, 612)], False, 20), 3, (226, 132, 138))

# ----- Đóng gói -----


def sit(o):
    out = Image.new("RGBA", SIT)
    out.paste(to_image(o), (0, 25))
    return out


folded = place(SIT, arm_r, 455, 621, -78)
folded.alpha_composite(place(SIT, arm_l, 372, 615, 68))
LAYERS = {
    "tail": sit(tail), "body": sit(body), "folded": folded, "head": sit(head), "closed": sit(closed), "happy": sit(happy), "mouth": sit(mouth), "frown": sit(frown), "pout": sit(pout), "blep": sit(blep), "hands": sit(hands),
    "berry": crop(sleepy), "pillow": to_image(pillow), "blanket": to_image(blanket), "paw-left": place(BED, arm_l, 236, 560, 163, 0.95), "paw-right": place(BED, arm_r, 452, 556, 190),
}
index, data = {}, b""
for name, image in LAYERS.items():
    scale, buffer = WIDTH / W, io.BytesIO()
    image.resize((round(image.width * scale), round(image.height * scale)), Image.LANCZOS).save(buffer, "WEBP", quality=82, method=6)
    index[name] = [len(data), len(buffer.getvalue())]
    data += buffer.getvalue()
    print(f"{name:10} {len(buffer.getvalue()) / 1024:5.1f} KB  {image.size}")
for file in sorted(Path("scripts/art/meow").glob("*.mp3")):
    index[f"sound/{file.stem}"] = [len(data), file.stat().st_size]
    data += file.read_bytes()
top = json.dumps(index, separators=(",", ":")).encode()
with open(OUT, "wb") as file:
    file.write(b"SNA1" + struct.pack("<I", len(top)) + top + data)
print(f"{OUT}: {(len(top) + len(data) + 8) / 1024:.0f} KB")

if len(sys.argv) > 1:
    sheet = Image.new("RGB", (W * 7, SIT[1]), "#7fa7c9")
    for i, names in enumerate((["tail", "body", "head", "hands"], ["tail", "body", "head", "happy", "mouth", "hands"], ["tail", "body", "folded", "head", "closed"], ["tail", "body", "head", "closed", "hands"], ["tail", "body", "head", "frown", "pout", "hands"], ["tail", "body", "head", "closed", "pout", "hands"], ["tail", "body", "head", "blep", "hands"])):
        for name in names:
            sheet.paste(LAYERS[name], (i * W, 0), LAYERS[name])
    sheet.save(sys.argv[1])
