// Danh sách công ty IT/tech có tuyển ở Đức mà ta đọc tin thẳng từ hệ thống tuyển dụng của họ. Thuần dữ liệu: thêm, bớt công ty là sửa file này.
//
// Chỉ bốn hệ thống có đường đọc công khai, có tài liệu, không cần key: Greenhouse (Job Board API), Ashby (Job Postings API),
// Lever (Postings API), Personio (feed XML của trang tuyển dụng). SmartRecruiters (Scalable Capital, Delivery Hero, sennder...)
// KHÔNG có ở đây vì tài liệu Posting API của họ đòi key. Công ty tự dựng trang (SAP, Siemens, BMW...) cũng không: không crawl HTML.
//
// Mã bảng tin đối chiếu với sổ "Employer registry" của career-ops (github.com/career-ops-hq/career-ops, CC BY 4.0), ngày 2027-01-02.
// Công ty đổi hệ thống thì bảng cũ trả 404: công ty đó chỉ vắng mặt, không làm hỏng công ty khác.

export type Ats = "greenhouse" | "ashby" | "lever" | "personio";
/** `region`: Greenhouse và Lever có máy chủ EU riêng; Personio có đuôi `.de` (mặc định) và `.com`. */
export type Company = { ats: Ats; name: string; board: string; region?: "eu" | "com" };

