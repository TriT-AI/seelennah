# Giọng đọc

Giọng trong `src/study/decks/de.bin` được tạo sẵn qua [Vercel AI Gateway](https://vercel.com/docs/ai-gateway/modalities/text-to-speech). App chỉ phát file này, không gọi AI lúc học, nên Vercel hay hãng làm giọng không biết bạn học từ nào.

Mỗi từ có một đoạn, một giọng. Cả bộ trộn năm giọng Đức để quen tai với nhiều người nói:

- Leonie, Helmut, Irene, Carla: `elevenlabs/eleven-v4-turbo`.
- Klaus: `microsoft/mai-voice-2.1`, bộ thu đầu tiên. Đoạn nào máy nghe ra đúng và không quá nhanh thì được giữ.

## Vì sao đổi

Bộ đầu tiên nhiều từ nghe như tiếng Anh, có từ đọc rất nhanh. Ba nguyên nhân:

1. **Máy nghe được mách trước đáp án.** Script báo cho máy nghe là "tiếng Đức", nên nó đoán ra từ Đức đúng cả khi giọng đọc lệch. Bỏ gợi ý thì *Bett* thành "Bed", *Sohn* thành "Zone". Bài học: phép kiểm tra mà biết trước đáp án thì không kiểm tra được gì.
2. **Tốc độ bị bỏ qua mà không báo.** MAI-Voice nhận `speed` nhưng 1.0 và 0.8 cho ra file dài như nhau.
3. **So sánh chưa công bằng.** ElevenLabs từng bị loại vì thử bằng giọng gốc Anh. Dùng giọng người Đức thì nó đứng đầu.

Số từ đúng ngay lần thu đầu, trên 89 từ đơn khó, khi ít nhất hai trong ba máy nghe ra (không gợi ý ngôn ngữ):

| Giọng | Đúng |
|---|---|
| Eleven v4, Leonie / Irene / Carla / Helmut | 82 / 80 / 75 / 74 |
| Eleven Multilingual v2, Leonie | 78 |
| Inworld TTS-2, Johanna / Josef | 73 / 69 |
| MAI-Voice-2.1, Klaus | 69 |

Deepgram Aura-2 cũng có giọng Đức nhưng kém Klaus rõ rệt.

Thử tiếp 40 từ và cụm: v4 Turbo đúng 39, bằng v4, mà giá một nửa. Đọc gộp 10 từ rồi cắt chỉ đúng 37–38, vì có từ bị đọc vội, và cũng không rẻ hơn do tính tiền theo ký tự. Nên thu từng từ.

Máy chép đúng không có nghĩa là giọng hay: cái đó phải tự nghe. Từ như *Ei*, *Eis*, *bei*, *Tee* vốn đồng âm với chữ tiếng Anh hay tên chữ cái, máy sẽ luôn chép "sai".

## Thu lại

Sửa từ hay câu ví dụ thì phải thu lại, nếu không `test/unit/study/audio.test.ts` sẽ đỏ. Cần [uv](https://docs.astral.sh/uv/) và một khóa AI Gateway:

```sh
# ghi VERCEL_AI_API_KEY=... vào .env.tts trước
node --env-file=.env.tts scripts/make-audio.mjs de --max-usd 1
```

Script thu câu mới trước, rồi câu máy nghe không ra, rồi câu quá nhanh. Tới `--max-usd` thì dừng; chạy lại sẽ làm tiếp. Câu nào nghe chưa ổn thì thêm vào cuối lệnh: `... de "die Orange"`. Thêm `--all` để thu lại các đoạn Klaus còn lại. Kết quả nghe được nhớ trong `node_modules/.cache`; mất file đó thì phải trả khoảng 0,4 USD để nghe lại cả bộ.

`--max-usd` là lớp chặn trong script. Vẫn nên đặt ngân sách cho khóa trên Vercel, phòng khi khóa bị lộ.

**Đừng để khóa này trong `.env.deploy`.** `npm run secrets:upload` đẩy mọi dòng của file đó lên Cloudflare, mà server không cần khóa này.
