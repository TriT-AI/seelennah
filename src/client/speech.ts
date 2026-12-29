import { useEffect, useMemo, useRef, useState } from "react";
import { unpackAudio } from "../study/audio";

const base = (lang: string) => lang.toLowerCase().replace("_", "-");

/** Chỉ lấy giọng cài sẵn trên máy. Giọng trên mạng gửi từ bạn đang học cho hãng trình duyệt. */
export function pickVoice(voices: SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice | null {
  const local = voices.filter((voice) => voice.localService);
  const want = base(lang);
  return local.find((v) => base(v.lang) === want) ?? local.find((v) => base(v.lang).split("-")[0] === want.split("-")[0]) ?? null;
}

type Clips = Map<string, Uint8Array<ArrayBuffer>>;
const loaded = new Map<string, Promise<Clips>>();

/** Tải gói âm thanh một lần cho mỗi lần mở app. Hỏng thì lần sau tải lại. */
function loadClips(url: string): Promise<Clips> {
  const work = loaded.get(url) ?? fetch(url).then((res) => res.arrayBuffer()).then(unpackAudio);
  loaded.set(url, work);
  work.catch(() => loaded.delete(url));
  return work;
}

/** `busy`: còn đang đọc. `slow`: đọc chậm lại, để nghe rõ từng từ. `hush`: im ngay. */
export type Speech = { can: (text: string) => boolean; say: (text: string, slow?: boolean) => void; busy: () => boolean; hush: () => void };

/** Đọc to bằng giọng thu sẵn. Chưa tải xong, hoặc chưa thu, thì dùng giọng của máy. */
export function useSpeech(lang: string, audioUrl: string): Speech {
  const [clips, setClips] = useState<Clips | null>(null);
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const blobUrl = useRef("");

  useEffect(() => {
    let gone = false;
    loadClips(audioUrl).then((all) => { if (!gone) setClips(all); }, () => undefined);
    return () => {
      gone = true;
      player.current?.pause();
      URL.revokeObjectURL(blobUrl.current);
    };
  }, [audioUrl]);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const look = () => setVoice(pickVoice(speechSynthesis.getVoices(), lang));
    look();
    speechSynthesis.addEventListener("voiceschanged", look); // trình duyệt nạp giọng hơi trễ
    return () => {
      speechSynthesis.removeEventListener("voiceschanged", look);
      speechSynthesis.cancel();
    };
  }, [lang]);

  return useMemo(() => {
    const sayWithVoice = (text: string, slow: boolean) => {
      if (!voice) return;
      const speech = new SpeechSynthesisUtterance(text);
      speech.voice = voice;
      speech.lang = voice.lang;
      speech.rate = slow ? 0.6 : 0.9;
      speechSynthesis.speak(speech);
    };
    const hush = () => {
      if (voice) speechSynthesis.cancel();
      player.current?.pause();
    };
    return {
      busy: () => (player.current !== null && !player.current.paused && !player.current.ended) || ("speechSynthesis" in window && speechSynthesis.speaking),
      can: (text) => voice !== null || clips?.has(text) === true,
      hush,
      say: (text, slow = false) => {
        hush();
        const clip = clips?.get(text);
        if (!clip) return sayWithVoice(text, slow);
        URL.revokeObjectURL(blobUrl.current);
        blobUrl.current = URL.createObjectURL(new Blob([clip], { type: "audio/mpeg" }));
        const audio = (player.current ??= new Audio());
        audio.src = blobUrl.current;
        audio.playbackRate = slow ? 0.7 : 1; // đặt sau src: đổi src là trình duyệt trả tốc độ về mặc định
        audio.play().catch((error: Error) => {
          if (error.name !== "AbortError") sayWithVoice(text, slow); // AbortError: vừa bấm nghe đoạn khác
        });
      },
    };
  }, [clips, voice]);
}
