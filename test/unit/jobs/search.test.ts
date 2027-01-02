import { describe, expect, it } from "vitest";
import type { JobAd } from "../../../src/jobs/ads";
import type { LeanProfile } from "../../../src/jobs/profile";
import { EU, MAX_RESULTS, matchAds, normalise, parseSearchQuery, queryChoices, queryPairs } from "../../../src/jobs/search";

const ad = (over: Partial<JobAd> = {}): JobAd => ({
  id: "arbeitnow:a1",
  source: "arbeitnow",
  title: "Koch",
  company: "Haus GmbH",
  location: "Berlin",
  remote: false,
  url: "https://www.arbeitnow.com/jobs/a1",
  posted: "2026-12-01",
  tags: [],
  text: "",
  ...over,
});

describe("parseSearchQuery", () => {
  it("nhận truy vấn đúng và cắt khoảng trắng", () => {
    expect(parseSearchQuery({ title: "Koch", region: "", remoteOnly: false })).toEqual({
      title: "Koch",
      region: "",
      remoteOnly: false,
    });
    expect(parseSearchQuery({ title: "  Koch  ", region: " Berlin ", remoteOnly: true })).toEqual({
      title: "Koch",
      region: "Berlin",
      remoteOnly: true,
    });
  });

  it("đúng 60 ký tự thì nhận, kể cả ký tự tiếng Việt và emoji", () => {
    expect(parseSearchQuery({ title: "a".repeat(60), region: "", remoteOnly: false })).not.toBeNull();
    expect(parseSearchQuery({ title: "ệ".repeat(60), region: "", remoteOnly: false })).not.toBeNull();
    expect(parseSearchQuery({ title: "😀".repeat(60), region: "", remoteOnly: false })).not.toBeNull();
    expect(parseSearchQuery({ title: "😀".repeat(61), region: "", remoteOnly: false })).toBeNull();
  });

  it.each([
    ["thêm skills", { title: "Koch", region: "", remoteOnly: false, skills: ["x"] }],
    ["thêm salaryMin", { title: "Koch", region: "", remoteOnly: false, salaryMin: 1 }],
    ["title rỗng", { title: "", region: "", remoteOnly: false }],
    ["title toàn khoảng trắng", { title: "   ", region: "", remoteOnly: false }],
    ["title 61 ký tự", { title: "a".repeat(61), region: "", remoteOnly: false }],
    ["region 61 ký tự", { title: "Koch", region: "a".repeat(61), remoteOnly: false }],
    ["title có xuống dòng", { title: "Ko\nch", region: "", remoteOnly: false }],
    ["region có ký tự điều khiển", { title: "Koch", region: "Ber\u0000lin", remoteOnly: false }],
    ["remoteOnly là chuỗi", { title: "Koch", region: "", remoteOnly: "true" }],
    ["thiếu remoteOnly", { title: "Koch", region: "" }],
    ["thiếu region", { title: "Koch", remoteOnly: false }],
    ["title không phải chuỗi", { title: 1, region: "", remoteOnly: false }],
    ["null", null],
    ["mảng", []],
    ["chuỗi", "Koch"],
  ])("từ chối: %s", (_name, value) => {
    expect(parseSearchQuery(value)).toBeNull();
  });
});

describe("queryChoices", () => {
  it("chỉ trả titles, regions và remoteOnly", () => {
    const profile: LeanProfile = {
      titles: ["Koch"],
      skills: ["Kochen"],
      regions: ["Berlin"],
      languages: { de: "B1" },
      seniority: "mid",
      contract: ["vollzeit"],
      remote: "yes",
      salaryMin: 40000,
      workAuth: "yes",
    };
    const choices = queryChoices(profile);
    expect(Object.keys(choices).sort()).toEqual(["regions", "remoteOnly", "titles"]);
    expect(choices).toEqual({ titles: ["Koch"], regions: ["Berlin"], remoteOnly: true });
    expect(queryChoices({ ...profile, remote: "hybrid" }).remoteOnly).toBe(false);
    expect(queryChoices({ ...profile, remote: "no" }).remoteOnly).toBe(false);
  });
});

