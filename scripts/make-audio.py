"""Đọc danh sách câu (JSON) từ stdin, tạo giọng qua Vercel AI Gateway, gói thành một file. Định dạng: xem src/study/audio.ts

Thứ tự thu: câu chưa có, câu nêu ở cuối dòng lệnh, câu máy nghe không ra, rồi câu đọc quá nhanh. Thêm --all thì thu nốt các đoạn giọng cũ.
Tiêu tới --max-usd thì dừng; đoạn đã thu được giữ, chạy lại sẽ làm tiếp.
Máy nghe KHÔNG được cho biết trước là tiếng Đức: biết trước thì nó đoán ra từ Đức đúng, kể cả khi giọng đọc kiểu Anh.
Chỉ gửi đi chữ trong bộ thẻ (vốn công khai). Khóa API lấy từ biến môi trường, không ghi ra đâu cả.
"""
import argparse
import array
import base64
import difflib
import hashlib
import io
import json
import os
import re
import struct
import sys
import threading
import time
import urllib.error
import urllib.request
import wave
from concurrent.futures import ThreadPoolExecutor

import lameenc
from num2words import num2words

URL = "https://ai-gateway.vercel.sh/v4/ai"
MODEL = "elevenlabs/eleven-v4-turbo"  # đúng ngang eleven-v4 mà giá một nửa
# Giọng người Đức trong thư viện ElevenLabs. Trộn nhiều giọng để người học quen tai với nhiều người nói.
VOICES = {"Leonie": "uvysWDLbKpA4XvpD3GI6", "Helmut": "Cqbq4nsuUe1we6J45miU", "Irene": "8wPhfH9uUzEMHTmRkoAR", "Carla": "rKiu7lQ4c5P3az3745s3"}
USD_PER_CHAR = 0.00004
# Hai máy đầu luôn nghe; chỉ khi chúng bất đồng mới hỏi máy thứ ba. Giá tính theo giây.
LISTENERS = {"microsoft/mai-transcribe-2.5": 0.00002778, "elevenlabs/scribe-v2": 0.00005556, "openai/whisper-1": 0.0001}
TAKES = 4
FAST = 0.75  # ngắn hơn 3/4 độ dài thường gặp thì coi là đọc quá nhanh
KBPS = 40
LOUD = 2600  # độ to trung bình muốn có, để các đoạn không cái to cái nhỏ
SAVE_EVERY = 100


class OutOfMoney(Exception):
    pass


class Purse:
    """Đếm tiền theo bảng giá, trước khi gọi, để không bao giờ vượt trần."""

    def __init__(self, limit: float):
        self.limit, self.spent, self.lock = limit, 0.0, threading.Lock()

    def pay(self, usd: float) -> None:
        with self.lock:
            if self.spent + usd > self.limit:
                raise OutOfMoney
            self.spent += usd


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
            if error.code == 402:
                raise OutOfMoney from error
            if error.code != 429 and error.code < 500:
                raise RuntimeError(f"{error.code}: {error.read().decode()[:300]}") from error
        except (urllib.error.URLError, TimeoutError):
            pass
        time.sleep(2 ** attempt)
    raise RuntimeError("Thử mãi không được.")


def ask(text: str, voice: str, purse: Purse) -> bytes:
    """Trả về file WAV. Từ lẻ thêm dấu chấm để giọng hạ xuống tự nhiên."""
    said = text.replace(" … ", ", ").removesuffix(" …")
    said = said if said[-1] in ".!?" else f"{said}."
    purse.pay(len(said) * USD_PER_CHAR)
    return base64.b64decode(post("speech", MODEL, {"text": said, "voice": VOICES[voice], "language": "de", "outputFormat": "wav"})["audio"])


def plain(text: str, hard_ends: bool = False) -> str:
    """Bỏ những khác biệt không nghe ra được: 17 và siebzehn, Meer và mehr, Bett và Bet. hard_ends: d, b, g cuối từ đọc thành t, p, k."""
    text = re.sub(r"\d+", lambda number: num2words(int(number[0]), lang="de"), text.lower()).replace("ß", "ss").replace("einhundert", "hundert")
    words = [re.sub(r"[^a-zäöü]", "", word) for word in text.split()]
    if hard_ends:
        words = [re.sub(r"(dt|d|b|g)$", lambda end: {"b": "p", "g": "k"}.get(end[0], "t"), word) for word in words]
    return re.sub(r"(.)\1", r"\1", re.sub(r"([aeiouäöü])h", r"\1", "".join(words)))


def matches(text: str, heard: str) -> bool:
    """Kind nghe thành "Kint" là đúng giọng Đức. Chiều ngược lại, Bett nghe thành "Bed", là giọng Anh."""
    return plain(heard) in (plain(text), plain(text, hard_ends=True))


def seconds(clip: bytes) -> float:
    return len(clip) / (KBPS * 125)


def pace(text: str, clip: bytes) -> float:
    """1 là nhịp thường gặp trong bộ thẻ, nhỏ hơn là nhanh hơn. 0,2 giây là phần im lặng thêm vào hai đầu."""
    return (seconds(clip) - 0.2) / (0.52 + 0.05 * len(text))


