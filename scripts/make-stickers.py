"""Đọc danh sách emoji (JSON) từ stdin, tải Noto Emoji Animation, thu nhỏ rồi gộp thành một file. Dạng gói: xem src/study/audio.ts

Một file cho cả bộ, để server không biết ai đang gõ hay nhận hình nào. Mỗi emoji có hai bản: hình động, và một khung đứng yên ("<emoji> still").
"""
import io
import json
import struct
import sys
import urllib.request
from concurrent.futures import ProcessPoolExecutor

from PIL import Image

URL = "https://fonts.gstatic.com/s/e/notoemoji/latest/{}/512.webp"
SIZE = 160
STEP = 3  # lấy một khung trong ba
QUALITY = 50
STILL = {"😘": 0.7, "🤣": 0.0}  # khung đứng yên lấy ở giữa, trừ hai hình mà ở giữa không nhận ra


def make(emoji: str) -> tuple[str, bytes, bytes]:
    code = "_".join(f"{ord(char):x}" for char in emoji)
    with urllib.request.urlopen(URL.format(code), timeout=60) as reply:
        image = Image.open(io.BytesIO(reply.read()), formats=["WEBP"])
    frames, times = [], []
    for index in range(image.n_frames):
        image.seek(index)
        image.load()
        if index % STEP == 0:
            frames.append(image.convert("RGBA").resize((SIZE, SIZE), Image.LANCZOS))
            times.append(0)
        times[-1] += image.info["duration"]
    # 🎂 gốc có khung trống ở đầu và cuối vòng: bỏ, để không lúc nào hiện ra một nút không có gì.
    kept = [(frame, time) for frame, time in zip(frames, times) if sum(frame.getchannel("A").histogram()[128:]) > SIZE * SIZE // 50]
    frames, times = [frame for frame, _ in kept], [time for _, time in kept]
    moving, still = io.BytesIO(), io.BytesIO()
    frames[0].save(moving, "WEBP", save_all=True, append_images=frames[1:], duration=times, loop=0, quality=QUALITY, method=6)
    frames[int(len(frames) * STILL.get(emoji, 0.5))].save(still, "WEBP", quality=75, method=6)
    return emoji, moving.getvalue(), still.getvalue()


if __name__ == "__main__":
    index, body = {}, b""
    with ProcessPoolExecutor(6) as pool:
        for emoji, moving, still in pool.map(make, json.load(sys.stdin)):
            for name, data in ((emoji, moving), (f"{emoji} still", still)):
                index[name] = [len(body), len(data)]
                body += data
            print(emoji, len(moving) // 1024, "KB,", "đứng yên", len(still) // 1024, "KB")
    head = json.dumps(index, ensure_ascii=False, separators=(",", ":")).encode()
    with open(sys.argv[1], "wb") as out:
        out.write(b"SNA1" + struct.pack("<I", len(head)) + head + body)
    print("Cả gói:", (len(body) + len(head)) // 1024, "KB")
