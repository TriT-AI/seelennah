import { parseLessons } from "../parse";
import type { Deck } from "../types";

// Mỗi dòng: mã | từ | số nhiều | nghĩa | ví dụ | nghĩa ví dụ. Không đổi mã: tiến độ của người học gắn với nó.
export const deck: Deck = {
  title: "tiếng Đức",
  speech: "de-DE",
  articles: ["der", "die", "das"],
  lessons: parseLessons("de", ["der", "die", "das"], `
# begruessung | Chào hỏi
hallo | hallo |  | xin chào | Hallo Mai, schön dich zu sehen! | Chào Mai, vui được gặp bạn!
guten-morgen | Guten Morgen |  | chào buổi sáng | Guten Morgen, mein Schatz. | Chào buổi sáng, anh/em yêu.
guten-tag | Guten Tag |  | xin chào (ban ngày, lịch sự) | Guten Tag, ich möchte zu Frau Wolf. | Xin chào, tôi muốn gặp cô Wolf.
guten-abend | Guten Abend |  | chào buổi tối | Guten Abend, ist hier noch frei? | Chào buổi tối, chỗ này còn trống không?
gute-nacht | Gute Nacht |  | chúc ngủ ngon | Gute Nacht, schlaf gut! | Chúc ngủ ngon nhé!
tschues | tschüs |  | tạm biệt (thân mật) | Tschüs, bis morgen! | Tạm biệt, mai gặp nhé!
auf-wiedersehen | Auf Wiedersehen |  | tạm biệt (lịch sự) | Auf Wiedersehen, Herr Lang. | Tạm biệt ông Lang.
auf-wiederhoeren | Auf Wiederhören |  | tạm biệt (qua điện thoại) | Danke für den Anruf. Auf Wiederhören! | Cảm ơn đã gọi. Tạm biệt!
willkommen | willkommen |  | chào mừng | Willkommen in unserer Stadt! | Chào mừng đến thành phố của chúng tôi!
danke | danke |  | cảm ơn | Danke, das ist lieb von dir. | Cảm ơn, bạn tốt quá.
vielen-dank | Vielen Dank |  | cảm ơn nhiều | Vielen Dank für die Blumen! | Cảm ơn nhiều vì bó hoa!
bitte | bitte |  | làm ơn; không có gì | Einen Kaffee, bitte. | Làm ơn cho một cà phê.
wie-bitte | Wie bitte? |  | bạn nói gì cơ? | Wie bitte? Ich verstehe dich nicht. | Gì cơ? Mình không hiểu bạn nói.
ja | ja |  | có, vâng | Ja, das stimmt. | Vâng, đúng vậy.
nein | nein |  | không | Nein, ich heiße nicht Anna. | Không, tôi không tên là Anna.
ich | ich |  | tôi, mình | Ich bin neu hier. | Tôi mới đến đây.
du | du |  | bạn (thân mật) | Bist du aus Vietnam? | Bạn đến từ Việt Nam à?
sie-formal | Sie |  | ông, bà, anh, chị (lịch sự) | Lernen Sie schon lange Deutsch? | Anh/chị học tiếng Đức lâu chưa?
heissen | heißen |  | tên là | Meine Katze heißt Momo. | Con mèo của tôi tên là Momo.
kommen | kommen |  | đến | Linh kommt aus Hanoi. | Linh đến từ Hà Nội.
sprechen | sprechen |  | nói | Sprichst du Vietnamesisch? | Bạn nói tiếng Việt được không?
sein | sein |  | là, thì, ở | Wir sind zu Hause. | Chúng tôi ở nhà.
wer | wer |  | ai | Wer ist die Frau dort? | Người phụ nữ kia là ai?
wie | wie |  | như thế nào | Wie ist dein Name? | Tên bạn là gì?
was | was |  | cái gì | Was möchtest du heute machen? | Hôm nay bạn muốn làm gì?
woher | woher |  | từ đâu | Woher kommt der Kaffee? | Cà phê này từ đâu đến?
aus | aus |  | từ, đến từ | Der Wein ist aus Italien. | Rượu vang này từ Ý.
und | und |  | và | Du und ich, wir sind ein Team. | Bạn và mình là một đội.
auch | auch |  | cũng | Ich komme auch aus Asien. | Tôi cũng đến từ châu Á.
ein-bisschen | ein bisschen |  | một chút | Ich bin ein bisschen nervös. | Tôi hơi hồi hộp một chút.
interessant | interessant |  | thú vị | Das Buch ist sehr interessant. | Quyển sách này rất thú vị.
toll | toll |  | tuyệt | Deine Idee ist toll! | Ý của bạn tuyệt đấy!
buchstabieren | buchstabieren |  | đánh vần | Können Sie das buchstabieren? | Anh/chị đánh vần giúp được không?
schreiben | schreiben |  | viết | Ich schreibe dir später. | Lát nữa mình nhắn bạn.
name | der Name | Namen | tên | Dein Name ist sehr schön. | Tên bạn đẹp quá.
vorname | der Vorname | Vornamen | tên gọi | Mein Vorname ist kurz. | Tên gọi của tôi ngắn.
familienname | der Familienname | Familiennamen | họ | Nguyen ist mein Familienname. | Nguyễn là họ của tôi.
herr | der Herr | Herren | ông, quý ông | Der Herr dort ist mein Lehrer. | Ông kia là thầy giáo của tôi.
frau | die Frau | Frauen | bà, phụ nữ, vợ | Die Frau arbeitet hier. | Người phụ nữ ấy làm việc ở đây.
kind | das Kind | Kinder | đứa trẻ, con | Das Kind ist vier Jahre alt. | Đứa bé bốn tuổi.
land | das Land | Länder | đất nước | Vietnam ist ein schönes Land. | Việt Nam là một đất nước đẹp.
stadt | die Stadt | Städte | thành phố | Die Stadt ist sehr alt. | Thành phố này rất cổ.
strasse | die Straße | Straßen | đường phố | Die Straße ist lang. | Con đường này dài.
adresse | die Adresse | Adressen | địa chỉ | Wie ist deine neue Adresse? | Địa chỉ mới của bạn là gì?
sprache | die Sprache | Sprachen | ngôn ngữ | Deutsch ist eine schwere Sprache. | Tiếng Đức là một ngôn ngữ khó.
buchstabe | der Buchstabe | Buchstaben | chữ cái | Das Wort hat fünf Buchstaben. | Từ này có năm chữ cái.
telefon | das Telefon | Telefone | điện thoại | Das Telefon ist kaputt. | Điện thoại bị hỏng.
e-mail | die E-Mail | E-Mails | thư điện tử | Ich schreibe eine E-Mail. | Tôi viết một email.
kurs | der Kurs | Kurse | khóa học | Der Kurs macht Spaß. | Khóa học vui.
firma | die Firma | Firmen | công ty | Die Firma ist in Köln. | Công ty ở Köln.
# familie | Gia đình
familie | die Familie | Familien | gia đình | Meine Familie ist groß. | Gia đình tôi đông người.
eltern | die Eltern | nur Plural | bố mẹ | Meine Eltern leben in Hue. | Bố mẹ tôi sống ở Huế.
vater | der Vater | Väter | bố, cha | Mein Vater kocht sehr gut. | Bố tôi nấu ăn rất ngon.
mutter | die Mutter | Mütter | mẹ | Meine Mutter ist Ärztin. | Mẹ tôi là bác sĩ.
bruder | der Bruder | Brüder | anh trai, em trai | Mein Bruder ist noch klein. | Em trai tôi còn bé.
schwester | die Schwester | Schwestern | chị gái, em gái | Meine Schwester studiert in Berlin. | Chị gái tôi học đại học ở Berlin.
geschwister | die Geschwister | nur Plural | anh chị em | Meine Geschwister streiten immer. | Anh chị em tôi lúc nào cũng cãi nhau.
sohn | der Sohn | Söhne | con trai | Ihr Sohn ist drei Jahre alt. | Con trai cô ấy ba tuổi.
tochter | die Tochter | Töchter | con gái | Seine Tochter heißt Emma. | Con gái anh ấy tên là Emma.
grosseltern | die Großeltern | nur Plural | ông bà | Meine Großeltern sind schon alt. | Ông bà tôi đã già.
opa | der Opa | Opas | ông | Mein Opa erzählt gern. | Ông tôi thích kể chuyện.
oma | die Oma | Omas | bà | Meine Oma wohnt allein. | Bà tôi sống một mình.
enkel | der Enkel | Enkel | cháu trai (của ông bà) | Der Enkel besucht seine Oma. | Đứa cháu đến thăm bà.
enkelin | die Enkelin | Enkelinnen | cháu gái (của ông bà) | Die Enkelin heißt Mia. | Cô cháu gái tên là Mia.
mann | der Mann | Männer | đàn ông, chồng | Der Mann liest ein Buch. | Người đàn ông đọc sách.
ehemann | der Ehemann | Ehemänner | chồng | Mein Ehemann kommt aus Spanien. | Chồng tôi đến từ Tây Ban Nha.
ehefrau | die Ehefrau | Ehefrauen | vợ | Seine Ehefrau ist Lehrerin. | Vợ anh ấy là giáo viên.
freund | der Freund | Freunde | bạn trai, bạn (nam) | Mein Freund lernt auch Deutsch. | Bạn trai tôi cũng học tiếng Đức.
freundin | die Freundin | Freundinnen | bạn gái, bạn (nữ) | Meine Freundin ist lustig. | Bạn gái tôi vui tính.
er | er |  | anh ấy | Er trinkt Tee. | Anh ấy uống trà.
sie | sie |  | cô ấy; họ | Sie lacht sehr viel. | Cô ấy cười rất nhiều.
wir | wir |  | chúng ta, chúng tôi | Wir lernen zusammen. | Chúng ta học cùng nhau.
ihr | ihr |  | các bạn | Seid ihr müde? | Các bạn mệt à?
mein | mein |  | của tôi | Das ist mein Platz. | Đây là chỗ của tôi.
dein | dein |  | của bạn | Ist das dein Schlüssel? | Đây là chìa khóa của bạn à?
leben | leben |  | sống | Viele Vietnamesen leben in Berlin. | Nhiều người Việt sống ở Berlin.
wohnen | wohnen |  | ở, cư trú | Wir wohnen im Zentrum. | Chúng tôi ở trung tâm.
lernen | lernen |  | học | Ich lerne jeden Tag zehn Wörter. | Mỗi ngày tôi học mười từ.
haben | haben |  | có | Wir haben eine Katze. | Chúng tôi có một con mèo.
wo | wo |  | ở đâu | Wo ist mein Handy? | Điện thoại của tôi đâu rồi?
in | in |  | ở, trong | Das Café ist in Hamburg. | Quán cà phê ấy ở Hamburg.
jetzt | jetzt |  | bây giờ | Ich muss jetzt gehen. | Bây giờ tôi phải đi.
zusammen | zusammen |  | cùng nhau | Essen wir zusammen? | Mình ăn cùng nhau nhé?
gut | gut |  | tốt, khỏe | Mir geht es heute gut. | Hôm nay tôi khỏe.
sehr | sehr |  | rất | Ich vermisse dich sehr. | Mình rất nhớ bạn.
es-geht | Es geht. |  | Cũng tạm. | Wie war der Tag? – Es geht. | Hôm nay thế nào? – Cũng tạm.
verheiratet | verheiratet |  | đã kết hôn | Sie sind seit zehn Jahren verheiratet. | Họ kết hôn mười năm rồi.
ledig | ledig |  | độc thân | Mein Onkel ist ledig. | Chú tôi còn độc thân.
geschieden | geschieden |  | đã ly hôn | Ist Frau Beck geschieden? | Cô Beck đã ly hôn à?
geboren | geboren |  | được sinh ra | Ich bin in Da Nang geboren. | Tôi sinh ra ở Đà Nẵng.
falsch | falsch |  | sai | Die Antwort ist falsch. | Câu trả lời này sai.
richtig | richtig |  | đúng | Alles ist richtig! | Đúng hết rồi!
zahl | die Zahl | Zahlen | con số | Sieben ist meine Lieblingszahl. | Số bảy là số tôi thích nhất.
nummer | die Nummer | Nummern | số (điện thoại, nhà) | Hast du meine Nummer? | Bạn có số của mình không?
jahr | das Jahr | Jahre | năm | Ein Jahr hat zwölf Monate. | Một năm có mười hai tháng.
alter | das Alter | Alter | tuổi | In dem Alter war ich noch Schüler. | Ở tuổi đó tôi còn là học sinh.
wohnort | der Wohnort | Wohnorte | nơi ở | Mein Wohnort ist Dresden. | Nơi ở của tôi là Dresden.
hauptstadt | die Hauptstadt | Hauptstädte | thủ đô | Hanoi ist die Hauptstadt von Vietnam. | Hà Nội là thủ đô của Việt Nam.
park | der Park | Parks | công viên | Wir laufen im Park. | Chúng tôi chạy bộ trong công viên.
pause | die Pause | Pausen | giờ nghỉ | Nach der Pause lernen wir weiter. | Nghỉ xong mình học tiếp.
# einkaufen | Mua đồ
lebensmittel | das Lebensmittel | Lebensmittel | thực phẩm | Lebensmittel sind hier teuer. | Thực phẩm ở đây đắt.
brot | das Brot | Brote | bánh mì | Ich esse gern Brot mit Butter. | Tôi thích ăn bánh mì với bơ.
broetchen | das Brötchen | Brötchen | bánh mì nhỏ | Die Brötchen sind noch warm. | Bánh mì còn nóng.
butter | die Butter |  | bơ | Die Butter ist im Kühlschrank. | Bơ ở trong tủ lạnh.
kaese | der Käse |  | phô mai | Der Käse kommt aus Holland. | Phô mai này từ Hà Lan.
wurst | die Wurst | Würste | xúc xích, giò | Die Wurst schmeckt gut. | Xúc xích này ngon.
ei | das Ei | Eier | trứng | Möchtest du ein Ei? | Bạn muốn một quả trứng không?
milch | die Milch |  | sữa | Ist die Milch noch gut? | Sữa còn dùng được không?
joghurt | der Joghurt | Joghurts | sữa chua | Ich esse Joghurt mit Honig. | Tôi ăn sữa chua với mật ong.
sahne | die Sahne |  | kem tươi | Kaffee mit Sahne, bitte. | Cho tôi cà phê với kem.
fleisch | das Fleisch |  | thịt | Das Fleisch ist noch roh. | Thịt còn sống.
fisch | der Fisch | Fische | cá | Der Fisch ist ganz frisch. | Cá rất tươi.
reis | der Reis |  | gạo, cơm | Reis esse ich jeden Tag. | Ngày nào tôi cũng ăn cơm.
kartoffel | die Kartoffel | Kartoffeln | khoai tây | Die Kartoffeln sind noch hart. | Khoai tây còn cứng.
gemuese | das Gemüse |  | rau củ | Gemüse ist gesund. | Rau củ tốt cho sức khỏe.
tomate | die Tomate | Tomaten | cà chua | Die Tomate ist rot. | Quả cà chua màu đỏ.
zwiebel | die Zwiebel | Zwiebeln | hành tây | Ich schneide eine Zwiebel. | Tôi cắt một củ hành.
obst | das Obst |  | trái cây | In Vietnam gibt es viel Obst. | Việt Nam có nhiều trái cây.
apfel | der Apfel | Äpfel | quả táo | Der Apfel ist süß. | Quả táo này ngọt.
banane | die Banane | Bananen | quả chuối | Die Banane ist noch grün. | Quả chuối còn xanh.
birne | die Birne | Birnen | quả lê | Ich möchte eine Birne. | Tôi muốn một quả lê.
orange | die Orange | Orangen | quả cam | Die Orange kommt aus Spanien. | Quả cam này từ Tây Ban Nha.
kuchen | der Kuchen | Kuchen | bánh ngọt | Oma backt einen Kuchen. | Bà nướng một cái bánh.
schokolade | die Schokolade | Schokoladen | sô-cô-la | Schokolade macht glücklich. | Sô-cô-la làm ta vui.
wasser | das Wasser |  | nước | Ein Glas Wasser, bitte. | Cho tôi một cốc nước.
saft | der Saft | Säfte | nước ép | Der Saft ist kalt. | Nước ép lạnh.
kaffee | der Kaffee | Kaffees | cà phê | Der Kaffee ist zu stark. | Cà phê đậm quá.
tee | der Tee | Tees | trà | Trinkst du Tee mit Zucker? | Bạn uống trà có đường không?
salz | das Salz |  | muối | Die Suppe braucht Salz. | Món súp cần thêm muối.
pfeffer | der Pfeffer |  | hạt tiêu | Nimmst du Pfeffer? | Bạn dùng hạt tiêu không?
zucker | der Zucker |  | đường | Zucker ist nicht gesund. | Đường không tốt cho sức khỏe.
supermarkt | der Supermarkt | Supermärkte | siêu thị | Der Supermarkt ist um die Ecke. | Siêu thị ở ngay góc đường.
laden | der Laden | Läden | cửa hàng | Der Laden ist sonntags zu. | Chủ nhật cửa hàng đóng cửa.
baeckerei | die Bäckerei | Bäckereien | tiệm bánh mì | Die Bäckerei öffnet um sechs. | Tiệm bánh mở cửa lúc sáu giờ.
verkaeufer | der Verkäufer | Verkäufer | người bán hàng | Der Verkäufer ist freundlich. | Người bán hàng thân thiện.
kunde | der Kunde | Kunden | khách hàng | Der Kunde wartet schon lange. | Khách đợi lâu rồi.
preis | der Preis | Preise | giá tiền | Der Preis ist gut. | Giá này tốt.
sonderangebot | das Sonderangebot | Sonderangebote | hàng giảm giá | Heute gibt es ein Sonderangebot. | Hôm nay có hàng giảm giá.
flasche | die Flasche | Flaschen | chai | Die Flasche ist leer. | Cái chai rỗng rồi.
dose | die Dose | Dosen | lon, hộp | Die Dose geht nicht auf. | Cái hộp không mở được.
kilo | das Kilo | Kilos | ki-lô | Ein Kilo Reis, bitte. | Cho tôi một ki-lô gạo.
liter | der Liter | Liter | lít | Ich trinke zwei Liter am Tag. | Mỗi ngày tôi uống hai lít.
rezept | das Rezept | Rezepte | công thức nấu ăn | Das Rezept ist von meiner Mama. | Công thức này của mẹ tôi.
kaufen | kaufen |  | mua | Ich kaufe dir ein Eis. | Anh/em mua kem cho nhé.
brauchen | brauchen |  | cần | Wir brauchen noch Reis. | Nhà mình cần thêm gạo.
moechten | möchten |  | muốn (lịch sự) | Ich möchte bitte zahlen. | Cho tôi thanh toán.
kosten | kosten |  | có giá | Was kostet die Tasche? | Cái túi này giá bao nhiêu?
wie-viel | wie viel |  | bao nhiêu | Wie viel ist das zusammen? | Tất cả là bao nhiêu?
kein | kein |  | không có, không phải | Ich habe kein Geld dabei. | Tôi không mang tiền theo.
noch | noch |  | còn, thêm | Haben Sie noch einen Wunsch? | Anh/chị cần gì nữa không?
# wohnung | Nhà ở
haus | das Haus | Häuser | ngôi nhà | Das Haus hat einen Garten. | Ngôi nhà có vườn.
wohnung | die Wohnung | Wohnungen | căn hộ | Unsere Wohnung ist gemütlich. | Căn hộ của chúng tôi ấm cúng.
zimmer | das Zimmer | Zimmer | phòng | Mein Zimmer ist klein. | Phòng tôi nhỏ.
kueche | die Küche | Küchen | bếp | In der Küche riecht es gut. | Trong bếp thơm quá.
bad | das Bad | Bäder | phòng tắm | Das Bad hat kein Fenster. | Phòng tắm không có cửa sổ.
toilette | die Toilette | Toiletten | nhà vệ sinh | Wo ist die Toilette, bitte? | Xin hỏi nhà vệ sinh ở đâu?
wohnzimmer | das Wohnzimmer | Wohnzimmer | phòng khách | Wir sitzen im Wohnzimmer. | Chúng tôi ngồi ở phòng khách.
schlafzimmer | das Schlafzimmer | Schlafzimmer | phòng ngủ | Das Schlafzimmer ist ruhig. | Phòng ngủ yên tĩnh.
flur | der Flur | Flure | hành lang | Die Schuhe stehen im Flur. | Giày để ở hành lang.
balkon | der Balkon | Balkone | ban công | Auf dem Balkon ist es warm. | Ngoài ban công ấm.
garten | der Garten | Gärten | vườn | Der Garten ist voller Blumen. | Khu vườn đầy hoa.
garage | die Garage | Garagen | nhà để xe | Das Auto ist in der Garage. | Xe ở trong nhà để xe.
miete | die Miete | Mieten | tiền thuê nhà | Die Miete ist sehr hoch. | Tiền thuê nhà rất cao.
stock | der Stock |  | tầng | Ich wohne im dritten Stock. | Tôi ở tầng ba (không tính tầng trệt).
bett | das Bett | Betten | giường | Das Bett ist weich. | Cái giường êm.
tisch | der Tisch | Tische | cái bàn | Der Tisch ist aus Holz. | Cái bàn bằng gỗ.
stuhl | der Stuhl | Stühle | cái ghế | Der Stuhl ist nicht bequem. | Cái ghế không thoải mái.
schrank | der Schrank | Schränke | tủ | Der Schrank ist voll. | Cái tủ đầy rồi.
kuehlschrank | der Kühlschrank | Kühlschränke | tủ lạnh | Der Kühlschrank ist fast leer. | Tủ lạnh gần trống.
herd | der Herd | Herde | bếp nấu | Der Herd ist noch heiß. | Bếp còn nóng.
sofa | das Sofa | Sofas | ghế sofa | Die Katze schläft auf dem Sofa. | Con mèo ngủ trên sofa.
sessel | der Sessel | Sessel | ghế bành | Der Sessel gehört Opa. | Cái ghế bành là của ông.
lampe | die Lampe | Lampen | đèn | Mach bitte die Lampe an. | Bật đèn giúp mình nhé.
regal | das Regal | Regale | kệ, giá | Im Regal stehen viele Bücher. | Trên kệ có nhiều sách.
teppich | der Teppich | Teppiche | tấm thảm | Der Teppich kommt aus der Türkei. | Tấm thảm từ Thổ Nhĩ Kỳ.
fernseher | der Fernseher | Fernseher | ti-vi | Der Fernseher ist zu laut. | Ti-vi to quá.
dusche | die Dusche | Duschen | vòi sen | Die Dusche ist kalt! | Vòi sen lạnh quá!
badewanne | die Badewanne | Badewannen | bồn tắm | Ich liege gern in der Badewanne. | Tôi thích ngâm bồn.
moebel | die Möbel | nur Plural | đồ nội thất | Die Möbel sind alle neu. | Đồ nội thất đều mới.
farbe | die Farbe | Farben | màu sắc | Blau ist eine schöne Farbe. | Xanh lam là một màu đẹp.
handy | das Handy | Handys | điện thoại di động | Mein Handy ist fast leer. | Điện thoại tôi sắp hết pin.
monat | der Monat | Monate | tháng | Der Februar ist ein kurzer Monat. | Tháng Hai là tháng ngắn.
gross | groß |  | to, lớn | Berlin ist sehr groß. | Berlin rất lớn.
klein | klein |  | nhỏ | Die Maus ist klein. | Con chuột nhỏ.
hell | hell |  | sáng | Im Sommer ist es lange hell. | Mùa hè trời sáng lâu.
dunkel | dunkel |  | tối | Im Winter ist es früh dunkel. | Mùa đông trời tối sớm.
teuer | teuer |  | đắt | Das Restaurant ist mir zu teuer. | Nhà hàng này đắt quá với tôi.
billig | billig |  | rẻ | Der Flug ist billig. | Chuyến bay này rẻ.
neu | neu |  | mới | Ist dein Fahrrad neu? | Xe đạp của bạn mới à?
alt | alt |  | cũ, già | Mein Computer ist schon alt. | Máy tính của tôi cũ rồi.
schoen | schön |  | đẹp | Der Abend ist so schön. | Buổi tối đẹp quá.
haesslich | hässlich |  | xấu | Das Bild ist hässlich. | Bức tranh xấu.
breit | breit |  | rộng (bề ngang) | Der Fluss ist hier breit. | Sông ở đây rộng.
rot | rot |  | màu đỏ | Die Rose ist rot. | Bông hồng màu đỏ.
blau | blau |  | màu xanh lam | Der Himmel ist blau. | Bầu trời màu xanh.
gruen | grün |  | màu xanh lục | Im Mai ist alles grün. | Tháng Năm mọi thứ đều xanh.
gelb | gelb |  | màu vàng | Die Zitrone ist gelb. | Quả chanh màu vàng.
schwarz | schwarz |  | màu đen | Ich trinke Kaffee schwarz. | Tôi uống cà phê đen.
weiss | weiß |  | màu trắng | Der Schnee ist weiß. | Tuyết màu trắng.
hier | hier |  | ở đây | Komm, ich bin hier! | Lại đây, mình ở đây này!
dort | dort |  | ở kia | Dort ist die U-Bahn. | Tàu điện ngầm ở đằng kia.
gefallen | gefallen |  | làm (ai) thích | Das Kleid gefällt mir. | Tôi thích cái váy này.
suchen | suchen |  | tìm | Ich suche meine Brille. | Tôi tìm cái kính.
# tag | Một ngày
aufstehen | aufstehen |  | thức dậy | Ich stehe um sechs Uhr auf. | Tôi dậy lúc sáu giờ.
fruehstuecken | frühstücken |  | ăn sáng | Am Sonntag frühstücken wir lange. | Chủ nhật chúng tôi ăn sáng rất lâu.
arbeiten | arbeiten |  | làm việc | Er arbeitet bei der Post. | Anh ấy làm ở bưu điện.
kochen | kochen |  | nấu ăn | Heute koche ich Pho. | Hôm nay tôi nấu phở.
essen | essen |  | ăn | Isst du gern scharf? | Bạn thích ăn cay không?
trinken | trinken |  | uống | Wir trinken abends Tee. | Buổi tối chúng tôi uống trà.
schlafen | schlafen |  | ngủ | Das Baby schläft schon. | Em bé ngủ rồi.
einkaufen | einkaufen |  | đi mua sắm | Samstags kaufe ich ein. | Thứ Bảy tôi đi mua đồ.
aufraeumen | aufräumen |  | dọn dẹp | Räumst du bitte dein Zimmer auf? | Bạn dọn phòng nhé?
anrufen | anrufen |  | gọi điện | Ruf mich später an! | Lát gọi cho mình nhé!
fernsehen | fernsehen |  | xem ti-vi | Am Abend sehen wir fern. | Buổi tối chúng tôi xem ti-vi.
spazieren-gehen | spazieren gehen |  | đi dạo | Nach dem Essen gehen wir spazieren. | Ăn xong chúng tôi đi dạo.
hoeren | hören |  | nghe | Ich höre gern Podcasts. | Tôi thích nghe podcast.
machen | machen |  | làm | Was machst du gerade? | Bạn đang làm gì đấy?
spielen | spielen |  | chơi | Die Kinder spielen draußen. | Bọn trẻ chơi ngoài trời.
anfangen | anfangen |  | bắt đầu | Der Film fängt gleich an. | Phim sắp bắt đầu.
enden | enden |  | kết thúc | Die Schule endet um eins. | Trường tan lúc một giờ.
abholen | abholen |  | đón | Ich hole dich vom Bahnhof ab. | Mình đón bạn ở ga nhé.
bringen | bringen |  | mang, đưa | Bringst du mir ein Wasser? | Mang giúp mình cốc nước nhé?
fragen | fragen |  | hỏi | Darf ich dich etwas fragen? | Mình hỏi bạn một chút được không?
antworten | antworten |  | trả lời | Warum antwortest du nicht? | Sao bạn không trả lời?
tag | der Tag | Tage | ngày | Der Tag war lang. | Một ngày dài.
der-morgen | der Morgen | Morgen | buổi sáng sớm | Am Morgen trinke ich Kaffee. | Buổi sáng tôi uống cà phê.
vormittag | der Vormittag | Vormittage | buổi sáng (trước trưa) | Am Vormittag habe ich Unterricht. | Buổi sáng tôi có tiết học.
mittag | der Mittag | Mittage | buổi trưa | Am Mittag ist es sehr heiß. | Buổi trưa rất nóng.
nachmittag | der Nachmittag | Nachmittage | buổi chiều | Am Nachmittag habe ich frei. | Buổi chiều tôi rảnh.
abend | der Abend | Abende | buổi tối | Am Abend telefonieren wir. | Buổi tối chúng mình gọi điện.
nacht | die Nacht | Nächte | đêm | Die Nacht ist ruhig. | Đêm yên tĩnh.
woche | die Woche | Wochen | tuần | Nächste Woche habe ich Urlaub. | Tuần sau tôi được nghỉ.
wochenende | das Wochenende | Wochenenden | cuối tuần | Schönes Wochenende! | Cuối tuần vui vẻ nhé!
montag | der Montag | Montage | thứ Hai | Montag ist mein freier Tag. | Thứ Hai là ngày nghỉ của tôi.
dienstag | der Dienstag | Dienstage | thứ Ba | Am Dienstag gehe ich zum Arzt. | Thứ Ba tôi đi bác sĩ.
mittwoch | der Mittwoch | Mittwoche | thứ Tư | Am Mittwoch kommt meine Tante. | Thứ Tư dì tôi đến.
donnerstag | der Donnerstag | Donnerstage | thứ Năm | Donnerstag habe ich eine Prüfung. | Thứ Năm tôi có bài thi.
freitag | der Freitag | Freitage | thứ Sáu | Endlich ist Freitag! | Cuối cùng cũng thứ Sáu!
samstag | der Samstag | Samstage | thứ Bảy | Am Samstag schlafe ich lange. | Thứ Bảy tôi ngủ nướng.
sonntag | der Sonntag | Sonntage | Chủ nhật | Am Sonntag sind die Läden zu. | Chủ nhật các cửa hàng đóng cửa.
uhr | die Uhr | Uhren | đồng hồ; giờ | Die Uhr geht falsch. | Đồng hồ chạy sai.
zeit | die Zeit | Zeiten | thời gian | Die Zeit vergeht schnell. | Thời gian trôi nhanh.
termin | der Termin | Termine | cuộc hẹn | Ich habe um drei einen Termin. | Tôi có hẹn lúc ba giờ.
hausaufgabe | die Hausaufgabe | Hausaufgaben | bài tập về nhà | Die Hausaufgabe ist leicht. | Bài tập về nhà dễ.
wann | wann |  | khi nào | Wann sehen wir uns wieder? | Khi nào mình gặp lại nhau?
um | um |  | vào lúc (giờ) | Treffen wir uns um acht? | Tám giờ gặp nhau nhé?
frueh | früh |  | sớm | Morgen muss ich früh los. | Mai tôi phải đi sớm.
spaet | spät |  | muộn | Es ist spät, ich gehe ins Bett. | Muộn rồi, tôi đi ngủ đây.
halb | halb |  | rưỡi (halb sechs = 5 giờ rưỡi) | Es ist halb sechs. | Bây giờ là năm giờ rưỡi.
viertel | das Viertel | Viertel | mười lăm phút | Es ist Viertel nach drei. | Ba giờ mười lăm.
muede | müde |  | mệt, buồn ngủ | Nach der Arbeit bin ich müde. | Đi làm về tôi mệt.
geoeffnet | geöffnet |  | mở cửa | Ist die Apotheke noch geöffnet? | Hiệu thuốc còn mở không?
geschlossen | geschlossen |  | đóng cửa | Das Museum ist heute geschlossen. | Hôm nay bảo tàng đóng cửa.
# freizeit | Thời tiết và sở thích
wetter | das Wetter |  | thời tiết | Wie ist das Wetter bei euch? | Thời tiết chỗ các bạn thế nào?
sonne | die Sonne |  | mặt trời, nắng | Ich liebe die Sonne. | Tôi yêu nắng.
regen | der Regen |  | mưa | Der Regen hört nicht auf. | Mưa mãi không tạnh.
schnee | der Schnee |  | tuyết | In Hanoi gibt es keinen Schnee. | Hà Nội không có tuyết.
wind | der Wind | Winde | gió | Der Wind ist heute stark. | Hôm nay gió to.
wolke | die Wolke | Wolken | mây | Die Wolke sieht aus wie ein Herz. | Đám mây trông như trái tim.
temperatur | die Temperatur | Temperaturen | nhiệt độ | Die Temperatur fällt in der Nacht. | Ban đêm nhiệt độ giảm.
grad | das Grad |  | độ | Heute sind es nur zwei Grad. | Hôm nay chỉ có hai độ.
fruehling | der Frühling | Frühlinge | mùa xuân | Im Frühling blühen die Bäume. | Mùa xuân cây nở hoa.
sommer | der Sommer | Sommer | mùa hè | Im Sommer fahren wir ans Meer. | Mùa hè chúng tôi đi biển.
herbst | der Herbst | Herbste | mùa thu | Der Herbst in Hanoi ist schön. | Mùa thu Hà Nội đẹp.
winter | der Winter | Winter | mùa đông | Der Winter in Deutschland ist lang. | Mùa đông ở Đức dài.
warm | warm |  | ấm | Das Wasser ist warm. | Nước ấm.
kalt | kalt |  | lạnh | Mir ist kalt. | Tôi thấy lạnh.
heiss | heiß |  | nóng | Vorsicht, die Suppe ist heiß! | Cẩn thận, súp nóng đấy!
sonnig | sonnig |  | nắng | Morgen wird es sonnig. | Ngày mai trời nắng.
windig | windig |  | có gió | An der Küste ist es immer windig. | Ở bờ biển lúc nào cũng có gió.
regnen | regnen |  | mưa (động từ) | Regnet es bei dir auch? | Chỗ bạn cũng mưa à?
schneien | schneien |  | tuyết rơi | Schau, es schneit! | Nhìn kìa, tuyết rơi!
schlecht | schlecht |  | tệ, xấu | Mir geht es heute schlecht. | Hôm nay tôi thấy không khỏe.
freizeit | die Freizeit |  | thời gian rảnh | In der Freizeit male ich. | Lúc rảnh tôi vẽ tranh.
hobby | das Hobby | Hobbys | sở thích | Kochen ist mein Hobby. | Nấu ăn là sở thích của tôi.
ausflug | der Ausflug | Ausflüge | chuyến đi chơi | Der Ausflug war super. | Chuyến đi chơi rất vui.
picknick | das Picknick | Picknicks | dã ngoại | Wir machen ein Picknick am See. | Chúng tôi dã ngoại bên hồ.
auto | das Auto | Autos | ô tô | Das Auto ist zu schnell. | Ô tô chạy nhanh quá.
fahrrad | das Fahrrad | Fahrräder | xe đạp | Mein Fahrrad ist kaputt. | Xe đạp tôi bị hỏng.
gitarre | die Gitarre | Gitarren | đàn ghi-ta | Sie spielt gut Gitarre. | Cô ấy chơi ghi-ta giỏi.
musik | die Musik |  | âm nhạc | Die Musik ist zu laut. | Nhạc to quá.
film | der Film | Filme | phim | Der Film war langweilig. | Phim chán.
foto | das Foto | Fotos | bức ảnh | Schick mir bitte ein Foto! | Gửi mình một tấm ảnh nhé!
spiel | das Spiel | Spiele | trò chơi, trận đấu | Das Spiel dauert zwei Stunden. | Trận đấu kéo dài hai tiếng.
fussball | der Fußball | Fußbälle | bóng đá | Fußball ist sein Leben. | Bóng đá là cuộc đời anh ấy.
hund | der Hund | Hunde | con chó | Der Hund ist sehr lieb. | Con chó rất ngoan.
eis | das Eis |  | kem; đá | Im Sommer esse ich viel Eis. | Mùa hè tôi ăn nhiều kem.
salat | der Salat | Salate | sa-lát | Der Salat ist frisch. | Sa-lát tươi.
getraenk | das Getränk | Getränke | đồ uống | Welches Getränk möchtest du? | Bạn muốn uống gì?
speisekarte | die Speisekarte | Speisekarten | thực đơn | Die Speisekarte, bitte! | Cho tôi xem thực đơn!
durst | der Durst |  | cơn khát | Ich habe großen Durst. | Tôi khát lắm.
hunger | der Hunger |  | cơn đói | Ich habe noch keinen Hunger. | Tôi chưa đói.
spass | der Spaß | Späße | niềm vui | Viel Spaß heute Abend! | Tối nay chơi vui nhé!
beruf | der Beruf | Berufe | nghề nghiệp | Mein Beruf ist Koch. | Nghề của tôi là đầu bếp.
lesen | lesen |  | đọc | Liest du gern Comics? | Bạn thích đọc truyện tranh không?
schwimmen | schwimmen |  | bơi | Ich kann nicht schwimmen. | Tôi không biết bơi.
tanzen | tanzen |  | nhảy, khiêu vũ | Wollen wir tanzen? | Mình nhảy nhé?
wandern | wandern |  | đi bộ đường dài | Wir wandern in den Bergen. | Chúng tôi leo núi.
fahren | fahren |  | đi (bằng xe), lái | Der Zug fährt nach München. | Tàu đi München.
treffen | treffen |  | gặp | Heute treffe ich Lan. | Hôm nay tôi gặp Lan.
nehmen | nehmen |  | lấy, chọn | Ich nehme den Bus. | Tôi đi xe buýt.
vergessen | vergessen |  | quên | Ich vergesse dich nie. | Mình không bao giờ quên bạn.
doch | doch |  | có chứ | Liebst du mich nicht? – Doch! | Không yêu em/anh à? – Có chứ!
oft | oft |  | thường xuyên | Wir schreiben uns oft. | Chúng mình hay nhắn cho nhau.
leider | leider |  | đáng tiếc | Leider habe ich keine Zeit. | Tiếc là tôi không có thời gian.
# schule | Trường học
schule | die Schule | Schulen | trường học | Die Schule beginnt um acht. | Trường bắt đầu lúc tám giờ.
lehrer | der Lehrer | Lehrer | thầy giáo | Der Lehrer erklärt gut. | Thầy giảng dễ hiểu.
lehrerin | die Lehrerin | Lehrerinnen | cô giáo | Unsere Lehrerin ist streng. | Cô giáo chúng tôi nghiêm.
schueler | der Schüler | Schüler | học sinh | Der Schüler hat eine Frage. | Cậu học sinh có câu hỏi.
klasse | die Klasse | Klassen | lớp | Meine Klasse ist laut. | Lớp tôi ồn ào.
unterricht | der Unterricht |  | giờ học | Der Unterricht fällt heute aus. | Hôm nay được nghỉ học.
test | der Test | Tests | bài kiểm tra | Der Test war schwer. | Bài kiểm tra khó.
pruefung | die Prüfung | Prüfungen | kỳ thi | Viel Glück bei der Prüfung! | Chúc thi tốt!
aufgabe | die Aufgabe | Aufgaben | bài tập, nhiệm vụ | Diese Aufgabe verstehe ich nicht. | Bài này tôi không hiểu.
fehler | der Fehler | Fehler | lỗi sai | Jeder macht Fehler. | Ai cũng mắc lỗi.
wort | das Wort | Wörter | từ | Das Wort ist neu für mich. | Từ này mới với tôi.
satz | der Satz | Sätze | câu | Lies bitte den Satz. | Hãy đọc câu này.
frage | die Frage | Fragen | câu hỏi | Das ist eine gute Frage. | Đó là một câu hỏi hay.
antwort | die Antwort | Antworten | câu trả lời | Ich warte auf deine Antwort. | Mình chờ câu trả lời của bạn.
buch | das Buch | Bücher | quyển sách | Das Buch hat 300 Seiten. | Quyển sách có 300 trang.
heft | das Heft | Hefte | quyển vở | Mein Heft ist voll. | Vở của tôi hết trang.
stift | der Stift | Stifte | bút | Hast du einen Stift für mich? | Cho mình mượn bút được không?
papier | das Papier | Papiere | giấy | Ich brauche ein Blatt Papier. | Tôi cần một tờ giấy.
tasche | die Tasche | Taschen | cái túi | Meine Tasche ist schwer. | Túi của tôi nặng.
brief | der Brief | Briefe | lá thư | Oma schreibt mir einen Brief. | Bà viết cho tôi một lá thư.
computer | der Computer | Computer | máy tính | Der Computer ist sehr langsam. | Máy tính chạy rất chậm.
text | der Text | Texte | bài đọc, văn bản | Der Text ist zu lang. | Bài đọc dài quá.
problem | das Problem | Probleme | vấn đề | Wir lösen das Problem zusammen. | Mình cùng giải quyết vấn đề này.
gruppe | die Gruppe | Gruppen | nhóm | Wir arbeiten in der Gruppe. | Chúng tôi làm việc theo nhóm.
reise | die Reise | Reisen | chuyến đi | Die Reise dauert zwölf Stunden. | Chuyến đi mất mười hai tiếng.
zug | der Zug | Züge | tàu hỏa | Der Zug hat Verspätung. | Tàu bị trễ.
bus | der Bus | Busse | xe buýt | Der Bus kommt in fünf Minuten. | Năm phút nữa xe buýt tới.
bahnhof | der Bahnhof | Bahnhöfe | nhà ga | Der Bahnhof ist nicht weit. | Nhà ga không xa.
arzt | der Arzt | Ärzte | bác sĩ | Der Arzt hat heute keine Zeit. | Hôm nay bác sĩ bận.
fieber | das Fieber |  | sốt | Das Kind hat Fieber. | Đứa bé bị sốt.
schmerz | der Schmerz | Schmerzen | cơn đau | Der Schmerz ist weg. | Hết đau rồi.
krank | krank |  | ốm | Ich bin krank und bleibe im Bett. | Tôi ốm nên nằm nghỉ.
gesund | gesund |  | khỏe mạnh | Werd bald wieder gesund! | Mau khỏe nhé!
puenktlich | pünktlich |  | đúng giờ | Deutsche Züge sind nicht immer pünktlich. | Tàu Đức không phải lúc nào cũng đúng giờ.
langsam | langsam |  | chậm | Sprechen Sie bitte langsam. | Xin nói chậm thôi.
schnell | schnell |  | nhanh | Komm schnell nach Hause! | Về nhà nhanh nhé!
koennen | können |  | có thể, biết | Kannst du mir helfen? | Bạn giúp mình được không?
wollen | wollen |  | muốn | Ich will bei dir sein. | Mình muốn ở bên bạn.
muessen | müssen |  | phải | Ich muss heute lange arbeiten. | Hôm nay tôi phải làm muộn.
helfen | helfen |  | giúp | Er hilft seiner Schwester. | Anh ấy giúp em gái.
verstehen | verstehen |  | hiểu | Das verstehe ich gut. | Điều đó tôi hiểu mà.
wissen | wissen |  | biết | Ich weiß es leider nicht. | Tiếc là tôi không biết.
warten | warten |  | chờ | Warte, ich komme mit! | Chờ đã, mình đi cùng!
bezahlen | bezahlen |  | trả tiền | Heute bezahle ich. | Hôm nay để mình trả.
besuchen | besuchen |  | thăm | Im Sommer besuche ich dich. | Mùa hè mình sang thăm bạn.
wecken | wecken |  | đánh thức | Weckst du mich um sieben? | Bảy giờ gọi mình dậy nhé?
malen | malen |  | vẽ | Das Mädchen malt ein Pferd. | Cô bé vẽ con ngựa.
gestern | gestern |  | hôm qua | Gestern habe ich lange geschlafen. | Hôm qua tôi ngủ rất lâu.
heute | heute |  | hôm nay | Heute ist unser Jahrestag! | Hôm nay là ngày kỷ niệm của chúng mình!
morgen | morgen |  | ngày mai | Morgen fliege ich nach Vietnam. | Ngày mai tôi bay về Việt Nam.
zu-hause | zu Hause |  | ở nhà | Bist du schon zu Hause? | Bạn về đến nhà chưa?
tut-mir-leid | Tut mir leid |  | xin lỗi, rất tiếc | Tut mir leid, ich bin zu spät. | Xin lỗi, mình đến muộn.
`),
};
