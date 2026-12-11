# Giọng đọc

Giọng trong `src/study/decks/de.bin` được tạo sẵn bằng [Piper](https://github.com/OHF-voice/piper1-gpl), giọng `de_DE-thorsten-medium`. Giọng này học từ bộ thu âm [Thorsten-Voice](https://github.com/thorstenMueller/Thorsten-Voice), giấy phép CC0. Không dùng bản `high`, vì nó luyện tiếp từ giọng Lessac có giấy phép khác.

Sửa từ hay câu ví dụ thì phải thu lại, nếu không `test/unit/study/audio.test.ts` sẽ đỏ:

```sh
uv venv --python 3.12 /tmp/piper
uv pip install --python /tmp/piper/bin/python piper-tts==1.9.0 lameenc
curl -LO --output-dir /tmp "https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/thorsten/medium/de_DE-thorsten-medium.onnx"
curl -LO --output-dir /tmp "https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/thorsten/medium/de_DE-thorsten-medium.onnx.json"
node scripts/make-audio.mjs de /tmp/piper/bin/python /tmp/de_DE-thorsten-medium.onnx
```

Mọi thứ chạy trên máy bạn; không gửi chữ nào ra ngoài.
