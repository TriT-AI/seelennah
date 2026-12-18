import { expect, test } from "vitest";
import { parseLeanProfile } from "../../../src/jobs/profile";

const good = () => ({
  titles: ["Softwareentwickler", "Backend Developer"],
  skills: ["TypeScript", "PostgreSQL", "Docker"],
  regions: ["Berlin", "Remote DE"],
  languages: { de: "B2", en: "C1" },
  seniority: "mid",
  contract: ["vollzeit", "teilzeit"],
  remote: "hybrid",
  salaryMin: 55_000,
  workAuth: "yes",
});

const lệch = (đổi: (p: Record<string, unknown>) => void) => {
  const p = good() as Record<string, unknown>;
  đổi(p);
  return p;
};

test("hồ sơ mẫu đúng được nhận và giữ nguyên nội dung", () => {
  expect(parseLeanProfile(good())).toEqual(good());
});

test("hồ sơ tối thiểu (không có lương, ngôn ngữ rỗng) vẫn được nhận", () => {
  const p = lệch((x) => {
    delete x.salaryMin;
    x.languages = {};
    x.titles = [];
  });
  expect(parseLeanProfile(p)).toEqual(p);
});

test("chuỗi được cắt khoảng trắng, và kết quả là bản sao mới, không phải đối tượng gốc", () => {
  const p = lệch((x) => (x.skills = ["  Go  "]));
  const out = parseLeanProfile(p)!;
  expect(out.skills).toEqual(["Go"]);
  expect(out).not.toBe(p);
});

test("chuỗi đúng 60 ký tự thì được, 0 và 1.000.000 là biên hợp lệ của lương", () => {
  expect(parseLeanProfile(lệch((x) => (x.skills = ["a".repeat(60)])))).not.toBeNull();
  expect(parseLeanProfile(lệch((x) => (x.salaryMin = 0)))).not.toBeNull();
  expect(parseLeanProfile(lệch((x) => (x.salaryMin = 1_000_000)))).not.toBeNull();
});

test.each<[string, unknown]>([
  ["thêm email", lệch((x) => (x.email = "a@b.de"))],
  ["thêm summary", lệch((x) => (x.summary = "tóm tắt"))],
  ["thêm name", lệch((x) => (x.name = "Nguyễn Văn A"))],
  ["trường lạ tên __proto__", JSON.parse(JSON.stringify({ ...good() }).replace("{", '{"__proto__":{"x":1},'))],
  ["thiếu seniority", lệch((x) => delete x.seniority)],
  ["thiếu workAuth", lệch((x) => delete x.workAuth)],
  ["titles 6 phần tử", lệch((x) => (x.titles = ["a", "b", "c", "d", "e", "f"]))],
  ["skills 31 phần tử", lệch((x) => (x.skills = Array.from({ length: 31 }, (_, i) => `k${i}`)))],
  ["regions 6 phần tử", lệch((x) => (x.regions = ["a", "b", "c", "d", "e", "f"]))],
  ["chuỗi 61 ký tự", lệch((x) => (x.skills = ["a".repeat(61)]))],
  ["chuỗi rỗng", lệch((x) => (x.skills = [""]))],
  ["chuỗi chỉ có khoảng trắng", lệch((x) => (x.titles = ["   "]))],
  ["chuỗi có xuống dòng", lệch((x) => (x.titles = ["a\nb"]))],
  ["phần tử không phải chuỗi", lệch((x) => (x.skills = [42]))],
  ["skills không phải mảng", lệch((x) => (x.skills = "TypeScript"))],
  ["salaryMin -1", lệch((x) => (x.salaryMin = -1))],
  ["salaryMin 1.5", lệch((x) => (x.salaryMin = 1.5))],
  ['salaryMin "5000"', lệch((x) => (x.salaryMin = "5000"))],
  ["salaryMin quá 1.000.000", lệch((x) => (x.salaryMin = 1_000_001))],
  ["salaryMin NaN", lệch((x) => (x.salaryMin = Number.NaN))],
  ["salaryMin Infinity", lệch((x) => (x.salaryMin = Infinity))],
  ['seniority "boss"', lệch((x) => (x.seniority = "boss"))],
  ['remote "maybe"', lệch((x) => (x.remote = "maybe"))],
  ['workAuth "Yes"', lệch((x) => (x.workAuth = "Yes"))],
  ['contract có "vollzeit2"', lệch((x) => (x.contract = ["vollzeit2"]))],
  ["languages {fr}", lệch((x) => (x.languages = { fr: "A1" }))],
  ["languages de sai mức", lệch((x) => (x.languages = { de: "D1" }))],
  ["languages là mảng", lệch((x) => (x.languages = []))],
  [
    "JSON quá 2.048 byte (30 kỹ năng 60 ký tự cộng tiêu đề, vùng)",
    lệch((x) => {
      // khác nhau từng phần tử, vì phần tử trùng sẽ bị bỏ trước khi đo
      const dài = (tiềnTố: string, i: number) => (tiềnTố + i.toString(36)).padEnd(60, "x");
      x.skills = Array.from({ length: 30 }, (_, i) => dài("s", i));
      x.titles = Array.from({ length: 5 }, (_, i) => dài("t", i));
      x.regions = Array.from({ length: 5 }, (_, i) => dài("r", i));
    }),
  ],
  ["null", null],
  ["undefined", undefined],
  ["mảng", [good()]],
  ["chuỗi", JSON.stringify(good())],
  ["số", 7],
])("bị từ chối: %s", (_tên, value) => {
  expect(parseLeanProfile(value)).toBeNull();
});

