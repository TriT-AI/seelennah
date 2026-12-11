# Giọng đọc

Giọng trong `src/study/decks/de.bin` được tạo sẵn bằng `microsoft/mai-voice-2.1`, giọng `de-DE-Klaus`, qua [Vercel AI Gateway](https://vercel.com/docs/ai-gateway/modalities/text-to-speech). App chỉ phát file này, không gọi AI lúc học, nên Vercel hay Microsoft không biết bạn học từ nào.

## Vì sao chọn giọng này

Thử 10 giọng với các từ dễ sai, rồi cho máy (`elevenlabs/scribe-v2`) nghe và chép lại:

| Giọng | Kết quả |
|---|---|
| MAI-Voice-2.1 Klaus (đã chọn) | Được Microsoft ghi là giọng Đức (Đức). Chỉ "die" bị chép thành "Und die" |
| MAI-Voice-2.1 Mia | Cũng giọng Đức (Đức), nhưng "die E-Mail" nghe ra "De e-mail", "Tschüs" nghe ra "Bis" |
| MAI-Voice-2.1 Grant, Harper | Đúng cả 10, nhưng Microsoft chỉ ghi "German", nên có thể là giọng nước khác nói tiếng Đức |
| ElevenLabs v4, Multilingual v2 | Giọng gốc Anh: "die Orange", "die E-Mail" hay bị nghe ra tiếng Anh, tiếng Hà Lan |
| Gemini 3.8 Flash TTS | Từ lẻ như "die", "die Orange" hay bị nghe ra tiếng Anh |

Thử tiếp 44 từ đơn khó thì giọng nào cũng chỉ đúng 26–35 từ: model mỗi lần đọc một khác, có lúc nuốt âm đầu ("Stift" thành "Tift"), có lúc tự thêm "Und…" hay tiếng cười. Vì vậy script thu xong thì cho máy nghe lại, sai thì thu lại tối đa 8 lần. Cách này giảm số đoạn nghi ngờ từ 203 xuống còn khoảng 25, đa phần là khác cách viết (`16` và `sechzehn`).

Từ ngắn thì một máy nghe không đủ tin (*leihen* và *Laien* vốn đồng âm). 21 đoạn cuối cùng được thu 16–24 bản mỗi đoạn rồi cho bốn máy khác hãng cùng nghe, lấy bản nhiều phiếu nhất. Nhờ vậy mới lộ ra *die Verben* bị đọc sai V thành F; từ như thế thì thêm vào `SAID` trong `scripts/make-audio.py`. Còn *Jahr* thì cả bốn máy đều nghe ra *Ja*, nên phải nghe bằng tai.

Máy chép đúng không có nghĩa là giọng hay: cái đó phải tự nghe.

## Thu lại

Sửa từ hay câu ví dụ thì phải thu lại, nếu không `test/unit/study/audio.test.ts` sẽ đỏ. Cần [uv](https://docs.astral.sh/uv/) và một khóa AI Gateway:

```sh
# ghi VERCEL_AI_API_KEY=... vào .env.tts trước
node --env-file=.env.tts scripts/make-audio.mjs de
```

Chỉ câu mới được thu. Script in ra những đoạn "Nên nghe lại". Câu nào nghe chưa ổn thì thêm vào cuối lệnh: `... de "die Orange"`. Đổi giọng thì sửa `VOICE` trong `scripts/make-audio.py` rồi xóa `de.bin`; thu lại toàn bộ tốn cỡ vài USD.

**Đừng để khóa này trong `.env.deploy`.** `npm run secrets:upload` đẩy mọi dòng của file đó lên Cloudflare, mà server không cần khóa này.
