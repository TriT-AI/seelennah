"""Cắt tiếng của Momo từ bản thu mèo thật, giấy phép CC0 (dùng tự do, không cần ghi nguồn; vẫn ghi ở đây cho biết ơn).

- Kerzoven, "Cat Purr & Meow": https://opengameart.org/content/cat-purr-meow
- IgnasD, "Meow": https://opengameart.org/content/meow
- ecfike, "Kitten Playing, Growling": https://freesound.org/people/ecfike/sounds/476731/
- Ineedfreesoundeffectspls, "tiny meow 2": https://freesound.org/people/Ineedfreesoundeffectspls/sounds/877612/
- nathan-osman, "meow-1": https://freesound.org/people/nathan-osman/sounds/686775/
- dreamstobecome, "catpurrchirp": https://freesound.org/people/dreamstobecome/sounds/535318/
- steprock, "cat-meow-annoyed" (mèo Millie): https://freesound.org/people/steprock/sounds/845517/
- Lupsi, "female cat short meoow": https://freesound.org/people/Lupsi/sounds/448018/
- Bashar3A, "Cat Flapping Ears sound": https://opengameart.org/content/cat-flapping-ears-sound

Tải các file về một thư mục (của Freesound thì đặt tên theo số, ví dụ 476731.mp3), chạy: uv run --no-project --python 3.12 --with numpy==2.3.5 --with scipy==1.16.3 --with soundfile==0.13.1 --with lameenc==1.9.0 scripts/make-meow.py <thư mục>
Rồi chạy scripts/make-momo.py để gói lại.
"""
import sys
from pathlib import Path

import lameenc
import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfiltfilt

RAW, OUT, RATE = Path(sys.argv[1]), Path("scripts/art/meow"), 32000
# tên: file, từ giây, tới giây, lọc bỏ dưới bao nhiêu Hz. mew, call, small, short dùng trong bài học nên phải dưới 0,55 giây (MEOW_MS).
CUTS = {
    "mew": ("Meow.ogg", 0.0, 0.46, 200), "call": ("cat_mewfood.wav", 0.55, 1.05, 200), "small": ("cat_softmew.wav", 1.29, 1.82, 200),
    "trill": ("cat_mewfood.wav", 0.03, 1.08, 200), "soft": ("cat_softmew.wav", 0.36, 1.12, 200), "sweet": ("cat_mewpurr.wav", 0.0, 0.98, 150),
    "long": ("cat_mewpurr2.wav", 0.18, 1.75, 150), "purr": ("cat_purractive_loop.wav", 0.0, 2.7, 60), "shake": ("cat%20flap%20ears.wav", 0.06, 0.34, 300),
    "grr": ("476731.mp3", 4.76, 5.54, 100), "grumble": ("476731.mp3", 6.36, 7.44, 100), "tiny": ("877612.mp3", 0.03, 0.67, 300), "kitten": ("686775.mp3", 0.09, 0.87, 300),
    "chirp": ("535318.mp3", 5.1, 5.62, 300), "brr": ("845517.mp3", 0.16, 0.54, 200), "huff": ("845517.mp3", 1.18, 1.84, 200), "short": ("448018.mp3", 0.06, 0.59, 200),
}
for name, (file, start, stop, low) in CUTS.items():
    x, rate = sf.read(RAW / file)
    x = x.mean(1) if x.ndim > 1 else x
    x = sosfiltfilt(butter(4, low, "high", fs=rate, output="sos"), x)[int(start * rate):int(stop * rate)]
    if name in ("purr", "grr", "grumble"):  # loa điện thoại không phát được tiếng trầm: nâng phần nghe được của tiếng gừ
        x = x + 2.5 * sosfiltfilt(butter(2, (250, 1500), "band", fs=rate, output="sos"), x)
    x = resample_poly(x, RATE, rate)
    ramp = lambda s: np.linspace(0, 1, int(s * RATE))
    x[:len(ramp(0.008))] *= ramp(0.008)
    tail = ramp(0.08 if len(x) > RATE * 0.4 else 0.03)[::-1]
    x[-len(tail):] *= tail
    loud = np.sqrt(np.mean(np.sort(x**2)[-len(x) // 3:]))  # to đều nhau, tính theo phần to nhất
    x = np.tanh(x * (0.11 if name in ("purr", "shake") else 0.2) / loud)
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(48)
    encoder.set_in_sample_rate(RATE)
    encoder.set_channels(1)
    encoder.set_quality(2)
    encoder.silence()
    data = encoder.encode((x * 32767).astype("int16").tobytes()) + encoder.flush()
    (OUT / f"{name}.mp3").write_bytes(data)
    print(f"{name:6} {len(x) / RATE:.2f}s {len(data) / 1024:.1f} KB đỉnh {abs(x).max():.2f}")
