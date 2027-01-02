import { normalise } from "../../jobs/search";

// Tin ở Đức hay không, đoán từ chữ địa điểm. Mỗi hệ thống tuyển dụng ghi một kiểu ("Berlin", "Munich, Germany", "Remote - Europe"), nên
// đây là phỏng đoán: thành phố Đức nhỏ không có trong danh sách thì bị bỏ sót, trừ khi tin có ghi nước.
// Viết trên chữ đã `normalise` (bỏ dấu, chữ thường, "munich" thành "munchen").

const word = (names: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${names})(?![\\p{L}\\p{N}])`, "u");

const GERMANY = word("deutschland|german|bundesweit|dach");
const CITIES = word([
  "berlin|hamburg|munchen|koln|frankfurt|stuttgart|dusseldorf|leipzig|dortmund|essen|bremen|dresden|hannover|nurnberg|duisburg|bochum",
  "wuppertal|bielefeld|bonn|munster|muenster|mannheim|karlsruhe|augsburg|wiesbaden|monchengladbach|gelsenkirchen|aachen|braunschweig|kiel",
  "chemnitz|magdeburg|freiburg|krefeld|mainz|lubeck|erfurt|oberhausen|rostock|kassel|hagen|potsdam|saarbrucken|ludwigshafen|oldenburg",
  "osnabruck|leverkusen|heidelberg|darmstadt|solingen|regensburg|paderborn|ingolstadt|wurzburg|ulm|wolfsburg|heilbronn|pforzheim|gottingen",
  "reutlingen|koblenz|erlangen|jena|trier|siegen|hildesheim|tubingen|konstanz|friedrichshafen|garching|ottobrunn|gilching|unterfohring",
  "ismaning|walldorf|boblingen|sindelfingen|ludwigsburg|esslingen|metzingen|kaiserslautern|passau|rosenheim|kempten|immenstadt|bayreuth",
].join("|"));
const ABROAD = word([
  "austria|osterreich|wien|vienna|graz|linz|salzburg|innsbruck|switzerland|schweiz|suisse|zurich|zuerich|bern|basel|lausanne|geneva|genf|zug",
  "uk|united kingdom|england|london|manchester|cambridge|oxford|bristol|edinburgh|ireland|dublin|france|frankreich|paris|lyon|toulouse|lille|bordeaux",
  "spain|spanien|espana|madrid|barcelona|valencia|malaga|portugal|lisbon|lissabon|lisboa|porto|braga|italy|italien|milan|milano|rome|roma|turin|torino",
  "netherlands|niederlande|amsterdam|rotterdam|eindhoven|utrecht|belgium|belgien|brussels|luxembourg|luxemburg|denmark|danemark|copenhagen|kopenhagen",
  "sweden|schweden|stockholm|gothenburg|norway|norwegen|oslo|finland|finnland|helsinki|estonia|estland|tallinn|latvia|riga|lithuania|vilnius",
  "poland|polen|warsaw|warschau|warszawa|krakow|krakau|wroclaw|breslau|poznan|gdansk|czechia|czech republic|tschechien|prague|prag|brno|slovakia|bratislava",
  "hungary|ungarn|budapest|romania|rumanien|bucharest|cluj|bulgaria|bulgarien|sofia|serbia|belgrade|croatia|kroatien|zagreb|slovenia|ljubljana|greece|athens",
  "turkey|turkiye|istanbul|cyprus|limassol|ukraine|kyiv|armenia|yerevan|israel|tel aviv|usa|us|united states|new york|san francisco|boston|austin|chicago|seattle",
  "canada|toronto|montreal|vancouver|brazil|brasil|sao paulo|mexico|india|bangalore|bengaluru|pune|hyderabad|mumbai|singapore|japan|tokyo|china|shanghai|shenzhen|beijing",
  "korea|seoul|australia|sydney|melbourne|dubai|uae|abu dhabi|saudi arabia|riyadh|egypt|cairo|vietnam|philippines|manila|south africa|cape town",
].join("|"));
const EUROPE = word("europe|europa|eu|emea");
const REMOTE = word("remote|home ?office");

/**
 * Các nơi ở Đức của một tin (chữ gốc, bỏ trùng), hay `null` khi tin không ở Đức.
 * - Có tên nước Đức hay thành phố Đức: nhận. "Từ xa, toàn châu Âu" cũng nhận, trừ khi có nêu một nước khác ("Remote (Spain - EU)").
 * - `local`: nguồn mà mặc định là công ty Đức (Personio hay chỉ ghi "Zentrale" hay tên một thị trấn): nhận cả nơi lạ, chỉ bỏ nơi rõ ràng ở nước khác.
 */
export function germanPlaces(places: ReadonlyArray<{ text: string; country?: string }>, local: boolean): string[] | null {
  const out = new Set<string>();
  let blank = true;
  for (const { text, country = "" } of places) {
    if (text.trim() === "" && country === "") continue;
    blank = false;
    const code = country.trim().toUpperCase();
    const place = normalise(text.slice(0, 200));
    const named = code === "DE" || code === "DEU" || GERMANY.test(normalise(country.slice(0, 60))) || GERMANY.test(place) || CITIES.test(place);
    const abroad = ABROAD.test(place);
    const everywhere = REMOTE.test(place) && EUROPE.test(place) && !abroad;
    if (named || everywhere || (local && !abroad)) out.add(text.trim() || "Deutschland");
  }
  if (out.size > 0) return [...out];
  return blank && local ? [] : null;
}