describe("nơi trong hồ sơ", () => {
  const profile = (regions: string[], remote: LeanProfile["remote"] = "no"): LeanProfile => ({
    titles: ["Koch"], skills: [], regions, languages: {}, seniority: "mid", contract: [], remote, salaryMin: 0, workAuth: "yes",
  } as LeanProfile);

  it("cùng nghĩa thì gộp làm một: cả nước là rỗng, EU là EU", () => {
    expect(queryChoices(profile(["German", "Berlin", "Đức", "Europe"])).regions).toEqual(["", "Berlin", EU]);
  });

  it("Tự động: hồ sơ từ xa có EU thì tìm cả EU, không thì chỉ Đức", () => {
    expect(queryPairs(profile(["Berlin", "Europa"], "yes")).map((p) => p.region)).toEqual([EU]);
    expect(queryPairs(profile(["Berlin"], "yes")).map((p) => p.region)).toEqual([""]);
    expect(queryPairs(profile(["German", "Germany"])).map((p) => p.region)).toEqual([""]);
  });
});

describe("normalise", () => {
  it.each([
    ["München", "MUENCHEN", "Munich"],
    ["Köln", "Cologne", "Koeln"],
    ["Nürnberg", "Nuremberg", "Nuernberg"],
    ["Frankfurt am Main", "Frankfurt", "frankfurt a. m."],
    ["Deutschland", "Germany", "DEUTSCHLAND"],
  ])("%s, %s, %s cùng một giá trị", (...names) => {
    const values = new Set(names.map(normalise));
    expect(values.size).toBe(1);
  });

  it("Straße thành strasse", () => {
    expect(normalise("Straße")).toBe("strasse");
    expect(normalise("Strasse")).toBe("strasse");
  });

  it("bỏ dấu tiếng Việt", () => {
    expect(normalise("Kế toán")).toBe("ke toan");
    expect(normalise("Đà Nẵng")).toBe("da nang");
  });

  it("bỏ cụm giới tính và gộp khoảng trắng", () => {
    expect(normalise("Softwareentwickler (m/w/d)")).toBe("softwareentwickler");
    expect(normalise("Koch  (w/m/d)")).toBe("koch");
    expect(normalise("Koch (all genders)")).toBe("koch");
  });
});

