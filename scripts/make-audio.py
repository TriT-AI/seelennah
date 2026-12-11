"""Đọc danh sách câu (JSON) từ stdin, tạo giọng bằng Piper, gói thành một file. Định dạng: xem src/study/audio.ts

Câu đã có trong file thì giữ nguyên đoạn cũ. Muốn thu lại câu nào thì thêm nó vào cuối dòng lệnh.
"""
import json
import os
import re
import struct
import sys

import lameenc
from piper_tts import PiperVoice, SynthesisConfig

KBPS = 40
# Từ máy hay đọc sai thì ghi rõ cách phát âm (IPA).
SOUNDS = {"Orange": "oʁˈaŋʒə", "Enkelin": "ˈɛŋkəlˌɪn", "E-Mail": "ˈiːmeːl"}


def speak(voice, text: str, scale=None) -> bytes:
    # Đọc chậm hơn một chút cho người mới học. Từ lẻ thêm dấu chấm để giọng hạ xuống tự nhiên.
    sentence = text[-1] in ".!?"
    config = SynthesisConfig(length_scale=scale or (1.12 if sentence else 1.2))
    said = text if sentence else f"{text}."
    for word, ipa in SOUNDS.items():
        said = re.sub(rf"\b{word}\b", f"[[ {ipa} ]]", said)
    pcm = b"".join(chunk.audio_int16_bytes for chunk in voice.synthesize(said, syn_config=config))
    quiet = b"\0\0" * (voice.config.sample_rate // 10)  # loa hay nuốt mất âm đầu
    mp3 = lameenc.Encoder()
    mp3.set_bit_rate(KBPS)
    mp3.set_in_sample_rate(voice.config.sample_rate)
    mp3.set_channels(1)
    mp3.set_quality(2)
    mp3.silence()
    return bytes(mp3.encode(quiet + pcm + quiet) + mp3.flush())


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
    with open(path, "wb") as file:
        file.write(b"SNA1" + struct.pack("<I", len(head)) + head + b"".join(clips.values()))


if __name__ == "__main__":
    model, out, *redo = sys.argv[1:]
    voice, old = PiperVoice.load(model), read(out)
    texts = json.load(sys.stdin)
    clips = {text: old[text] if text in old and text not in redo else speak(voice, text) for text in texts}
    write(out, clips)
    print(f"{len(clips)} đoạn, {sum(map(len, clips.values())) / 1e6:.1f} MB")