const LIST: Record<Ats, ReadonlyArray<readonly [name: string, board: string, region?: "eu" | "com"]>> = {
  greenhouse: [
    ["Celonis", "celonis"], ["N26", "n26"], ["Helsing", "helsing"], ["HelloFresh", "hellofresh"], ["Trade Republic", "traderepublicbank"],
    ["SumUp", "sumup"], ["Raisin", "raisin", "eu"], ["Contentful", "contentful"], ["commercetools", "commercetools"], ["Flix", "flix"],
    ["trivago", "trivago"], ["Scout24", "scout24"], ["AutoScout24", "autoscout24"], ["Staffbase", "staffbase"], ["IDnow", "idnow", "eu"],
    ["Solaris", "solarisbank"], ["Isar Aerospace", "isaraerospace", "eu"], ["Rocket Factory Augsburg", "rocketfactoryaugsburgag", "eu"],
    ["Agile Robots", "agilerobotsse", "eu"], ["NavVis", "navvis", "eu"], ["KINEXON", "kinexon"], ["KONUX", "konux"],
    ["AnyDesk", "anydesk", "eu"], ["IONOS", "ionos", "eu"], ["think-cell", "think-cell", "eu"], ["SimScale", "simscale"],
    ["Storyblok", "storyblok"], ["Superchat", "superchat", "eu"], ["MOIA", "moia", "eu"], ["Freenow", "freenow"],
    ["Urban Sports Club", "usc"], ["Wooga", "wooga"], ["Marvel Fusion", "marvelfusion", "eu"], ["Terra Quantum", "terraquantum", "eu"],
    ["constellr", "constellrgmbh"], ["Auterion", "auterion"], ["ARX Robotics", "arxroboticsgmbh", "eu"],
    ["DKB Code Factory", "dkbcodefactory"], ["DigitalService des Bundes", "digitalservice", "eu"], ["emnify", "emnify"],
    ["Apaleo", "apaleo"], ["Appinio", "appinio", "eu"], ["Buynomics", "buynomics", "eu"], ["JetBrains", "jetbrains", "eu"],
    ["Intrinsic", "intrinsicrobotics"], ["mindsquare", "mindsquareag", "eu"], ["Lucanet Group", "lucanetgroup"], ["Moonfare", "moonfare"],
    ["Grover", "grover"], ["CarOnSale", "caronsale", "eu"], ["Xometry Europe", "xometryeurope"],
    ["Orcrist Technologies", "orcristtechnologies"], ["enmacc", "enmacc", "eu"], ["SPARETECH", "sparetech", "eu"],
    ["Kayzen", "kayzen", "eu"], ["Atolls", "atolls"], ["Capgemini Invent", "capgeminideutschlandgmbh", "eu"], ["Xebia", "xebiadach"],
    ["Tensordyne", "tensordyne"],
  ],
  ashby: [
    ["Aleph Alpha", "AlephAlpha"], ["DeepL", "DeepL"], ["Black Forest Labs", "black-forest-labs"], ["n8n", "n8n"], ["Langdock", "langdock"],
    ["Parloa", "parloa"], ["deepset", "deepsetai"], ["Qdrant", "qdrant.tech"], ["Camunda", "camunda"], ["EGYM", "egym"],
    ["Babbel", "babbel"], ["Doctolib", "doctolib"], ["GetYourGuide", "getyourguide"], ["NEURA Robotics", "neura-robotics-gmbh"],
    ["RobCo", "robco"], ["Sereact", "sereact"], ["Proxima Fusion", "proxima-fusion"],
    ["The Exploration Company", "the-exploration-company"], ["Orbem", "orbem"], ["SoSafe", "sosafe"], ["HiveMQ", "hivemq"],
    ["Dash0", "dash0"], ["Codesphere", "codesphere"], ["NetBird", "netbird"], ["Tacto", "tacto"], ["Taktile", "taktile"],
    ["Upvest", "upvest"], ["Moss", "moss"], ["Pliant", "pliant"], ["Billie", "billie"], ["Taxfix", "taxfix.com"], ["Enpal", "enpal"],
    ["Ostrom", "Ostrom"], ["Zenjob", "zenjob"], ["Statista", "statista"], ["Holidu", "Holidu"], ["Tourlane", "tourlane"],
    ["Uberall", "Uberall"], ["DataGuard", "dataguard"], ["Kertos", "kertos"], ["Secfix", "secfix"], ["plancraft", "plancraft"],
    ["remberg", "remberg"], ["Hawk", "hawk"], ["Luminovo", "Luminovo"], ["Cosuno", "cosuno"], ["adjoe", "adjoe"],
    ["Knowunity", "knowunity"], ["Peec AI", "Peec"], ["telli", "telli"], ["voize", "voize"], ["trawa", "trawa"], ["Reonic", "reonic"],
    ["QuantumDiamonds", "quantumdiamonds"], ["Black Semiconductor", "blacksemiconductor"], ["CuspAI", "cuspai"], ["Mirelo AI", "mirelo"],
    ["Rivian and Volkswagen Group Technologies", "rivianvw.tech"], ["Lio", "lio"], ["lemon.markets", "lemon-markets"], ["re:cap", "re-cap"],
    ["VÆRIDION", "vaeridion"], ["ZEAL Network", "zeal-network"], ["Thoughtworks", "thoughtworks"], ["Nelly", "nelly"],
    ["Avelios Medical", "avelios-medical"], ["Wemolo", "wemolo"], ["Munich Electrification", "munich-electrification"],
    ["Lyceum", "lyceum"], ["Qontext", "qontext"], ["Mindpeak", "mindpeak"],
  ],
  lever: [
    ["freiheit.com technologies", "freiheit-2"], ["InnoGames", "innogames", "eu"], ["Crytek", "crytek"],
    ["Impossible Cloud", "impossiblecloud"], ["MARKT-PILOT", "markt-pilot", "eu"], ["Unzer", "unzer", "eu"], ["Skaylink", "skaylink", "eu"],
    ["Xentral", "xentral", "eu"], ["vivenu", "vivenu"], ["FINN", "finn"], ["JustWatch", "justwatch"], ["Netlight", "netlight"],
  ],
  personio: [
    ["codecentric", "codecentric"], ["XITASO", "xitaso"], ["QAware", "qaware"], ["TNG Technology Consulting", "tngtech"],
    ["TWAICE", "twaice"], ["Magazino", "magazino"], ["Wandelbots", "wandelbots"], ["Idealworks", "idealworks"], ["IONITY", "ionity-gmbh"],
    ["Merantix Momentum", "merantix-momentum"], ["appliedAI", "appliedai"], ["paretos", "paretos-gmbh", "com"], ["One Data", "one-data"],
    ["COMPREDICT", "compredict"], ["gridX", "gridx"], ["CLARK", "clark"], ["Aily Labs", "ailylabs", "com"], ["Apheris", "apheris"],
    ["Climedo", "climedo"], ["casavi", "casavi"], ["finway", "finway"], ["Gini", "gini"], ["Hypatos", "hypatos-gmbh"], ["Jedox", "jedox"],
    ["Comma Soft", "comma-soft"], ["itemis", "itemis"], ["Open-Xchange", "open-xchange-gmbh"], ["Myra Security", "myra"],
    ["SysEleven", "syseleven", "com"], ["Univention", "univention"], ["weclapp", "weclapp"], ["planqc", "planqc-gmbh"],
    ["Kipu Quantum", "kipu-quantum"], ["NVision Quantum Technologies", "nvision-quantum-technologies", "com"], ["Mynaric", "mynaric"],
    ["Reflex Aerospace", "reflex-aerospace-gmbh", "com"], ["OKAPI:Orbits", "okapiorbits"], ["Synapticon", "synapticon"],
    ["NODE Robotics", "node-robotics-gmbh", "com"], ["prenode", "prenode"], ["Workist", "workist-gmbh"], ["Risk.Ident", "riskident"],
    ["BettercallPaul", "bettercallpaul"], ["Audi Business Innovation", "audi-business-innovation-gmbh"],
    ["IPG Automotive", "ipg-automotive-gmbh"], ["OpenSynergy", "opensynergy"], ["Matrix42", "matrix42", "com"], ["Scalefree", "scalefree"],
    ["Noxtua", "noxtua", "com"], ["Vivid", "vivid"], ["Bigpoint", "bigpoint"], ["UnternehmerTUM", "unternehmertum"],
    ["DocuWare", "docuware"], ["GBTEC Software", "gbtec"], ["Dataciders", "dataciders"], ["taod Consulting", "taod", "com"],
    ["anacision", "anacision"], ["JAAI Group", "justaddai", "com"], ["ImFusion", "imfusion", "com"], ["Spanflug Technologies", "spanflug"],
    ["Laserhub", "laserhub-gmbh", "com"], ["LiveEO", "liveeo-gmbh", "com"], ["fruitcore robotics", "fruitcore-robotics-gmbh"],
    ["driveblocks", "driveblocks"], ["Baqend", "baqend", "com"], ["adorsys", "adorsys"], ["AraCom", "aracom", "com"],
    ["Outdooractive", "outdooractive"],
  ],
};