describe("matchAds", () => {
  const q = (over: Partial<{ title: string; region: string; remoteOnly: boolean }> = {}) => ({
    title: "Koch",
    region: "",
    remoteOnly: false,
    ...over,
  });

  it("Entwickler khớp Softwareentwickler (m/w/d)", () => {
    const ads = [ad({ title: "Softwareentwickler (m/w/d)" }), ad({ id: "arbeitnow:a2", title: "Bäcker" })];
    expect(matchAds(ads, q({ title: "Entwickler" })).map((a) => a.id)).toEqual(["arbeitnow:a1"]);
  });

  it("mọi từ của truy vấn phải có trong tiêu đề hoặc tags", () => {
    const ads = [
      ad({ id: "arbeitnow:a1", title: "Software Engineer" }),
      ad({ id: "arbeitnow:a2", title: "Software Sales" }),
      ad({ id: "arbeitnow:a3", title: "Engineer", tags: ["Software"] }),
    ];
    expect(matchAds(ads, q({ title: "Software Engineer" })).map((a) => a.id).sort()).toEqual([
      "arbeitnow:a1",
      "arbeitnow:a3",
    ]);
  });

  it("nơi München khớp location Munich", () => {
    const ads = [ad({ location: "Munich" }), ad({ id: "arbeitnow:a2", location: "Hamburg" })];
    expect(matchAds(ads, q({ region: "München" })).map((a) => a.id)).toEqual(["arbeitnow:a1"]);
  });

  it("nơi rỗng thì không lọc nơi", () => {
    const ads = [ad({ location: "Munich" }), ad({ id: "arbeitnow:a2", location: "Hamburg" })];
    expect(matchAds(ads, q())).toHaveLength(2);
  });

  it("tin remote: true hiện cả khi nơi không khớp", () => {
    const ads = [
      ad({ id: "arbeitnow:a1", location: "Hamburg", remote: true }),
      ad({ id: "arbeitnow:a2", location: "Hamburg", remote: false }),
    ];
    expect(matchAds(ads, q({ region: "München" })).map((a) => a.id)).toEqual(["arbeitnow:a1"]);
  });

  it("remoteOnly chỉ còn tin remote: true và bỏ qua nơi", () => {
    const ads = [
      ad({ id: "arbeitnow:a1", location: "Hamburg", remote: true }),
      ad({ id: "arbeitnow:a2", location: "München", remote: false }),
      ad({ id: "arbeitnow:a3", location: "München", remote: null }),
    ];
    expect(matchAds(ads, q({ region: "München", remoteOnly: true })).map((a) => a.id)).toEqual(["arbeitnow:a1"]);
  });

  it("xếp mới trước, tin không có ngày ở cuối", () => {
    const ads = [
      ad({ id: "arbeitnow:a1", posted: "" }),
      ad({ id: "arbeitnow:a2", posted: "2026-11-01" }),
      ad({ id: "arbeitnow:a3", posted: "2026-12-05" }),
    ];
    expect(matchAds(ads, q()).map((a) => a.id)).toEqual(["arbeitnow:a3", "arbeitnow:a2", "arbeitnow:a1"]);
  });

  it("không đổi mảng đầu vào", () => {
    const ads = [ad({ id: "arbeitnow:a1", posted: "2026-11-01" }), ad({ id: "arbeitnow:a2", posted: "2026-12-05" })];
    matchAds(ads, q());
    expect(ads.map((a) => a.id)).toEqual(["arbeitnow:a1", "arbeitnow:a2"]);
  });

  it(`tối đa ${MAX_RESULTS} tin`, () => {
    const ads = Array.from({ length: 80 }, (_, i) => ad({ id: `arbeitnow:a${i}` }));
    expect(matchAds(ads, q())).toHaveLength(MAX_RESULTS);
    expect(MAX_RESULTS).toBe(30);
  });

  it("emoji và ký tự lạ trong truy vấn không làm hỏng", () => {
    // Emoji không phải chữ: bị bỏ khỏi truy vấn, phần còn lại vẫn khớp.
    expect(matchAds([ad()], q({ title: "Koch 😀" })).map((a) => a.id)).toEqual(["arbeitnow:a1"]);
    expect(matchAds([ad()], q({ title: "Koch", region: "🏙️" })).map((a) => a.id)).toEqual(["arbeitnow:a1"]);
    expect(matchAds([ad({ title: "Koch 😀" })], q({ title: "😀" }))).toEqual([]);
    expect(() => matchAds([ad()], q({ title: "(.*+?[" }))).not.toThrow();
  });

  it("truy vấn chỉ có từ 1 ký tự hoặc dấu câu thì không khớp gì", () => {
    expect(matchAds([ad()], q({ title: "a" }))).toEqual([]);
    expect(matchAds([ad()], q({ title: "!!!" }))).toEqual([]);
  });

  const berlin = ad({ id: "arbeitnow:de", location: "Berlin" });
  const paris = ad({ id: "arbeitnow:fr", location: "Paris", url: "https://www.arbeitnow.fr/jobs/fr" });
  const delft = ad({ id: "arbeitnow:nl", location: "Delft", url: "https://www.arbeitnow.nl/jobs/nl" });
  const remoteFr = ad({ id: "arbeitnow:frr", location: "Remote", remote: true, url: "https://www.arbeitnow.fr/jobs/frr" });
  const all = [berlin, paris, delft, remoteFr];
  const ids = (region: string, remoteOnly = false) => matchAds(all, q({ region, remoteOnly })).map((a) => a.id.slice(10));

  it.each(["EU", "Europe", "Europa", "Châu Âu", "Toàn bộ EU"])("EU (%s): tin của mọi nước", (region) => {
    expect(ids(region)).toEqual(["de", "fr", "nl", "frr"]);
    expect(ids(region, true)).toEqual(["frr"]);
  });

  it.each(["", "German", "Đức"])("cả nước Đức (%j) không lẫn tin nước khác, kể cả tin từ xa", (region) => {
    expect(ids(region)).toEqual(["de"]);
    expect(ids(region, true)).toEqual([]);
  });

  it("tên nước khác lọc theo nước, thành phố lọc theo địa điểm", () => {
    expect(ids("Pháp")).toEqual(["fr", "frr"]);
    expect(ids("The Netherlands")).toEqual(["nl"]);
    expect(ids("Paris")).toEqual(["fr"]);
    expect(ids("Paris, France")).toEqual(["fr", "frr"]);
    expect(ids("Berlin")).toEqual(["de"]);
  });

  // Lỗi thật (24/12/2026): hồ sơ ghi nơi là "German", tin chỉ ghi "Berlin" hay "Munich", nên mọi lượt tìm ra 0 tin.
  it.each(["German", "Germany", "Deutschland", "Đức", "nước Đức", "bundesweit"])("nơi là cả nước Đức (%s) thì không lọc nơi", (region) => {
    const ads = [ad({ location: "Berlin" }), ad({ id: "arbeitnow:a2", location: "Parsdorf, Bavaria" }), ad({ id: "arbeitnow:a3", location: "" })];
    expect(matchAds(ads, q({ region }))).toHaveLength(3);
  });

  it.each(["Berlin, Germany", "Berlin, Deutschland", "Berlin (Đức)"])("thành phố kèm tên nước (%s) vẫn chỉ lọc theo thành phố", (region) => {
    const ads = [ad({ location: "Berlin" }), ad({ id: "arbeitnow:a2", location: "Munich, Germany" })];
    expect(matchAds(ads, q({ region })).map((a) => a.id)).toEqual(["arbeitnow:a1"]);
  });

  it("từ 2 chữ phải khớp nguyên từ: AI không khớp Supply Chain hay Aircraft", () => {
    const titles = ["AI Engineer", "Engineer, AI/ML", "Supply Chain Engineer", "Aircraft Engineer"];
    const ads = titles.map((title, i) => ad({ id: `arbeitnow:a${i}`, title }));
    expect(matchAds(ads, q({ title: "AI Engineer" })).map((a) => a.title)).toEqual(titles.slice(0, 2));
  });

  it("AI và KI là một, cả hai chiều", () => {
    const ads = [ad({ title: "KI-Engineer (m/w/d)" }), ad({ id: "arbeitnow:a2", title: "AI Engineer" })];
    expect(matchAds(ads, q({ title: "AI Engineer" }))).toHaveLength(2);
    expect(matchAds(ads, q({ title: "KI Engineer" }))).toHaveLength(2);
  });

  it("Engineering và Engineer là một, cả hai chiều", () => {
    const ads = [ad({ title: "AI Engineer" }), ad({ id: "arbeitnow:a2", title: "Head of AI Engineering" })];
    expect(matchAds(ads, q({ title: "AI Engineering" }))).toHaveLength(2);
    expect(matchAds(ads, q({ title: "AI Engineer" }))).toHaveLength(2);
  });
});