def judge(text: str, clip: bytes, purse: Purse) -> dict:
    """ok: ít nhất hai máy nghe ra đúng. score: giống tới đâu, để chọn bản khá nhất."""
    heard = []
    for model, usd in LISTENERS.items():
        if len(heard) == 2 and len({matches(text, h) for h in heard}) == 1:
            break
        purse.pay(max(1.5, seconds(clip)) * usd)
        heard.append(post("transcription", model, {"audio": base64.b64encode(clip).decode(), "mediaType": "audio/mpeg"})["text"])
    right = sum(matches(text, h) for h in heard)
    score = sum(difflib.SequenceMatcher(None, plain(h), plain(text)).ratio() for h in heard) / len(heard)
    return {"ok": right >= 2 and pace(text, clip) < 2.5, "score": score, "heard": heard}


def record(text: str, old: bytes | None, verdict: dict | None, purse: Purse) -> tuple[bytes, dict, str] | None:
    """Thu tới khi nghe đúng, mỗi lần một giọng. Không bao giờ thay bản cũ bằng bản tệ hơn. Hết tiền thì trả về bản khá nhất đã có."""
    best = None
    first = int(hashlib.sha256(text.encode()).hexdigest(), 16)
    names = list(VOICES)
    try:
        for take in range(TAKES):
            voice = names[(first + take) % len(names)]
            clip = encode(ask(text, voice, purse))
            result = judge(text, clip, purse)
            if pace(text, clip) >= FAST and (best is None or (result["ok"], result["score"]) > (best[1]["ok"], best[1]["score"])):
                best = clip, result, voice
            if best and best[1]["ok"]:
                break
    except OutOfMoney:
        pass
    if best and old and verdict and (best[1]["ok"], best[1]["score"]) < (verdict["ok"], verdict["score"]):
        return None
    return best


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


def digest(clip: bytes) -> str:
    return hashlib.sha256(clip).hexdigest()[:16]


def main() -> None:
    args = argparse.ArgumentParser()
    args.add_argument("out")
    args.add_argument("redo", nargs="*")
    args.add_argument("--max-usd", type=float, default=1.0)
    args.add_argument("--all", action="store_true")
    args = args.parse_args()
    texts, clips, purse = json.load(sys.stdin), read(args.out), Purse(args.max_usd)
    notes = os.path.join("node_modules", ".cache", f"make-audio-{os.path.basename(args.out)}.json")  # kết quả nghe, để khỏi trả tiền hai lần
    os.makedirs(os.path.dirname(notes), exist_ok=True)
    verdicts = json.load(open(notes)) if os.path.exists(notes) else {}

    def save() -> None:
        write(args.out, clips)
        with open(notes, "w") as file:
            json.dump(verdicts, file, ensure_ascii=False)

    def check(text: str) -> None:
        if digest(clips[text]) not in verdicts:
            try:
                verdicts[digest(clips[text])] = judge(text, clips[text], purse)
            except OutOfMoney:
                pass

    with ThreadPoolExecutor(12) as pool:
        list(pool.map(check, [text for text in texts if text in clips]))
        save()
        known = {text: verdicts.get(digest(clips[text])) for text in texts if text in clips}
        speed = {text: pace(text, clips[text]) for text in known}
        new = [text for text in texts if text not in clips]
        asked = [text for text in args.redo if text in known]
        wrong = sorted((text for text, v in known.items() if v and not v["ok"] and "voice" not in v), key=lambda text: known[text]["score"])
        fast = sorted((text for text, v in known.items() if v and "voice" not in v and speed[text] < FAST), key=speed.get)
        rest = sorted((text for text, v in known.items() if v and "voice" not in v), key=speed.get) if args.all else []
        todo = list(dict.fromkeys(new + asked + wrong + fast + rest))
        print(f"Nghe lại {len(known)} đoạn, hết {purse.spent:.2f} USD. Chưa có {len(new)}, nghe không ra {len(wrong)}, quá nhanh {len(fast)}. Sẽ thu {len(todo)}.", flush=True)
        voices: dict = {}
        for done, (text, got) in enumerate(zip(todo, pool.map(lambda text: record(text, clips.get(text), known.get(text), purse), todo)), 1):
            if got:
                clips[text], result, voice = got
                verdicts[digest(got[0])] = {**result, "voice": voice}  # đã thu lại rồi thì lần sau không tự thu nữa
                voices[voice] = voices.get(voice, 0) + 1
                if not got[1]["ok"]:
                    print(f"Nên nghe lại: {text} | máy nghe ra: {got[1]['heard']}", flush=True)
            if done % SAVE_EVERY == 0:
                save()  # hỏng giữa chừng thì chạy lại sẽ làm tiếp
                print(f"{done}/{len(todo)}, {purse.spent:.2f} USD", flush=True)
    clips = {text: clips[text] for text in texts if text in clips}
    save()
    missing = [text for text in texts if text not in clips]
    print(f"{len(clips)} đoạn, {os.path.getsize(args.out) / 1e6:.1f} MB, {purse.spent:.2f} USD, giọng mới: {voices}")
    if missing:
        raise SystemExit(f"Hết tiền, còn thiếu {len(missing)} đoạn: {missing[:5]}")


if __name__ == "__main__":
    main()
