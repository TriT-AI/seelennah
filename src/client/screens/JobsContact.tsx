import { useState } from "react";
import { type Contact, parseContact } from "../../jobs/draft";
import { userError } from "../errors";
import type { Jobs } from "../useJobs";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Props = { jobs: Jobs; saved?: Contact; onBack: () => void; onDone: () => void };

/** Thông tin in ở đầu thư và đầu CV. Do bạn tự gõ, lưu mã hóa, không bao giờ rời máy ở dạng đọc được. */
export function JobsContact({ jobs, saved, onBack, onDone }: Props) {
  const [form, setForm] = useState<Contact>(saved ?? { name: "", street: "", city: "", email: "", phone: "" });
  const set = (key: keyof Contact) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value });

  const save = () => jobs.run(async () => {
    const clean: Contact = { name: form.name.trim(), street: form.street.trim(), city: form.city.trim(), email: form.email.trim(), phone: form.phone.trim() };
    if (clean.name === "") throw userError("Điền họ tên nhé.");
    if (!parseContact(clean)) throw userError("Kiểm tra lại email (cần có @) và số điện thoại (chỉ số, dấu +, khoảng trắng, ngoặc, gạch).");
    await jobs.save("contact", clean);
    onDone();
  });

  return (
    <form className="page jobs" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Header title="Thông tin liên hệ" onBack={onBack} />
      <div className="stack">
        <p className="hint">Chỉ nằm trong file bạn xuất. Lưu mã hóa, server không đọc được.</p>
        <label>Họ tên<input value={form.name} onChange={set("name")} autoComplete="name" maxLength={80} /></label>
        <label>Đường và số nhà<input value={form.street} onChange={set("street")} autoComplete="street-address" maxLength={80} placeholder="Musterstraße 1" /></label>
        <label>Mã bưu chính và thành phố<input value={form.city} onChange={set("city")} autoComplete="postal-code" maxLength={80} placeholder="10115 Berlin" /></label>
        <label>Email<input type="email" value={form.email} onChange={set("email")} autoComplete="email" autoCapitalize="none" maxLength={120} /></label>
        <label>Điện thoại<input type="tel" value={form.phone} onChange={set("phone")} autoComplete="tel" maxLength={30} /></label>
        <JobsProblem jobs={jobs} />
        <button type="submit" disabled={jobs.busy}>Lưu</button>
      </div>
    </form>
  );
}
