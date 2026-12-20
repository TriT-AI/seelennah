// Dữ liệu mẫu dùng chung cho các test bản soạn. Mọi chữ do người làm tự viết, không phải của ứng viên thật.
import type { Contact, CvBody, Draft, Letter } from "../../../src/jobs/draft";

export const ID = "AAAAAAAAAAAAAAAAAAAAAA"; // 22 ký tự base64url

export const sampleLetter = (): Letter => ({
  warmth: "warm",
  contactPerson: null,
  paragraphs: [
    { kind: "problem", text: "Ihre Plattform verarbeitet täglich viele Zahlungen, und jede Störung kostet Vertrauen.", source: { from: "ad", quote: "Zahlungen verarbeiten" } },
    { kind: "evidence", text: "Bei Nordpay habe ich ein Zahlungssystem für 2 Mio. Nutzer stabil gehalten.", source: { from: "cv", quote: "Zahlungssystem für 2 Mio. Nutzer" } },
    { kind: "person", text: "Mir liegt an Technik, die man morgens ohne Sorge einschaltet.", source: { from: "answer", quote: "ohne Sorge" } },
    { kind: "close", text: "Gern erzähle ich Ihnen in einem Gespräch mehr darüber.", source: { from: "ai" } },
  ],
});

export const sampleCv = (): CvBody => ({
  headline: { text: "Backend-Entwickler mit Schwerpunkt Zahlungen.", source: { from: "cv", quote: "Backend" } },
  experience: [
    {
      from: "2021-03", to: "now", title: "Backend-Entwickler", org: "Nordpay GmbH", place: "Berlin",
      items: [{ text: "Zahlungssystem für 2 Mio. Nutzer betrieben.", source: { from: "cv", quote: "Zahlungssystem für 2 Mio. Nutzer" } }],
      source: { from: "cv", quote: "Nordpay GmbH" },
    },
    {
      from: "2018-10", to: "2021-02", title: "Junior-Entwickler", org: "Kleinwerk AG", place: "Hamburg",
      items: [{ text: "Schnittstellen für den Versand gebaut.", source: { from: "cv", quote: "Kleinwerk AG" } }],
      source: { from: "cv", quote: "Kleinwerk AG" },
    },
  ],
  education: [
    { from: "2014-10", to: "2018-09", title: "B.Sc. Informatik", org: "TU Dresden", place: "Dresden", items: [], source: { from: "cv", quote: "TU Dresden" } },
  ],
  skills: [{ label: "Sprachen", text: "TypeScript, Go, SQL", source: { from: "cv", quote: "TypeScript" } }],
});

export const sampleDraft = (): Draft => ({
  v: 1, id: ID, market: "de", lang: "de", createdAt: 1_700_000_000_000, updatedAt: 1_700_000_100_000,
  ad: "Wir suchen eine Backend-Entwicklerin (m/w/d) für unsere Zahlungsplattform.",
  extra: "",
  role: "Backend-Entwickler", company: "Beispiel GmbH",
  reading: {
    role: "Backend-Entwickler", company: "Beispiel GmbH", lang: "de",
    must: ["TypeScript", "SQL"], culture: ["kleines Team"],
    hypotheses: ["Họ vừa mất người giữ hệ thống thanh toán (suy đoán).", "Họ cần ổn định hơn tốc độ (suy đoán)."],
    aiNotice: false,
  },
  hypotheses: [
    { text: "Họ vừa mất người giữ hệ thống thanh toán.", status: "confirmed", byUser: false },
    { text: "Họ cần ổn định hơn tốc độ.", status: "open", byUser: false },
  ],
  story: 0, warmth: "warm", letter: sampleLetter(), cv: sampleCv(), reviewedAt: null,
});

export const sampleContact = (): Contact => ({
  name: "Trương Thị Ánh", street: "Musterstraße 1", city: "10115 Berlin", email: "anh@example.org", phone: "+49 30 1234567",
});