export const COMPANIES: readonly Company[] = (Object.keys(LIST) as Ats[]).flatMap((ats) =>
  LIST[ats].map(([name, board, region]) => ({ ats, name, board, ...(region && { region }) })));

const personioHost = ({ board, region }: Company): string => `${board}.jobs.personio.${region === "com" ? "com" : "de"}`;

/** Địa chỉ đọc tin của một công ty. Dựng từ hằng số, không bao giờ từ dữ liệu. */
export function feedUrl(company: Company): string {
  const { ats, board, region } = company;
  if (ats === "greenhouse") return `https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`;
  if (ats === "ashby") return `https://api.ashbyhq.com/posting-api/job-board/${board}`;
  if (ats === "lever") return `https://api${region === "eu" ? ".eu" : ""}.lever.co/v0/postings/${board}?mode=json`;
  return `https://${personioHost(company)}/xml`;
}

/** Trang của một tin. `id` phải đã qua kiểm khuôn: link do ta dựng, không lấy link nằm trong tin. */
export function jobUrl(company: Company, id: string): string {
  const { ats, board, region } = company;
  const eu = region === "eu" ? ".eu" : "";
  if (ats === "greenhouse") return `https://job-boards${eu}.greenhouse.io/${board}/jobs/${id}`;
  if (ats === "ashby") return `https://jobs.ashbyhq.com/${board}/${id}`;
  if (ats === "lever") return `https://jobs${eu}.lever.co/${board}/${id}`;
  return `https://${personioHost(company)}/job/${id}`;
}

/** Mọi địa chỉ được phép gọi của nguồn này: khớp nguyên chuỗi, nên thêm công ty không nới gì khác. */
export const COMPANY_FEEDS: ReadonlySet<string> = new Set(COMPANIES.map(feedUrl));

/**
 * Số nhóm. Mỗi nhóm là một khóa đệm và được tải trong MỘT lượt gọi Durable Object: gói miễn phí cho 50 lệnh gọi ra ngoài mỗi lượt,
 * mà một lượt còn cần khoảng 9 lệnh D1. Chia xen kẽ để công ty lớn không dồn vào một nhóm.
 */
export const COMPANY_GROUPS = 6;
export const companiesOf = (group: number): Company[] => COMPANIES.filter((_, i) => i % COMPANY_GROUPS === group);
