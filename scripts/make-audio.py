"""Đọc danh sách câu (JSON) từ stdin, tạo giọng qua Vercel AI Gateway, gói thành một file. Định dạng: xem src/study/audio.ts

Câu đã có trong file thì giữ nguyên đoạn cũ. Muốn thu lại câu nào thì thêm nó vào cuối dòng lệnh.
Model mỗi lần đọc một khác, và với từ đơn thỉnh thoảng nuốt âm đầu hay tự thêm chữ. Nên mỗi đoạn thu xong
được một model khác nghe và chép lại; chép không khớp thì thu lại, quá số lần thì giữ bản giống nhất.
Chỉ gửi đi chữ trong bộ thẻ (vốn công khai). Khóa API lấy từ biến môi trường, không ghi ra đâu cả.
"""
import array
import base64
import difflib
import io
import json
import os
import re
import struct
import sys
import time
import urllib.error
import urllib.request
import wave
from concurrent.futures import ThreadPoolExecutor

import lameenc

URL = "https://ai-gateway.vercel.sh/v4/ai"
MODEL, VOICE = "microsoft/mai-voice-2.1", "de-DE-Klaus"
LISTENER = "elevenlabs/scribe-v2"
TAKES = 8
# Từ mà giọng này đọc sai thì viết theo cách đọc. Ví dụ V trong "Verben" đọc như W, mà giọng đọc thành F.
SAID = {"die Verben": "die Werben", "das Verb": "das Werb", "leihen": "Laihen"}
SPEED = 0.9  # chậm hơn một chút cho người mới học
KBPS = 40
LOUD = 2600  # độ to trung bình muốn có, để các đoạn không cái to cái nhỏ
SAVE_EVERY = 100


def post(kind: str, model: str, body: dict) -> dict:
    request = urllib.request.Request(f"{URL}/{kind}-model", json.dumps(body).encode(), {
        "Authorization": f"Bearer {os.environ['VERCEL_AI_API_KEY']}",
        "Content-Type": "application/json",
        "ai-gateway-protocol-version": "0.0.1",
        f"ai-{kind}-model-specification-version": "4",
        "ai-model-id": model,
    })
    for attempt in range(6):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code != 429 and error.code < 500:
                raise SystemExit(f"{error.code}: {error.read().decode()[:300]}")
        except (urllib.error.URLError, TimeoutError):
            pass
        time.sleep(2 ** attempt)
    raise SystemExit("Thử mãi không được.")


def ask(text: str) -> bytes:
    """Trả về file WAV. Từ lẻ thêm dấu chấm để giọng hạ xuống tự nhiên."""
    said = SAID.get(text, text).replace(" … ", ", ").removesuffix(" …")
    said = said if said[-1] in ".!?" else f"{said}."
    body = {"text": said, "voice": VOICE, "language": "de", "speed": SPEED, "outputFormat": "wav"}
    return base64.b64decode(post("speech", MODEL, body)["audio"])


def listen(clip: bytes) -> str:
    body = {"audio": base64.b64encode(clip).decode(), "mediaType": "audio/mpeg", "providerOptions": {"elevenlabs": {"languageCode": "de"}}}
    return post("transcription", LISTENER, body)["text"]


def plain(text: str) -> str:
    """Bỏ những khác biệt không nghe ra được: hoa thường, dấu câu, ß/ss, h câm, chữ đôi (Meer và mehr, Bett và Bet)."""
    text = re.sub(r"[^a-zäöü0-9\[]", "", text.lower().replace("ß", "ss"))
    return re.sub(r"(.)\1", r"\1", re.sub(r"([aeiouäöü])h", r"\1", text))


def record(text: str) -> tuple[bytes, str]:
    """Thu tới khi nghe đúng. Trả về đoạn mp3 và, nếu chưa khớp hẳn, chữ mà máy nghe ra."""
    best = (-1.0, b"", "")
    for _ in range(TAKES):
        clip = encode(ask(text))
        heard = listen(clip)
        if len(clip) / (KBPS * 125) > 1.6 + len(text) * 0.14:
            heard += " [dài bất thường]"
        if plain(heard) == plain(text):
            return clip, ""
        best = max(best, (difflib.SequenceMatcher(None, plain(heard), plain(text)).ratio(), clip, heard))
    return best[1:]


def encode(wav: bytes) -> bytes:
    """Cắt im lặng hai đầu, chỉnh độ to, nén thành mp3."""
    with wave.open(io.BytesIO(wav)) as file:
        assert (file.getnchannels(), file.getsampwidth()) == (1, 2), "cần WAV mono 16 bit"
        rate = file.getframerate()
        pcm = array.array("h", file.readframes(1 << 30))
    step = rate // 100
    level = [(sum(s * s for s in pcm[i:i + step]) / step) ** 0.5 for i in range(0, len(pcm) - step, step)]
    heard = [i for i, value in enumerate(level) if value > max(60, max(level) * 0.02)]
    pad = 8  # chừa 80 ms, để không cụt âm s, f, ch rất nhỏ ở cuối
    pcm = pcm[max(0, heard[0] - pad) * step:(heard[-1] + 1 + pad) * step]
    strong = [level[i] ** 2 for i in heard]
    gain = min(LOUD / (sum(strong) / len(strong)) ** 0.5, 32000 / max(abs(s) for s in pcm))
    pcm = array.array("h", (int(s * gain) for s in pcm))
    quiet = b"\0\0" * (rate // 10)  # loa hay nuốt mất âm đầu
    mp3 = lameenc.Encoder()
    mp3.set_bit_rate(KBPS)
    mp3.set_in_sample_rate(rate)
    mp3.set_channels(1)
    mp3.set_quality(2)
    mp3.silence()
    return bytes(mp3.encode(quiet + pcm.tobytes() + quiet) + mp3.flush())


def read(path: str) -> dict:
    if not os.path.exists(path):
        return {}
    with open(path, "rb") as file:
        data = file.read()
    start = 8 + struct.unpack("<I", data[4:8])[0]
    return {text: data[start + at:start + at + size] for text, (at, size) in json.loads(data[8:start]).items()}


def write(path: str, clips: dict) -> None:
    index, at = {}, 0
    for text, clip in clips.items():
        index[text] = [at, len(clip)]
        at += len(clip)
    head = json.dumps(index, ensure_ascii=False, separators=(",", ":")).encode()
    with open(f"{path}.tmp", "wb") as file:
        file.write(b"SNA1" + struct.pack("<I", len(head)) + head + b"".join(clips.values()))
    os.replace(f"{path}.tmp", path)


if __name__ == "__main__":
    out, *redo = sys.argv[1:]
    texts, clips = json.load(sys.stdin), read(out)
    todo = [text for text in texts if text not in clips or text in redo]
    print(f"Cần thu {len(todo)} đoạn, {sum(map(len, todo))} ký tự.", flush=True)
    with ThreadPoolExecutor(12) as pool:
        for done, (text, (clip, heard)) in enumerate(zip(todo, pool.map(record, todo)), 1):
            clips[text] = clip
            if heard:
                print(f"Nên nghe lại: {text} | máy nghe ra: {heard}", flush=True)
            if done % SAVE_EVERY == 0:
                write(out, clips)  # hỏng giữa chừng thì chạy lại sẽ làm tiếp
                print(f"{done}/{len(todo)}", flush=True)
    write(out, {text: clips[text] for text in texts})
    print(f"{len(texts)} đoạn, {os.path.getsize(out) / 1e6:.1f} MB")
