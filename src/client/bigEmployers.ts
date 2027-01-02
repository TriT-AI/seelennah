// Hãng lớn mà ta không đọc tin được (SAP cấm trích dữ liệu tự động, hãng khác không có đường đọc công khai): chỉ mở trang tìm của họ trong
// trình duyệt của người dùng, chức danh điền sẵn. Không có lệnh gọi nào từ app hay server: chưa bấm thì hãng không biết gì.

const q = (base: string) => (title: string) => base + encodeURIComponent(title);

/** `search` vắng khi chưa biết cách điền sẵn chức danh: mở trang đầu. */
export const BIG_EMPLOYERS: ReadonlyArray<{ name: string; home: string; search?: (title: string) => string }> = [
  { name: "SAP", home: "https://jobs.sap.com", search: q("https://jobs.sap.com/en/jobs/?search=") },
  { name: "Siemens", home: "https://jobs.siemens.com", search: q("https://jobs.siemens.com/en_US/externaljobs/SearchJobs/") },
  { name: "BMW", home: "https://jobs.bmwgroup.com", search: q("https://jobs.bmwgroup.com/search/?q=") },
  { name: "Mercedes-Benz", home: "https://jobs.mercedes-benz.com" },
  { name: "Porsche", home: "https://jobs.porsche.com" },
  { name: "Volkswagen", home: "https://jobs.volkswagen-group.com", search: q("https://jobs.volkswagen-group.com/search/?q=") },
  { name: "Infineon", home: "https://jobs.infineon.com", search: q("https://jobs.infineon.com/careers?query=") },
  { name: "Telekom", home: "https://telekom-growthhub.eightfold.ai", search: q("https://telekom-growthhub.eightfold.ai/careers?domain=telekom-growthhub.com&query=") },
  { name: "ZEISS", home: "https://zeissgroup.wd3.myworkdayjobs.com", search: q("https://zeissgroup.wd3.myworkdayjobs.com/External?q=") },
  { name: "ZF", home: "https://jobs.zf.com", search: q("https://jobs.zf.com/search/?q=") },
  { name: "Siemens Healthineers", home: "https://careers.siemens-healthineers.com", search: q("https://careers.siemens-healthineers.com/global/en/search-results?keywords=") },
  { name: "DATEV", home: "https://datev.wd3.myworkdayjobs.com", search: q("https://datev.wd3.myworkdayjobs.com/de-DE/Datev_Careers?q=") },
];

export const employerLink = ({ home, search }: (typeof BIG_EMPLOYERS)[number], title: string): string => search?.(title.trim()) ?? `${home}/`;