test("kích thước đo bằng byte UTF-8 chứ không phải số ký tự", () => {
  // 30 kỹ năng 60 ký tự "ệ" = 3 byte mỗi ký tự: ít ký tự nhưng vượt 2.048 byte
  const p = lệch((x) => (x.skills = Array.from({ length: 30 }, (_, i) => i.toString(36) + "ệ".repeat(59))));
  expect(parseLeanProfile(p)).toBeNull();
  // 30 kỹ năng ngắn thì qua
  expect(parseLeanProfile(lệch((x) => (x.skills = Array.from({ length: 30 }, (_, i) => `k${i}`))))).not.toBeNull();
});

test("đối tượng có prototype lạ (class) bị từ chối, không đọc trường qua prototype", () => {
  class Hồ { titles = []; }
  expect(parseLeanProfile(Object.assign(new Hồ(), good()))).toBeNull();
});

test("-0 được chuẩn hóa thành 0", () => {
  const out = parseLeanProfile(lệch((x) => (x.salaryMin = -0)))!;
  expect(Object.is(out.salaryMin, 0)).toBe(true);
  expect(JSON.stringify(out)).toContain('"salaryMin":0');
});

test("null ở salaryMin và ở mức ngôn ngữ nghĩa là thiếu: bị bỏ, các trường khác vẫn nghiêm", () => {
  const out = parseLeanProfile(lệch((x) => {
    x.salaryMin = null;
    x.languages = { de: null, en: "B1" };
  }))!;
  expect(out).not.toBeNull();
  expect("salaryMin" in out).toBe(false);
  expect(out.languages).toEqual({ en: "B1" });
  // null ở chỗ khác vẫn bị từ chối
  expect(parseLeanProfile(lệch((x) => (x.seniority = null)))).toBeNull();
  expect(parseLeanProfile(lệch((x) => (x.titles = null)))).toBeNull();
  expect(parseLeanProfile(lệch((x) => (x.languages = null)))).toBeNull();
  expect(parseLeanProfile(lệch((x) => (x.skills = [null])))).toBeNull();
  expect(parseLeanProfile(lệch((x) => (x.remote = null)))).toBeNull();
});

test("trùng lặp bị bỏ trước khi áp giới hạn: giữ lần đầu, giữ thứ tự, phân biệt hoa thường, so sau khi cắt khoảng trắng", () => {
  const out = parseLeanProfile(lệch((x) => {
    x.titles = ["Dev", " Dev ", "dev", "QA", "Dev", "Ops", "Lead", "QA"]; // 8 phần tử, 5 khác nhau
    x.skills = ["Go", "Rust", "Go", "go"];
    x.regions = ["Berlin", "Berlin", "Berlin", "Berlin", "Berlin", "Berlin"];
    x.contract = ["vollzeit", "teilzeit", "vollzeit", "minijob", "werkstudent", "praktikum", "freelance", "teilzeit"];
  }))!;
  expect(out.titles).toEqual(["Dev", "dev", "QA", "Ops", "Lead"]);
  expect(out.skills).toEqual(["Go", "Rust", "go"]);
  expect(out.regions).toEqual(["Berlin"]);
  expect(out.contract).toEqual(["vollzeit", "teilzeit", "minijob", "werkstudent", "praktikum", "freelance"]);
});

test("sau khi bỏ trùng mà vẫn vượt giới hạn thì từ chối; mảng quá dài một cách vô lý cũng bị từ chối", () => {
  expect(parseLeanProfile(lệch((x) => (x.titles = ["a", "b", "c", "d", "e", "f", "a"])))).toBeNull();
  expect(parseLeanProfile(lệch((x) => (x.titles = Array.from({ length: 5000 }, () => "a"))))).toBeNull();
  expect(parseLeanProfile(lệch((x) => (x.contract = ["vollzeit", "xx"])))).toBeNull();
});
