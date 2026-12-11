import { useCallback, useEffect, useState } from "react";

const base = (lang: string) => lang.toLowerCase().replace("_", "-");

/** Chỉ lấy giọng cài sẵn trên máy. Giọng trên mạng gửi từ bạn đang học cho hãng trình duyệt. */
export function pickVoice(voices: SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice | null {
  const local = voices.filter((voice) => voice.localService);
  const want = base(lang);
  return local.find((v) => base(v.lang) === want) ?? local.find((v) => base(v.lang).split("-")[0] === want.split("-")[0]) ?? null;
}

/** Hàm đọc to, hoặc null nếu máy không có giọng của ngôn ngữ này. */
export function useSpeech(lang: string): ((text: string) => void) | null {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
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
  const speak = useCallback((text: string) => {
    speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(text);
    speech.voice = voice;
    speech.lang = voice!.lang;
    speech.rate = 0.9;
    speechSynthesis.speak(speech);
  }, [voice]);
  return voice && speak;
}