describe("tin trùng giữa Arbeitnow và trang công ty", () => {
  const find = (ads: JobAd[]) => matchAds(ads, { title: "Engineer", region: "", remoteOnly: false }).map((a) => a.id);
  const own = ad({ id: "company:greenhouse.celonis.1", source: "company", company: "Celonis", title: "AI Engineer (m/f/d)", url: "https://job-boards.greenhouse.io/celonis/jobs/1" });

  it("cùng công ty, cùng chức danh: giữ bản của công ty, dù tên pháp nhân hay cách viết khác", () => {
    expect(find([ad({ id: "arbeitnow:x", company: "Celonis SE", title: "KI Engineer (m/w/d)" }), own])).toEqual([own.id]);
  });
  it("khác công ty hay khác chức danh thì giữ cả hai", () => {
    expect(find([ad({ id: "arbeitnow:x", company: "Celo", title: "AI Engineer" }), ad({ id: "arbeitnow:y", company: "Celonis", title: "Data Engineer" }), own])).toHaveLength(3);
  });
  it("hai tin Arbeitnow giống nhau thì không đụng, và tin công ty ở hai thành phố đều còn", () => {
    expect(find([ad({ id: "arbeitnow:x", title: "AI Engineer" }), ad({ id: "arbeitnow:y", title: "AI Engineer" })])).toHaveLength(2);
    expect(find([own, { ...own, id: "company:greenhouse.celonis.2" }])).toHaveLength(2);
  });
});
