import { parseFrames } from "../frames";
import { parseSentences } from "../order";
import { parseLessons } from "../parse";
import type { Deck } from "../types";
import { parseGrammar } from "../grammar";
import { parseChecks } from "../checks";
import { DE_CHECKS } from "./deChecks";
import { DE_FRAMES, DE_FRAME_NEEDS } from "./deFrames";
import { DE_GRAMMAR } from "./deGrammar";
import { DE_ORDERS } from "./deOrders";

// Mỗi dòng: mã | từ | số nhiều (động từ: ngôi er, Perfekt) | nghĩa | ví dụ | nghĩa ví dụ. Không đổi mã: tiến độ của người học gắn với nó.
const articles = ["der", "die", "das"];
const lessons = parseLessons("de", articles, `
# begruessung | Begrüßung | Chào hỏi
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
heissen | heißen | er heißt, er hat geheißen | tên là | Meine Katze heißt Momo. | Con mèo của tôi tên là Momo.
kommen | kommen | er kommt, er ist gekommen | đến | Linh kommt aus Hanoi. | Linh đến từ Hà Nội.
sprechen | sprechen | er spricht, er hat gesprochen | nói | Sprichst du Vietnamesisch? | Bạn nói tiếng Việt được không?
sein | sein | er ist, er ist gewesen | là, thì, ở | Wir sind zu Hause. | Chúng tôi ở nhà.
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
buchstabieren | buchstabieren | er buchstabiert, er hat buchstabiert | đánh vần | Können Sie das buchstabieren? | Anh/chị đánh vần giúp được không?
schreiben | schreiben | er schreibt, er hat geschrieben | viết | Ich schreibe dir später. | Lát nữa mình nhắn bạn.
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
freut-mich | Freut mich |  | rất vui được gặp | Ich bin Minh. – Freut mich! | Mình là Minh. – Rất vui được gặp!
wie-gehts | Wie geht's? |  | bạn khỏe không? | Hallo Schatz, wie geht's? | Chào anh/em yêu, khỏe không?
bis-bald | Bis bald |  | hẹn sớm gặp lại | Ich muss los. Bis bald! | Mình phải đi rồi. Hẹn sớm gặp lại!
moment-bitte | Einen Moment, bitte |  | xin chờ một chút | Einen Moment, bitte, ich komme gleich. | Xin chờ một chút, tôi ra ngay.
keine-ahnung | Keine Ahnung |  | chịu, không biết | Wer ist das? – Keine Ahnung. | Ai vậy? – Chịu.
sagen | sagen | er sagt, er hat gesagt | nói (điều gì) | Sag das bitte noch einmal. | Nói lại lần nữa đi.
meinen | meinen | er meint, er hat gemeint | nghĩ, có ý là | Was meinst du? | Bạn nghĩ sao?
glauben | glauben | er glaubt, er hat geglaubt | tin, nghĩ là | Ich glaube, er kommt aus Wien. | Tôi nghĩ anh ấy đến từ Wien.
vorstellen | vorstellen | er stellt vor, er hat vorgestellt | giới thiệu | Ich stelle dir meine Freundin vor. | Để mình giới thiệu bạn gái với bạn.
begruessen | begrüßen | er begrüßt, er hat begrüßt | chào đón | Wir begrüßen die Gäste an der Tür. | Chúng tôi đón khách ở cửa.
kennenlernen | kennenlernen | er lernt kennen, er hat kennengelernt | làm quen | Ich möchte deine Familie kennenlernen. | Mình muốn làm quen với gia đình bạn.
ausfuellen | ausfüllen | er füllt aus, er hat ausgefüllt | điền (đơn) | Füllen Sie das bitte aus. | Anh/chị điền vào đây giúp.
unterschreiben | unterschreiben | er unterschreibt, er hat unterschrieben | ký tên | Wo muss ich unterschreiben? | Tôi phải ký ở đâu?
wiederholen | wiederholen | er wiederholt, er hat wiederholt | nhắc lại | Können Sie den Satz wiederholen? | Anh/chị nhắc lại câu đó được không?
uebersetzen | übersetzen | er übersetzt, er hat übersetzt | dịch | Kannst du das ins Vietnamesische übersetzen? | Bạn dịch cái này sang tiếng Việt được không?
nennen | nennen | er nennt, er hat genannt | gọi là | Alle nennen mich Bi. | Mọi người gọi tôi là Bi.
stimmen | stimmen | es stimmt, es hat gestimmt | đúng | Stimmt die Adresse so? | Địa chỉ vậy đúng chưa?
bedeuten | bedeuten | es bedeutet, es hat bedeutet | có nghĩa là | Was bedeutet dieses Wort? | Từ này nghĩa là gì?
dame | die Dame | Damen | quý bà | Die Dame am Fenster ist meine Chefin. | Bà ngồi cạnh cửa sổ là sếp tôi.
person | die Person | Personen | người | Der Tisch ist für vier Personen. | Bàn này cho bốn người.
gast | der Gast | Gäste | khách | Heute Abend kommen Gäste. | Tối nay có khách đến.
entschuldigung | die Entschuldigung | Entschuldigungen | lời xin lỗi | Ich nehme deine Entschuldigung an. | Mình nhận lời xin lỗi của bạn.
gruss | der Gruß | Grüße | lời chào, lời thăm | Viele Grüße aus Hue! | Gửi lời chào từ Huế!
alphabet | das Alphabet | Alphabete | bảng chữ cái | Das Alphabet kann ich schon. | Bảng chữ cái tôi thuộc rồi.
fremdsprache | die Fremdsprache | Fremdsprachen | ngoại ngữ | Welche Fremdsprache lernst du? | Bạn học ngoại ngữ nào?
muttersprache | die Muttersprache | Muttersprachen | tiếng mẹ đẻ | Vietnamesisch ist meine Muttersprache. | Tiếng Việt là tiếng mẹ đẻ của tôi.
heimat | die Heimat |  | quê hương | Meine Heimat fehlt mir. | Tôi nhớ quê hương.
formular | das Formular | Formulare | tờ đơn | Das Formular ist zwei Seiten lang. | Tờ đơn dài hai trang.
anmeldung | die Anmeldung | Anmeldungen | sự đăng ký | Die Anmeldung ist online. | Đăng ký trên mạng.
unterschrift | die Unterschrift | Unterschriften | chữ ký | Hier fehlt noch die Unterschrift. | Chỗ này còn thiếu chữ ký.
visitenkarte | die Visitenkarte | Visitenkarten | danh thiếp | Haben Sie eine Visitenkarte? | Anh/chị có danh thiếp không?
postleitzahl | die Postleitzahl | Postleitzahlen | mã bưu chính | Ich vergesse immer die Postleitzahl. | Tôi hay quên mã bưu chính.
hausnummer | die Hausnummer | Hausnummern | số nhà | Unsere Hausnummer ist zwölf. | Số nhà chúng tôi là mười hai.
pass | der Pass | Pässe | hộ chiếu | Mein Pass ist noch gültig. | Hộ chiếu của tôi còn hạn.
ausweis | der Ausweis | Ausweise | giấy tờ tùy thân | Ihren Ausweis, bitte. | Cho xem giấy tờ tùy thân.
information | die Information | Informationen | thông tin | Danke für die Information. | Cảm ơn vì thông tin.
international | international |  | quốc tế | Unser Team ist international. | Đội chúng tôi có người nhiều nước.
natuerlich | natürlich |  | tất nhiên | Kommst du mit? – Natürlich! | Bạn đi cùng không? – Tất nhiên!
klar | klar |  | rõ, được thôi | Hilfst du mir? – Klar! | Giúp mình nhé? – Được thôi!
wirklich | wirklich |  | thật sự | Sprichst du wirklich sechs Sprachen? | Bạn nói sáu thứ tiếng thật à?
nicht | nicht |  | không (phủ định) | Das weiß ich leider nicht. | Tiếc là tôi không biết.
nur | nur |  | chỉ | Ich spreche nur Englisch. | Tôi chỉ nói tiếng Anh.
aber | aber |  | nhưng | Ich bin müde, aber glücklich. | Tôi mệt nhưng vui.
noch-einmal | noch einmal |  | một lần nữa | Noch einmal langsam, bitte. | Làm ơn chậm lại một lần nữa.
hoeflich | höflich |  | lịch sự | Er ist immer höflich. | Anh ấy lúc nào cũng lịch sự.
fremd | fremd |  | xa lạ | Am Anfang war hier alles fremd. | Lúc đầu ở đây cái gì cũng lạ.
nett | nett |  | dễ mến, tử tế | Deine Eltern sind so nett! | Bố mẹ bạn tử tế quá!
deutschland | Deutschland |  | nước Đức | Deutschland hat sechzehn Bundesländer. | Nước Đức có mười sáu bang.
oesterreich | Österreich |  | nước Áo | In Österreich spricht man auch Deutsch. | Ở Áo người ta cũng nói tiếng Đức.
schweiz | die Schweiz |  | Thụy Sĩ | Die Schweiz hat hohe Berge. | Thụy Sĩ có núi cao.
tuerkei | die Türkei |  | Thổ Nhĩ Kỳ | Im Urlaub fahren wir in die Türkei. | Kỳ nghỉ chúng tôi đi Thổ Nhĩ Kỳ.
vietnam | Vietnam |  | Việt Nam | Vietnam liegt am Meer. | Việt Nam nằm bên bờ biển.
deutsch | Deutsch |  | tiếng Đức | Mein Deutsch wird jeden Tag besser. | Tiếng Đức của tôi mỗi ngày một khá hơn.
englisch | Englisch |  | tiếng Anh | Mit Touristen spreche ich Englisch. | Với khách du lịch tôi nói tiếng Anh.
vietnamesisch | Vietnamesisch |  | tiếng Việt | Vietnamesisch hat sechs Töne. | Tiếng Việt có sáu thanh.
franzoesisch | Französisch |  | tiếng Pháp | Meine Oma kann noch Französisch. | Bà tôi vẫn biết tiếng Pháp.
herzlich-willkommen | Herzlich willkommen |  | nhiệt liệt chào mừng | Herzlich willkommen bei uns! | Nhiệt liệt chào mừng đến với chúng tôi!
entschuldigen | entschuldigen | er entschuldigt, er hat entschuldigt | thứ lỗi | Entschuldigen Sie, wo ist die Toilette? | Xin lỗi, nhà vệ sinh ở đâu ạ?
bei | bei |  | ở chỗ, tại | Heute schlafe ich bei dir. | Hôm nay mình ngủ ở nhà bạn.
oder | oder |  | hoặc, hay | Tee oder Kaffee? | Trà hay cà phê?
denn | denn |  | vậy, thế (câu hỏi) | Wer bist du denn? | Bạn là ai vậy?
dann | dann |  | rồi, vậy thì | Gut, dann bis morgen! | Được, vậy mai gặp!
also | also |  | vậy thì, tức là | Also, ich fange an. | Vậy thì tôi bắt đầu nhé.
es | es |  | nó (giống trung); cái đó | Das Baby lacht. Es ist glücklich. | Em bé cười. Nó vui lắm.
man | man |  | người ta | Wie sagt man das auf Deutsch? | Cái này tiếng Đức nói sao?
welcher | welcher |  | nào | Welcher Tag ist heute? | Hôm nay là thứ mấy?
# familie | Familie | Gia đình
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
leben | leben | er lebt, er hat gelebt | sống | Viele Vietnamesen leben in Berlin. | Nhiều người Việt sống ở Berlin.
wohnen | wohnen | er wohnt, er hat gewohnt | ở, cư trú | Wir wohnen im Zentrum. | Chúng tôi ở trung tâm.
lernen | lernen | er lernt, er hat gelernt | học | Ich lerne jeden Tag zehn Wörter. | Mỗi ngày tôi học mười từ.
haben | haben | er hat, er hat gehabt | có | Wir haben eine Katze. | Chúng tôi có một con mèo.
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
lieben | lieben | er liebt, er hat geliebt | yêu | Ich liebe dich. | Anh/em yêu em/anh.
kuessen | küssen | er küsst, er hat geküsst | hôn | Sie küsst ihn zum Abschied. | Cô ấy hôn tạm biệt anh ấy.
umarmen | umarmen | er umarmt, er hat umarmt | ôm | Umarm mich ganz fest! | Ôm mình thật chặt đi!
vermissen | vermissen | er vermisst, er hat vermisst | nhớ (ai) | Ich vermisse dich so sehr. | Mình nhớ bạn nhiều lắm.
heiraten | heiraten | er heiratet, er hat geheiratet | cưới, kết hôn | Meine Schwester heiratet im Mai. | Chị tôi cưới vào tháng Năm.
kennen | kennen | er kennt, er hat gekannt | quen, biết | Wir kennen uns seit drei Jahren. | Chúng tôi quen nhau ba năm rồi.
fehlen | fehlen | er fehlt, er hat gefehlt | thiếu, làm ai nhớ | Du fehlst mir. | Mình nhớ bạn.
geben | geben | er gibt, er hat gegeben | đưa, cho | Gib mir deine Hand. | Đưa tay cho mình nào.
bekommen | bekommen | er bekommt, er hat bekommen | nhận được | Meine Cousine bekommt ein Baby. | Chị họ tôi sắp có em bé.
studieren | studieren | er studiert, er hat studiert | học đại học | Mein Bruder studiert Medizin. | Anh tôi học ngành y.
lachen | lachen | er lacht, er hat gelacht | cười | Mit dir lache ich am meisten. | Ở bên bạn mình cười nhiều nhất.
weinen | weinen | er weint, er hat geweint | khóc | Warum weint das Baby? | Sao em bé khóc?
sich-freuen | sich freuen | er freut sich, er hat sich gefreut | vui mừng | Ich freue mich auf dich! | Mình mong gặp bạn lắm!
streiten | streiten | er streitet, er hat gestritten | cãi nhau | Meine Brüder streiten jeden Tag. | Hai anh em tôi cãi nhau mỗi ngày.
gehoeren | gehören | es gehört, es hat gehört | thuộc về | Wem gehört der Schlüssel? | Chìa khóa này của ai?
papa | der Papa | Papas | ba, bố | Papa kocht am besten. | Bố nấu ngon nhất.
mama | die Mama | Mamas | mẹ, má | Ruf bitte deine Mama an. | Gọi cho mẹ bạn đi.
tante | die Tante | Tanten | cô, dì, bác gái | Meine Tante hat ein Café. | Dì tôi có quán cà phê.
onkel | der Onkel | Onkel | chú, cậu, bác trai | Mein Onkel wohnt in Hamburg. | Chú tôi sống ở Hamburg.
cousin | der Cousin | Cousins | anh em họ | Mein Cousin ist zwei Meter groß. | Anh họ tôi cao hai mét.
cousine | die Cousine | Cousinen | chị em họ | Ihre Cousine lebt in Paris. | Chị họ cô ấy sống ở Paris.
neffe | der Neffe | Neffen | cháu trai (gọi cô, chú) | Mein Neffe ist erst drei. | Cháu trai tôi mới ba tuổi.
nichte | die Nichte | Nichten | cháu gái (gọi cô, chú) | Ich kaufe meiner Nichte ein Eis. | Tôi mua kem cho cháu gái.
baby | das Baby | Babys | em bé | Pst, das Baby schläft! | Suỵt, em bé đang ngủ!
maedchen | das Mädchen | Mädchen | cô bé, con gái | Das Mädchen lacht viel. | Cô bé hay cười.
junge | der Junge | Jungen | cậu bé, con trai | Der Junge sucht seinen Ball. | Cậu bé tìm quả bóng.
leute | die Leute | nur Plural | mọi người | Die Leute hier sind freundlich. | Người ở đây thân thiện.
ehepaar | das Ehepaar | Ehepaare | vợ chồng | Das Ehepaar tanzt Tango. | Hai vợ chồng nhảy tango.
hochzeit | die Hochzeit | Hochzeiten | đám cưới | Die Hochzeit ist am Strand. | Đám cưới ở bãi biển.
geburtstag | der Geburtstag | Geburtstage | sinh nhật | Alles Gute zum Geburtstag! | Chúc mừng sinh nhật!
geburtsort | der Geburtsort | Geburtsorte | nơi sinh | Mein Geburtsort ist Da Lat. | Nơi sinh của tôi là Đà Lạt.
familienstand | der Familienstand |  | tình trạng hôn nhân | Bei Familienstand schreibe ich „ledig“. | Mục tình trạng hôn nhân tôi ghi "độc thân".
nachbar | der Nachbar | Nachbarn | hàng xóm (nam) | Unser Nachbar hat vier Katzen. | Ông hàng xóm có bốn con mèo.
kuss | der Kuss | Küsse | nụ hôn | Noch ein Kuss, dann gehe ich. | Một nụ hôn nữa rồi mình đi.
liebe | die Liebe |  | tình yêu | Liebe braucht Zeit. | Tình yêu cần thời gian.
herz | das Herz | Herzen | trái tim | Mein Herz gehört dir. | Trái tim mình là của bạn.
dorf | das Dorf | Dörfer | làng | Das Dorf hat nur eine Straße. | Làng chỉ có một con đường.
norden | der Norden |  | phía bắc | Sapa liegt im Norden. | Sa Pa ở phía bắc.
sueden | der Süden |  | phía nam | Im Süden ist es immer warm. | Miền nam lúc nào cũng ấm.
osten | der Osten |  | phía đông | Dresden liegt im Osten. | Dresden ở phía đông.
westen | der Westen |  | phía tây | Die Sonne geht im Westen unter. | Mặt trời lặn ở phía tây.
verwitwet | verwitwet |  | góa | Seine Großmutter ist verwitwet. | Bà của anh ấy góa chồng.
verliebt | verliebt |  | đang yêu | Wir sind frisch verliebt. | Chúng mình vừa mới yêu.
jung | jung |  | trẻ | Deine Mutter sieht jung aus. | Mẹ bạn trông trẻ.
lieb | lieb |  | dễ thương, tốt bụng | Du bist so lieb zu mir. | Bạn tốt với mình quá.
gluecklich | glücklich |  | hạnh phúc | Mit dir bin ich glücklich. | Ở bên bạn mình hạnh phúc.
traurig | traurig |  | buồn | Sei nicht traurig! | Đừng buồn nhé!
unser | unser |  | của chúng tôi | Unser Sohn heißt An. | Con trai chúng tôi tên An.
euer | euer |  | của các bạn | Wie heißt euer Hund? | Chó của các bạn tên gì?
fuer | für |  | cho, dành cho | Das Geschenk ist für dich. | Món quà này cho bạn.
schon | schon |  | đã, rồi | Bist du schon verheiratet? | Bạn cưới rồi à?
null | null |  | số 0 | Meine Nummer beginnt mit null. | Số của tôi bắt đầu bằng số không.
eins | eins |  | số 1 | Eins plus eins ist zwei. | Một cộng một là hai.
zwei | zwei |  | số 2 | Wir zwei gehören zusammen. | Hai đứa mình thuộc về nhau.
drei | drei |  | số 3 | Ich habe drei Cousins. | Tôi có ba người anh em họ.
vier | vier |  | số 4 | Der Hund hat vier Beine. | Con chó có bốn chân.
fuenf | fünf |  | số 5 | Gib mir fünf! | Đập tay nào!
sechs | sechs |  | số 6 | Um sechs bin ich da. | Sáu giờ mình có mặt.
sieben | sieben |  | số 7 | Die Woche hat sieben Tage. | Một tuần có bảy ngày.
acht | acht |  | số 8 | Ich schlafe acht Stunden. | Tôi ngủ tám tiếng.
neun | neun |  | số 9 | Meine Nichte ist neun. | Cháu gái tôi chín tuổi.
zehn | zehn |  | số 10 | Jeden Tag lerne ich zehn Wörter. | Mỗi ngày tôi học mười từ.
elf | elf |  | số 11 | Ein Team hat elf Spieler. | Một đội có mười một cầu thủ.
zwoelf | zwölf |  | số 12 | Das Jahr hat zwölf Monate. | Một năm có mười hai tháng.
dreizehn | dreizehn |  | số 13 | Dreizehn ist meine Glückszahl. | Mười ba là số may mắn của tôi.
sechzehn | sechzehn |  | số 16 | Mit sechzehn war ich schüchtern. | Năm mười sáu tuổi tôi nhút nhát.
siebzehn | siebzehn |  | số 17 | Im Bus sitzen siebzehn Leute. | Trên xe buýt có mười bảy người.
zwanzig | zwanzig |  | số 20 | Das kostet zwanzig Euro. | Cái này hai mươi euro.
einundzwanzig | einundzwanzig |  | số 21 | Sie wird morgen einundzwanzig. | Mai cô ấy tròn hai mươi mốt.
dreissig | dreißig |  | số 30 | Noch dreißig Minuten! | Còn ba mươi phút nữa!
sechzig | sechzig |  | số 60 | Mein Opa ist über sechzig. | Ông tôi hơn sáu mươi tuổi.
siebzig | siebzig |  | số 70 | Hier darf man nur siebzig fahren. | Ở đây chỉ được chạy bảy mươi.
hundert | hundert |  | một trăm | Ich liebe dich zu hundert Prozent. | Mình yêu bạn một trăm phần trăm.
tausend | tausend |  | một nghìn | Tausend Dank für deine Hilfe! | Cảm ơn bạn ngàn lần vì đã giúp!
ihr-formal | Ihr |  | của ông/bà (lịch sự) | Ist das Ihr Koffer? | Đây là vali của ông/bà ạ?
super | super |  | tuyệt vời | Du siehst super aus! | Trông bạn tuyệt lắm!
so | so |  | như vậy, đến thế | Lauf nicht so schnell! | Đừng chạy nhanh thế!
na-ja | na ja |  | thì cũng… | Wie war der Film? – Na ja. | Phim sao? – Thì cũng tạm.
telefonnummer | die Telefonnummer | Telefonnummern | số điện thoại | Gibst du mir deine Telefonnummer? | Cho mình số điện thoại nhé?
# einkaufen | Einkaufen | Mua đồ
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
kaufen | kaufen | er kauft, er hat gekauft | mua | Ich kaufe dir ein Eis. | Anh/em mua kem cho nhé.
brauchen | brauchen | er braucht, er hat gebraucht | cần | Wir brauchen noch Reis. | Nhà mình cần thêm gạo.
moechten | möchten |  | muốn (lịch sự) | Ich möchte bitte zahlen. | Cho tôi thanh toán.
kosten | kosten | es kostet, es hat gekostet | có giá | Was kostet die Tasche? | Cái túi này giá bao nhiêu?
wie-viel | wie viel |  | bao nhiêu | Wie viel ist das zusammen? | Tất cả là bao nhiêu?
kein | kein |  | không có, không phải | Ich habe kein Geld dabei. | Tôi không mang tiền theo.
noch | noch |  | còn, thêm | Haben Sie noch einen Wunsch? | Anh/chị cần gì nữa không?
moegen | mögen | er mag, er hat gemocht | thích | Ich mag keine Oliven. | Tôi không thích ô liu.
schmecken | schmecken | es schmeckt, es hat geschmeckt | có vị, ngon | Wie schmeckt dir die Suppe? | Súp có ngon không?
probieren | probieren | er probiert, er hat probiert | nếm thử | Probier mal den Käse! | Thử phô mai này đi!
bestellen | bestellen | er bestellt, er hat bestellt | gọi món, đặt hàng | Wir bestellen zwei Nudelsuppen. | Chúng tôi gọi hai bát phở.
verkaufen | verkaufen | er verkauft, er hat verkauft | bán | Verkaufen Sie auch Kokosnüsse? | Ở đây có bán dừa không?
finden | finden | er findet, er hat gefunden | tìm thấy, thấy rằng | Ich finde die Nudeln nicht. | Tôi không tìm thấy mì.
holen | holen | er holt, er hat geholt | đi lấy | Holst du noch Brot? | Bạn đi lấy thêm bánh mì nhé?
mitbringen | mitbringen | er bringt mit, er hat mitgebracht | mang theo | Bringst du mir Obst mit? | Mua trái cây về cho mình nhé?
wiegen | wiegen | er wiegt, er hat gewogen | cân, nặng | Die Melone wiegt fünf Kilo. | Quả dưa nặng năm ký.
schneiden | schneiden | er schneidet, er hat geschnitten | cắt, thái | Schneide bitte die Zwiebeln. | Thái hành giúp mình.
backen | backen | er backt, er hat gebacken | nướng bánh | Am Sonntag backe ich einen Kuchen. | Chủ nhật tôi nướng bánh.
braten | braten | er brät, er hat gebraten | rán, chiên | Er brät zwei Eier. | Anh ấy rán hai quả trứng.
zahlen | zahlen | er zahlt, er hat gezahlt | trả tiền | Wir möchten bitte zahlen. | Cho chúng tôi tính tiền.
vergleichen | vergleichen | er vergleicht, er hat verglichen | so sánh | Ich vergleiche immer die Preise. | Tôi luôn so sánh giá.
mehl | das Mehl |  | bột mì | Für den Teig brauchst du Mehl. | Làm bột bánh thì cần bột mì.
oel | das Öl | Öle | dầu ăn | Das Öl ist in der Küche. | Dầu ăn ở trong bếp.
nudel | die Nudel | Nudeln | mì, nui | Die Nudeln sind noch zu hart. | Mì còn cứng quá.
suppe | die Suppe | Suppen | súp, canh | Vorsicht, die Suppe ist heiß! | Cẩn thận, súp nóng!
huhn | das Huhn | Hühner | gà | Heute gibt es Huhn mit Ingwer. | Hôm nay có gà nấu gừng.
hackfleisch | das Hackfleisch |  | thịt xay | Das Hackfleisch ist vom Rind. | Thịt xay này là thịt bò.
schinken | der Schinken | Schinken | giăm bông | Ich nehme den Schinken dort. | Cho tôi giăm bông đằng kia.
speck | der Speck |  | thịt xông khói | Speck esse ich nicht. | Tôi không ăn thịt xông khói.
pfannkuchen | der Pfannkuchen | Pfannkuchen | bánh kếp | Zum Frühstück gibt es Pfannkuchen. | Bữa sáng có bánh kếp.
wuerstchen | das Würstchen | Würstchen | xúc xích nhỏ | Die Würstchen liegen auf dem Grill. | Xúc xích ở trên vỉ nướng.
gurke | die Gurke | Gurken | dưa chuột | Die Gurke ist ganz frisch. | Dưa chuột rất tươi.
karotte | die Karotte | Karotten | cà rốt | Der Hase frisst eine Karotte. | Con thỏ ăn cà rốt.
zitrone | die Zitrone | Zitronen | chanh | Tee mit Zitrone, bitte. | Cho một trà chanh.
erdbeere | die Erdbeere | Erdbeeren | dâu tây | Die Erdbeeren sind süß. | Dâu tây ngọt.
bier | das Bier | Biere | bia | Zwei Bier, bitte! | Cho hai bia!
wein | der Wein | Weine | rượu vang | Trinkst du Wein oder Wasser? | Bạn uống rượu vang hay nước?
euro | der Euro | Euro | đồng euro | Das macht zwölf Euro. | Hết mười hai euro.
geld | das Geld |  | tiền | Ich habe kein Geld dabei. | Tôi không mang tiền.
gramm | das Gramm |  | gam | Zweihundert Gramm Schinken, bitte. | Cho hai trăm gam giăm bông.
pfund | das Pfund |  | nửa ký (500 g) | Ein Pfund Erdbeeren, bitte. | Cho nửa ký dâu tây.
packung | die Packung | Packungen | gói, hộp | Nimm noch eine Packung Nudeln. | Lấy thêm một gói mì.
becher | der Becher | Becher | cốc, hũ | Der Becher ist leer. | Cái cốc rỗng rồi.
glas | das Glas | Gläser | ly, lọ | Ein Glas Milch vor dem Schlafen. | Một ly sữa trước khi ngủ.
stueck | das Stück | Stücke | miếng, cái | Möchtest du ein Stück Torte? | Bạn muốn một miếng bánh kem không?
prospekt | der Prospekt | Prospekte | tờ quảng cáo | Im Prospekt ist Reis billig. | Trong tờ quảng cáo gạo rẻ.
zettel | der Zettel | Zettel | mẩu giấy | Wo ist mein Einkaufszettel? Ach, der Zettel ist hier. | Giấy đi chợ đâu? À, mẩu giấy ở đây.
tuete | die Tüte | Tüten | túi | Brauchen Sie eine Tüte? | Anh/chị cần túi không?
kasse | die Kasse | Kassen | quầy tính tiền | An der Kasse ist es voll. | Quầy tính tiền đông quá.
markt | der Markt | Märkte | chợ | Samstags gehe ich auf den Markt. | Thứ bảy tôi đi chợ.
kundin | die Kundin | Kundinnen | khách hàng nữ | Die Kundin wartet schon. | Khách đang chờ rồi.
verkaeuferin | die Verkäuferin | Verkäuferinnen | cô bán hàng | Die Verkäuferin hilft uns. | Cô bán hàng giúp chúng tôi.
frisch | frisch |  | tươi | Ist der Fisch frisch? | Cá có tươi không?
suess | süß |  | ngọt, dễ thương | Der Kaffee ist mir zu süß. | Cà phê ngọt quá.
sauer | sauer |  | chua, giận | Die Milch ist sauer. | Sữa bị chua rồi.
lecker | lecker |  | ngon | Mmh, das riecht lecker! | Ưm, thơm ngon quá!
alles | alles |  | tất cả | Ist das alles? | Vậy là hết ạ?
viel | viel |  | nhiều | Das ist zu viel Salz. | Nhiều muối quá.
wenig | wenig |  | ít | Ich esse wenig Fleisch. | Tôi ăn ít thịt.
mineralwasser | das Mineralwasser |  | nước khoáng | Das Mineralwasser ist ohne Gas. | Nước khoáng này không ga.
apfelsaft | der Apfelsaft | Apfelsäfte | nước táo | Kinder lieben Apfelsaft. | Trẻ con mê nước táo.
kiwi | die Kiwi | Kiwis | quả kiwi | Die Kiwi ist innen grün. | Quả kiwi bên trong màu xanh.
spinat | der Spinat |  | rau bina | Mit Spinat wird man stark. | Ăn rau bina sẽ khỏe.
lauch | der Lauch |  | tỏi tây | In die Suppe kommt noch Lauch. | Súp còn cho thêm tỏi tây.
teig | der Teig | Teige | bột nhào | Der Teig muss eine Stunde ruhen. | Bột phải nghỉ một tiếng.
knoblauch | der Knoblauch |  | tỏi | Ohne Knoblauch schmeckt es fade. | Không có tỏi thì nhạt.
cent | der Cent | Cent | xu | Mir fehlen zehn Cent. | Tôi thiếu mười xu.
einkaufszettel | der Einkaufszettel | Einkaufszettel | giấy đi chợ | Auf dem Einkaufszettel steht Milch. | Trong giấy đi chợ có ghi sữa.
haette-gern | Ich hätte gern … |  | Cho tôi… (lịch sự) | Ich hätte gern einen Tee. | Cho tôi một trà.
sonst-noch | Sonst noch etwas? |  | Còn gì nữa không ạ? | Sonst noch etwas? – Nein, danke. | Còn gì nữa không ạ? – Không, cảm ơn.
etwas | etwas |  | một cái gì đó, một ít | Möchtest du etwas trinken? | Bạn muốn uống gì không?
nichts | nichts |  | không gì cả | Im Kühlschrank ist nichts. | Tủ lạnh không có gì.
mehr | mehr |  | hơn, thêm | Wir brauchen mehr Eier. | Mình cần thêm trứng.
genau | genau |  | chính xác, đúng rồi | Genau, das meine ich! | Đúng rồi, ý mình là vậy!
da | da |  | đó, có mặt | Ist noch Brot da? | Còn bánh mì không?
# wohnung | Wohnen | Nhà ở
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
gefallen | gefallen | es gefällt, es hat gefallen | làm (ai) thích | Das Kleid gefällt mir. | Tôi thích cái váy này.
suchen | suchen | er sucht, er hat gesucht | tìm | Ich suche meine Brille. | Tôi tìm cái kính.
mieten | mieten | er mietet, er hat gemietet | thuê | Wir mieten ein Haus am See. | Chúng tôi thuê nhà bên hồ.
vermieten | vermieten | er vermietet, er hat vermietet | cho thuê | Sie vermietet zwei Zimmer. | Bà ấy cho thuê hai phòng.
umziehen | umziehen | er zieht um, er ist umgezogen | chuyển nhà | Nächsten Monat ziehen wir um. | Tháng sau chúng tôi chuyển nhà.
einziehen | einziehen | er zieht ein, er ist eingezogen | dọn vào | Wann ziehst du bei mir ein? | Bao giờ bạn dọn vào ở với mình?
stehen | stehen | er steht, er hat gestanden | đứng | Die Vase steht auf dem Tisch. | Lọ hoa ở trên bàn.
liegen | liegen | er liegt, er hat gelegen | nằm | Dein Handy liegt im Bad. | Điện thoại bạn ở phòng tắm.
sitzen | sitzen | er sitzt, er hat gesessen | ngồi | Die Katze sitzt auf meinem Stuhl. | Con mèo ngồi trên ghế tôi.
haengen | hängen | er hängt, er hat gehangen | treo | Unser Foto hängt im Flur. | Ảnh chúng mình treo ở hành lang.
stellen | stellen | er stellt, er hat gestellt | đặt (đứng) | Stell die Blumen ans Fenster. | Đặt hoa cạnh cửa sổ.
legen | legen | er legt, er hat gelegt | đặt (nằm) | Leg den Schlüssel auf den Tisch. | Đặt chìa khóa lên bàn.
putzen | putzen | er putzt, er hat geputzt | lau chùi | Heute putzt du das Bad! | Hôm nay bạn lau phòng tắm!
waschen | waschen | er wäscht, er hat gewaschen | giặt, rửa | Ich wasche am Sonntag. | Chủ nhật tôi giặt đồ.
oeffnen | öffnen | er öffnet, er hat geöffnet | mở | Öffne bitte das Fenster. | Mở cửa sổ giúp mình.
schliessen | schließen | er schließt, er hat geschlossen | đóng | Schließ die Tür, es ist kalt. | Đóng cửa đi, lạnh quá.
sehen | sehen | er sieht, er hat gesehen | nhìn, thấy | Vom Balkon sehe ich den Fluss. | Từ ban công tôi thấy dòng sông.
zeigen | zeigen | er zeigt, er hat gezeigt | chỉ, cho xem | Zeig mir dein Zimmer! | Cho mình xem phòng bạn đi!
bauen | bauen | er baut, er hat gebaut | xây | Meine Eltern bauen ein Haus. | Bố mẹ tôi đang xây nhà.
arbeitszimmer | das Arbeitszimmer | Arbeitszimmer | phòng làm việc | Im Arbeitszimmer ist es ruhig. | Phòng làm việc yên tĩnh.
kinderzimmer | das Kinderzimmer | Kinderzimmer | phòng trẻ em | Das Kinderzimmer ist voller Spielzeug. | Phòng trẻ em đầy đồ chơi.
keller | der Keller | Keller | tầng hầm | Die Räder sind im Keller. | Xe đạp ở tầng hầm.
treppe | die Treppe | Treppen | cầu thang | Die Treppe hat dreißig Stufen. | Cầu thang có ba mươi bậc.
aufzug | der Aufzug | Aufzüge | thang máy | Der Aufzug fährt heute nicht. | Hôm nay thang máy không chạy.
tuer | die Tür | Türen | cửa | Wer klopft an die Tür? | Ai gõ cửa vậy?
fenster | das Fenster | Fenster | cửa sổ | Am Fenster ist es hell. | Cạnh cửa sổ sáng.
wand | die Wand | Wände | bức tường | Die Wand ist frisch gestrichen. | Bức tường mới sơn.
schluessel | der Schlüssel | Schlüssel | chìa khóa | Ich habe meinen Schlüssel verloren. | Tôi làm mất chìa khóa rồi.
apartment | das Apartment | Apartments | căn hộ nhỏ | Das Apartment hat einen Pool. | Căn hộ có hồ bơi.
raum | der Raum | Räume | căn phòng, không gian | Die Räume sind hoch. | Các phòng có trần cao.
mieter | der Mieter | Mieter | người thuê nhà | Der neue Mieter spielt Trompete. | Người thuê mới chơi kèn trumpet.
vermieter | der Vermieter | Vermieter | chủ nhà cho thuê | Der Vermieter ist freundlich. | Chủ nhà thân thiện.
nebenkosten | die Nebenkosten | nur Plural | phí phụ (điện, nước) | Die Nebenkosten sind hoch. | Phí phụ cao.
kaution | die Kaution | Kautionen | tiền cọc | Die Kaution ist zwei Monatsmieten. | Tiền cọc là hai tháng thuê.
anzeige | die Anzeige | Anzeigen | tin rao | Ich habe deine Anzeige gelesen. | Tôi đã đọc tin rao của bạn.
quadratmeter | der Quadratmeter | Quadratmeter | mét vuông | Wie viele Quadratmeter hat die Küche? | Bếp rộng bao nhiêu mét vuông?
schreibtisch | der Schreibtisch | Schreibtische | bàn làm việc | Auf dem Schreibtisch ist Chaos. | Bàn làm việc bừa bộn.
waschmaschine | die Waschmaschine | Waschmaschinen | máy giặt | Die Waschmaschine ist laut. | Máy giặt kêu to.
spiegel | der Spiegel | Spiegel | gương | Der Spiegel hängt schief. | Cái gương treo lệch.
kissen | das Kissen | Kissen | gối | Ich brauche zwei Kissen. | Tôi cần hai cái gối.
decke | die Decke | Decken | chăn | Teilen wir uns die Decke? | Mình đắp chung chăn nhé?
schmal | schmal |  | hẹp | Der Flur ist lang und schmal. | Hành lang dài và hẹp.
hoch | hoch |  | cao | Der Schrank ist zwei Meter hoch. | Cái tủ cao hai mét.
lang | lang |  | dài | Wie lang ist der Teppich? | Tấm thảm dài bao nhiêu?
modern | modern |  | hiện đại | Das Bad ist neu und modern. | Phòng tắm mới và hiện đại.
moebliert | möbliert |  | có sẵn nội thất | Ist das Zimmer möbliert? | Phòng có sẵn nội thất không?
ruhig | ruhig |  | yên tĩnh | Nachts ist die Straße ruhig. | Ban đêm đường yên tĩnh.
laut | laut |  | ồn, to | Die Musik ist zu laut. | Nhạc to quá.
gemuetlich | gemütlich |  | ấm cúng | Bei dir ist es so gemütlich. | Nhà bạn ấm cúng ghê.
sauber | sauber |  | sạch | Jetzt ist alles sauber. | Giờ mọi thứ sạch rồi.
braun | braun |  | nâu | Er hat braune Augen. | Anh ấy có mắt nâu.
grau | grau |  | xám | Der Himmel ist heute grau. | Hôm nay trời xám.
ungefaehr | ungefähr |  | khoảng chừng | Es sind ungefähr zehn Minuten. | Khoảng chừng mười phút.
sofort | sofort |  | ngay lập tức | Die Wohnung ist sofort frei. | Căn hộ trống, vào ở ngay được.
anruf | der Anruf | Anrufe | cuộc gọi | Ich warte auf deinen Anruf. | Mình chờ cuộc gọi của bạn.
geraet | das Gerät | Geräte | thiết bị, máy | Das Gerät braucht viel Strom. | Máy này tốn điện.
meter | der Meter | Meter | mét | Bis zum Strand sind es hundert Meter. | Ra bãi biển có một trăm mét.
zentimeter | der Zentimeter | Zentimeter | xăng-ti-mét | Es fehlen nur zwei Zentimeter. | Chỉ thiếu hai xăng-ti-mét.
zeitung | die Zeitung | Zeitungen | báo | Opa liest jeden Morgen Zeitung. | Sáng nào ông cũng đọc báo.
ganz | ganz |  | hoàn toàn; khá | Du bist ganz nass! | Bạn ướt hết rồi!
zu-sehr | zu |  | quá (mức) | Das Sofa ist zu groß. | Cái sofa to quá.
circa | circa |  | khoảng (ca.) | Das Zimmer kostet circa 500 Euro. | Phòng giá khoảng 500 euro.
maximal | maximal |  | tối đa | Ich zahle maximal 600 Euro. | Tôi trả tối đa 600 euro.
privat | privat |  | riêng tư, tư nhân | Das ist meine private Nummer. | Đây là số riêng của tôi.
hellblau | hellblau |  | xanh nhạt | Dein hellblaues Hemd gefällt mir. | Mình thích áo sơ mi xanh nhạt của bạn.
dunkelrot | dunkelrot |  | đỏ sẫm | Die Rosen sind dunkelrot. | Hoa hồng màu đỏ sẫm.
ab | ab |  | từ (lúc) | Ab Mai wohne ich in Köln. | Từ tháng Năm tôi ở Köln.
von | von |  | của, từ | Das ist die Wohnung von Lan. | Đây là căn hộ của Lan.
# tag | Tagesablauf | Một ngày
aufstehen | aufstehen | er steht auf, er ist aufgestanden | thức dậy | Ich stehe um sechs Uhr auf. | Tôi dậy lúc sáu giờ.
fruehstuecken | frühstücken | er frühstückt, er hat gefrühstückt | ăn sáng | Am Sonntag frühstücken wir lange. | Chủ nhật chúng tôi ăn sáng rất lâu.
arbeiten | arbeiten | er arbeitet, er hat gearbeitet | làm việc | Er arbeitet bei der Post. | Anh ấy làm ở bưu điện.
kochen | kochen | er kocht, er hat gekocht | nấu ăn | Heute koche ich Pho. | Hôm nay tôi nấu phở.
essen | essen | er isst, er hat gegessen | ăn | Isst du gern scharf? | Bạn thích ăn cay không?
trinken | trinken | er trinkt, er hat getrunken | uống | Wir trinken abends Tee. | Buổi tối chúng tôi uống trà.
schlafen | schlafen | er schläft, er hat geschlafen | ngủ | Das Baby schläft schon. | Em bé ngủ rồi.
einkaufen | einkaufen | er kauft ein, er hat eingekauft | đi mua sắm | Samstags kaufe ich ein. | Thứ Bảy tôi đi mua đồ.
aufraeumen | aufräumen | er räumt auf, er hat aufgeräumt | dọn dẹp | Räumst du bitte dein Zimmer auf? | Bạn dọn phòng nhé?
anrufen | anrufen | er ruft an, er hat angerufen | gọi điện | Ruf mich später an! | Lát gọi cho mình nhé!
fernsehen | fernsehen | er sieht fern, er hat ferngesehen | xem ti-vi | Am Abend sehen wir fern. | Buổi tối chúng tôi xem ti-vi.
spazieren-gehen | spazieren gehen | er geht spazieren, er ist spazieren gegangen | đi dạo | Nach dem Essen gehen wir spazieren. | Ăn xong chúng tôi đi dạo.
hoeren | hören | er hört, er hat gehört | nghe | Ich höre gern Podcasts. | Tôi thích nghe podcast.
machen | machen | er macht, er hat gemacht | làm | Was machst du gerade? | Bạn đang làm gì đấy?
spielen | spielen | er spielt, er hat gespielt | chơi | Die Kinder spielen draußen. | Bọn trẻ chơi ngoài trời.
anfangen | anfangen | er fängt an, er hat angefangen | bắt đầu | Der Film fängt gleich an. | Phim sắp bắt đầu.
enden | enden | es endet, es hat geendet | kết thúc | Die Schule endet um eins. | Trường tan lúc một giờ.
abholen | abholen | er holt ab, er hat abgeholt | đón | Ich hole dich vom Bahnhof ab. | Mình đón bạn ở ga nhé.
bringen | bringen | er bringt, er hat gebracht | mang, đưa | Bringst du mir ein Wasser? | Mang giúp mình cốc nước nhé?
fragen | fragen | er fragt, er hat gefragt | hỏi | Darf ich dich etwas fragen? | Mình hỏi bạn một chút được không?
antworten | antworten | er antwortet, er hat geantwortet | trả lời | Warum antwortest du nicht? | Sao bạn không trả lời?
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
aufwachen | aufwachen | er wacht auf, er ist aufgewacht | thức giấc | Ich wache oft nachts auf. | Tôi hay thức giấc ban đêm.
einschlafen | einschlafen | er schläft ein, er ist eingeschlafen | ngủ thiếp đi | Beim Film schläft sie immer ein. | Xem phim là cô ấy ngủ thiếp đi.
duschen | duschen | er duscht, er hat geduscht | tắm vòi sen | Ich dusche lieber am Abend. | Tôi thích tắm buổi tối hơn.
sich-anziehen | sich anziehen | er zieht sich an, er hat sich angezogen | mặc đồ | Zieh dich warm an! | Mặc ấm vào nhé!
gehen | gehen | er geht, er ist gegangen | đi (bộ) | Gehen wir nach Hause? | Mình về nhà nhé?
weggehen | weggehen | er geht weg, er ist weggegangen | đi khỏi, ra ngoài | Geh noch nicht weg! | Khoan đi đã!
ausgehen | ausgehen | er geht aus, er ist ausgegangen | đi chơi | Heute gehen wir zu zweit aus. | Hôm nay hai đứa mình đi chơi.
ankommen | ankommen | er kommt an, er ist angekommen | đến nơi | Wann kommst du in Berlin an? | Mấy giờ bạn tới Berlin?
abfahren | abfahren | er fährt ab, er ist abgefahren | khởi hành | Der letzte Bus fährt um elf ab. | Chuyến xe buýt cuối chạy lúc mười một giờ.
zurueckkommen | zurückkommen | er kommt zurück, er ist zurückgekommen | quay về | Komm bald zurück! | Về sớm nhé!
beginnen | beginnen | er beginnt, er hat begonnen | bắt đầu | Der Film beginnt gleich. | Phim sắp bắt đầu.
dauern | dauern | es dauert, es hat gedauert | kéo dài | Das dauert nur fünf Minuten. | Chỉ mất năm phút thôi.
vorbereiten | vorbereiten | er bereitet vor, er hat vorbereitet | chuẩn bị | Ich bereite das Abendessen vor. | Tôi chuẩn bị bữa tối.
abwaschen | abwaschen | er wäscht ab, er hat abgewaschen | rửa bát | Du kochst, ich wasche ab. | Bạn nấu, mình rửa bát.
chatten | chatten | er chattet, er hat gechattet | nhắn tin, chat | Wir chatten bis Mitternacht. | Chúng mình nhắn tin tới nửa đêm.
schicken | schicken | er schickt, er hat geschickt | gửi | Schick mir ein Foto von dir! | Gửi mình một tấm ảnh của bạn đi!
sich-ausruhen | sich ausruhen | er ruht sich aus, er hat sich ausgeruht | nghỉ ngơi | Ruh dich ein bisschen aus. | Bạn nghỉ một chút đi.
sich-beeilen | sich beeilen | er beeilt sich, er hat sich beeilt | nhanh lên, vội | Beeil dich, wir sind spät dran! | Nhanh lên, mình trễ rồi!
planen | planen | er plant, er hat geplant | lên kế hoạch | Was planst du für Samstag? | Thứ bảy bạn định làm gì?
absagen | absagen | er sagt ab, er hat abgesagt | hủy hẹn | Ich muss leider absagen. | Tiếc là mình phải hủy hẹn.
fruehstueck | das Frühstück | Frühstücke | bữa sáng | Das Frühstück steht schon bereit. | Bữa sáng dọn sẵn rồi.
mittagessen | das Mittagessen | Mittagessen | bữa trưa | Zum Mittagessen gibt es Reis. | Bữa trưa có cơm.
abendessen | das Abendessen | Abendessen | bữa tối | Danke für das leckere Abendessen. | Cảm ơn vì bữa tối ngon.
arbeit | die Arbeit | Arbeiten | công việc | Nach der Arbeit bin ich müde. | Sau giờ làm tôi mệt.
buero | das Büro | Büros | văn phòng | Sie ist noch im Büro. | Cô ấy còn ở văn phòng.
kindergarten | der Kindergarten | Kindergärten | nhà trẻ | Mein Sohn liebt den Kindergarten. | Con trai tôi thích nhà trẻ.
geschaeft | das Geschäft | Geschäfte | cửa hàng | Sonntags sind die Geschäfte zu. | Chủ nhật cửa hàng đóng cửa.
praxis | die Praxis | Praxen | phòng khám | Die Praxis ist im ersten Stock. | Phòng khám ở lầu một.
bibliothek | die Bibliothek | Bibliotheken | thư viện | In der Bibliothek lerne ich besser. | Ở thư viện tôi học tốt hơn.
kino | das Kino | Kinos | rạp phim | Kommst du mit ins Kino? | Đi xem phim với mình không?
party | die Party | Partys | bữa tiệc | Die Party war super! | Bữa tiệc tuyệt lắm!
minute | die Minute | Minuten | phút | Noch eine Minute! | Một phút nữa thôi!
stunde | die Stunde | Stunden | giờ (tiếng) | Wir haben zwei Stunden telefoniert. | Chúng mình đã gọi hai tiếng.
wecker | der Wecker | Wecker | đồng hồ báo thức | Mein Wecker klingelt um sechs. | Báo thức của tôi reo lúc sáu giờ.
kalender | der Kalender | Kalender | lịch | Das steht in meinem Kalender. | Cái đó có trong lịch của tôi.
oeffnungszeit | die Öffnungszeit | Öffnungszeiten | giờ mở cửa | Die Öffnungszeiten stehen an der Tür. | Giờ mở cửa ghi trên cửa.
feiertag | der Feiertag | Feiertage | ngày lễ | Morgen ist Feiertag, schlaf aus! | Mai là ngày lễ, ngủ đã đi!
jeder | jeder |  | mỗi | Ich denke jeden Tag an dich. | Ngày nào mình cũng nghĩ tới bạn.
naechste | nächste |  | kế tiếp, tới | Wir sehen uns nächste Woche. | Tuần sau mình gặp nhau.
immer | immer |  | luôn luôn | Du bist immer pünktlich. | Bạn lúc nào cũng đúng giờ.
manchmal | manchmal |  | thỉnh thoảng | Manchmal koche ich koreanisch. | Thỉnh thoảng tôi nấu món Hàn.
nie | nie |  | không bao giờ | Er frühstückt nie. | Anh ấy không bao giờ ăn sáng.
danach | danach |  | sau đó | Erst duschen, danach schlafen. | Tắm trước, sau đó ngủ.
zuerst | zuerst |  | trước tiên | Zuerst trinke ich einen Tee. | Trước tiên tôi uống trà.
lange | lange |  | lâu | Musst du heute lange arbeiten? | Hôm nay bạn phải làm lâu không?
von-bis | von … bis |  | từ … đến | Ich arbeite von acht bis fünf. | Tôi làm từ tám giờ đến năm giờ.
nach | nach |  | sau; tới (nơi chốn) | Nach dem Essen trinke ich Kaffee. | Sau bữa ăn tôi uống cà phê.
vor | vor |  | trước | Es ist fünf vor acht. | Bây giờ là tám giờ kém năm.
mit | mit |  | với, cùng | Ich möchte mit dir reisen. | Mình muốn đi du lịch với bạn.
fertig | fertig |  | xong | Bist du endlich fertig? | Bạn xong chưa vậy?
wach | wach |  | thức, tỉnh | Bist du noch wach? | Bạn còn thức không?
praesentation | die Präsentation | Präsentationen | bài thuyết trình | Die Präsentation dauert zehn Minuten. | Bài thuyết trình dài mười phút.
intensivkurs | der Intensivkurs | Intensivkurse | khóa cấp tốc | Der Intensivkurs ist anstrengend. | Khóa cấp tốc rất mệt.
pizza | die Pizza | Pizzen | pizza | Heute bestellen wir Pizza. | Hôm nay mình gọi pizza.
kita | die Kita | Kitas | nhà trẻ | Die Kita macht um vier zu. | Nhà trẻ đóng cửa lúc bốn giờ.
beispiel | das Beispiel | Beispiele | ví dụ | Hast du ein Beispiel? | Bạn có ví dụ không?
zum-beispiel | zum Beispiel |  | ví dụ như | Ich mag Obst, zum Beispiel Mango. | Tôi thích trái cây, ví dụ như xoài.
uhrzeit | die Uhrzeit | Uhrzeiten | giờ giấc | Welche Uhrzeit passt dir? | Giờ nào tiện cho bạn?
wie-spaet | Wie spät ist es? |  | Mấy giờ rồi? | Wie spät ist es? – Kurz vor neun. | Mấy giờ rồi? – Gần chín giờ.
passen | passen | es passt, es hat gepasst | hợp, tiện | Passt dir Samstag? | Thứ bảy bạn tiện không?
erst | erst |  | mới (chỉ) | Es ist erst sechs Uhr. | Mới có sáu giờ.
kurz | kurz |  | ngắn, một chút | Ich bin nur kurz weg. | Mình đi một chút thôi.
gleich | gleich |  | ngay, sắp | Ich bin gleich bei dir. | Mình tới chỗ bạn ngay.
wieder | wieder |  | lại, lần nữa | Wann sehen wir uns wieder? | Bao giờ mình gặp lại?
total | total |  | hoàn toàn, cực kỳ | Ich bin total müde. | Mình mệt cực kỳ.
am | am |  | vào (ngày, buổi) | Am Sonntag schlafe ich lange. | Chủ nhật tôi ngủ lâu.
nach-hause | nach Hause |  | về nhà | Kommst du bald nach Hause? | Bạn sắp về nhà chưa?
# freizeit | Wetter und Hobbys | Thời tiết và sở thích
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
regnen | regnen | es regnet, es hat geregnet | mưa (động từ) | Regnet es bei dir auch? | Chỗ bạn cũng mưa à?
schneien | schneien | es schneit, es hat geschneit | tuyết rơi | Schau, es schneit! | Nhìn kìa, tuyết rơi!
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
lesen | lesen | er liest, er hat gelesen | đọc | Liest du gern Comics? | Bạn thích đọc truyện tranh không?
schwimmen | schwimmen | er schwimmt, er ist geschwommen | bơi | Ich kann nicht schwimmen. | Tôi không biết bơi.
tanzen | tanzen | er tanzt, er hat getanzt | nhảy, khiêu vũ | Wollen wir tanzen? | Mình nhảy nhé?
wandern | wandern | er wandert, er ist gewandert | đi bộ đường dài | Wir wandern in den Bergen. | Chúng tôi leo núi.
fahren | fahren | er fährt, er ist gefahren | đi (bằng xe), lái | Der Zug fährt nach München. | Tàu đi München.
treffen | treffen | er trifft, er hat getroffen | gặp | Heute treffe ich Lan. | Hôm nay tôi gặp Lan.
nehmen | nehmen | er nimmt, er hat genommen | lấy, chọn | Ich nehme den Bus. | Tôi đi xe buýt.
vergessen | vergessen | er vergisst, er hat vergessen | quên | Ich vergesse dich nie. | Mình không bao giờ quên bạn.
doch | doch |  | có chứ | Liebst du mich nicht? – Doch! | Không yêu em/anh à? – Có chứ!
oft | oft |  | thường xuyên | Wir schreiben uns oft. | Chúng mình hay nhắn cho nhau.
leider | leider |  | đáng tiếc | Leider habe ich keine Zeit. | Tiếc là tôi không có thời gian.
scheinen | scheinen | er scheint, er hat geschienen | chiếu sáng | Der Mond scheint ins Zimmer. | Trăng chiếu vào phòng.
bleiben | bleiben | er bleibt, er ist geblieben | ở lại | Bleib noch ein bisschen! | Ở lại thêm chút nữa đi!
steigen | steigen | er steigt, er ist gestiegen | tăng, leo | Wir steigen auf den Turm. | Chúng tôi leo lên tháp.
grillen | grillen | er grillt, er hat gegrillt | nướng (ngoài trời) | Bei Sonne grillen wir im Park. | Trời nắng thì chúng tôi nướng ở công viên.
sammeln | sammeln | er sammelt, er hat gesammelt | sưu tầm | Mein Opa sammelt Münzen. | Ông tôi sưu tầm tiền xu.
fotografieren | fotografieren | er fotografiert, er hat fotografiert | chụp ảnh | Darf ich dich fotografieren? | Mình chụp bạn được không?
singen | singen | er singt, er hat gesungen | hát | Du singst unter der Dusche! | Bạn hát khi đang tắm!
reiten | reiten | er reitet, er ist geritten | cưỡi ngựa | Sie reitet seit der Kindheit. | Cô ấy cưỡi ngựa từ nhỏ.
joggen | joggen | er joggt, er ist gejoggt | chạy bộ | Morgens jogge ich am Fluss. | Sáng tôi chạy bộ ven sông.
reisen | reisen | er reist, er ist gereist | du lịch | Wir reisen gern mit dem Zug. | Chúng tôi thích đi du lịch bằng tàu.
fliegen | fliegen | er fliegt, er ist geflogen | bay | Im Dezember fliegen wir nach Hause. | Tháng mười hai chúng tôi bay về nhà.
feiern | feiern | er feiert, er hat gefeiert | ăn mừng | Wie feiert ihr Neujahr? | Các bạn đón năm mới thế nào?
einladen | einladen | er lädt ein, er hat eingeladen | mời | Ich lade dich zum Essen ein. | Mình mời bạn đi ăn.
schenken | schenken | er schenkt, er hat geschenkt | tặng | Was schenkst du deiner Mutter? | Bạn tặng mẹ gì?
gewinnen | gewinnen | er gewinnt, er hat gewonnen | thắng | Du gewinnst immer beim Kartenspiel! | Đánh bài lúc nào bạn cũng thắng!
verlieren | verlieren | er verliert, er hat verloren | thua, mất | Ich verliere nicht gern. | Tôi không thích thua.
trainieren | trainieren | er trainiert, er hat trainiert | tập luyện | Er trainiert für den Marathon. | Anh ấy tập chạy marathon.
surfen | surfen | er surft, er hat gesurft | lướt (mạng, sóng) | Abends surfe ich im Internet. | Tối tôi lướt mạng.
telefonieren | telefonieren | er telefoniert, er hat telefoniert | nói chuyện điện thoại | Telefonieren wir heute Abend? | Tối nay gọi điện nhé?
sich-unterhalten | sich unterhalten | er unterhält sich, er hat sich unterhalten | trò chuyện | Wir unterhalten uns oft stundenlang. | Chúng tôi hay trò chuyện hàng giờ.
sich-interessieren | sich interessieren | er interessiert sich, er hat sich interessiert | quan tâm | Interessierst du dich für Kunst? | Bạn có quan tâm nghệ thuật không?
traeumen | träumen | er träumt, er hat geträumt | mơ | Ich träume oft von dir. | Mình hay mơ thấy bạn.
wetterbericht | der Wetterbericht | Wetterberichte | dự báo thời tiết | Der Wetterbericht war falsch. | Dự báo thời tiết sai rồi.
himmel | der Himmel |  | bầu trời | Der Himmel ist voller Sterne. | Bầu trời đầy sao.
jahreszeit | die Jahreszeit | Jahreszeiten | mùa | Welche Jahreszeit magst du? | Bạn thích mùa nào?
gewitter | das Gewitter | Gewitter | cơn giông | Bei Gewitter habe ich Angst. | Có giông là tôi sợ.
berg | der Berg | Berge | núi | Auf dem Berg liegt Schnee. | Trên núi có tuyết.
meer | das Meer | Meere | biển | Das Meer ist heute ruhig. | Hôm nay biển lặng.
see | der See | Seen | hồ | Im See kann man baden. | Trong hồ tắm được.
wald | der Wald | Wälder | rừng | Im Wald ist es kühl. | Trong rừng mát.
strand | der Strand | Strände | bãi biển | Wir liegen den ganzen Tag am Strand. | Cả ngày chúng tôi nằm ở bãi biển.
urlaub | der Urlaub | Urlaube | kỳ nghỉ | Endlich Urlaub! | Cuối cùng cũng được nghỉ!
sport | der Sport |  | thể thao | Machst du viel Sport? | Bạn tập thể thao nhiều không?
tennis | das Tennis |  | quần vợt | Tennis ist mir zu teuer. | Quần vợt đắt quá với tôi.
klavier | das Klavier | Klaviere | đàn piano | Er lernt seit einem Jahr Klavier. | Anh ấy học piano một năm rồi.
lied | das Lied | Lieder | bài hát | Das ist unser Lied! | Đây là bài hát của chúng mình!
konzert | das Konzert | Konzerte | buổi hòa nhạc | Das Konzert war ausverkauft. | Buổi hòa nhạc bán hết vé.
krimi | der Krimi | Krimis | truyện, phim trinh thám | Vor dem Schlafen lese ich einen Krimi. | Trước khi ngủ tôi đọc truyện trinh thám.
karte | die Karte | Karten | vé, thẻ, bản đồ | Ich habe zwei Karten fürs Konzert. | Mình có hai vé hòa nhạc.
verein | der Verein | Vereine | câu lạc bộ, hội | In welchem Verein spielst du? | Bạn chơi ở câu lạc bộ nào?
geschenk | das Geschenk | Geschenke | món quà | Mach dein Geschenk auf! | Mở quà đi!
portion | die Portion | Portionen | suất ăn | Die Portion ist riesig. | Suất ăn to khổng lồ.
bewoelkt | bewölkt |  | nhiều mây | Morgen bleibt es bewölkt. | Mai trời vẫn nhiều mây.
kuehl | kühl |  | mát | Am Abend wird es kühl. | Buổi tối trời mát.
nass | nass |  | ướt | Meine Schuhe sind ganz nass. | Giày tôi ướt hết.
trocken | trocken |  | khô | Im Zelt ist es trocken. | Trong lều thì khô.
angenehm | angenehm |  | dễ chịu | Der Wind ist heute angenehm. | Gió hôm nay dễ chịu.
langweilig | langweilig |  | chán | Ohne dich ist es langweilig. | Không có bạn thì chán lắm.
wichtig | wichtig |  | quan trọng | Du bist mir wichtig. | Bạn quan trọng với mình.
vielleicht | vielleicht |  | có lẽ | Vielleicht regnet es morgen. | Có lẽ mai trời mưa.
gern | gern |  | thích (làm gì) | Ich tanze gern mit dir. | Mình thích nhảy với bạn.
lieber | lieber |  | thích hơn | Ich bleibe lieber zu Hause. | Mình thích ở nhà hơn.
besonders | besonders |  | đặc biệt là | Heute bist du besonders schön. | Hôm nay bạn đặc biệt đẹp.
warum | warum |  | tại sao | Warum lachst du? | Sao bạn cười?
mitte | die Mitte |  | ở giữa | In der Mitte ist noch ein Platz. | Ở giữa còn một chỗ.
radio | das Radio | Radios | đài radio | Im Auto höre ich Radio. | Trên xe tôi nghe radio.
internet | das Internet |  | mạng internet | Das Internet ist heute langsam. | Hôm nay mạng chậm.
smartphone | das Smartphone | Smartphones | điện thoại thông minh | Leg mal dein Smartphone weg! | Bỏ điện thoại xuống đi!
pommes | die Pommes | nur Plural | khoai tây chiên | Teilen wir uns die Pommes? | Mình ăn chung khoai chiên nhé?
hamburger | der Hamburger | Hamburger | bánh hamburger | Der Hamburger ist ohne Käse. | Bánh hamburger này không phô mai.
speise | die Speise | Speisen | món ăn | Warme Speisen gibt es ab zwölf. | Món nóng có từ mười hai giờ.
ketchup | das Ketchup | Ketchups | tương cà | Nicht so viel Ketchup! | Đừng cho nhiều tương cà thế!
cola | die Cola | Colas | cola | Eine Cola mit Eis, bitte. | Cho một cola đá.
grill | der Grill | Grills | vỉ nướng | Ist der Grill schon heiß? | Vỉ nướng nóng chưa?
wuerfel | der Würfel | Würfel | xúc xắc | Der Würfel zeigt eine Sechs. | Xúc xắc ra mặt sáu.
schach | das Schach |  | cờ vua | Beim Schach verliere ich immer. | Chơi cờ vua tôi toàn thua.
lieblingsfilm | der Lieblingsfilm | Lieblingsfilme | phim yêu thích | Unser Lieblingsfilm ist uralt. | Phim yêu thích của chúng mình cũ lắm rồi.
losgehen | losgehen | er geht los, er ist losgegangen | lên đường, bắt đầu | Komm, wir gehen los! | Đi thôi, mình lên đường!
es-gibt | es gibt |  | có (tồn tại) | Es gibt hier viele Cafés. | Ở đây có nhiều quán cà phê.
ueberall | überall |  | khắp nơi | Überall liegt Schnee. | Khắp nơi có tuyết.
plus | plus |  | cộng; dương | Draußen sind es plus zehn Grad. | Ngoài trời dương mười độ.
minus | minus |  | trừ; âm | In Sapa sind es minus zwei Grad. | Ở Sa Pa âm hai độ.
dumm | dumm |  | ngốc, dở | So ein dummer Fehler! | Lỗi ngớ ngẩn quá!
macht-spass | Das macht Spaß |  | vui thật | Das macht Spaß mit dir! | Làm cái này với bạn vui thật!
# schule | Schule | Trường học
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
koennen | können | er kann, er hat gekonnt | có thể, biết | Kannst du mir helfen? | Bạn giúp mình được không?
wollen | wollen | er will, er hat gewollt | muốn | Ich will bei dir sein. | Mình muốn ở bên bạn.
muessen | müssen | er muss, er hat gemusst | phải | Ich muss heute lange arbeiten. | Hôm nay tôi phải làm muộn.
helfen | helfen | er hilft, er hat geholfen | giúp | Er hilft seiner Schwester. | Anh ấy giúp em gái.
verstehen | verstehen | er versteht, er hat verstanden | hiểu | Das verstehe ich gut. | Điều đó tôi hiểu mà.
wissen | wissen | er weiß, er hat gewusst | biết | Ich weiß es leider nicht. | Tiếc là tôi không biết.
warten | warten | er wartet, er hat gewartet | chờ | Warte, ich komme mit! | Chờ đã, mình đi cùng!
bezahlen | bezahlen | er bezahlt, er hat bezahlt | trả tiền | Heute bezahle ich. | Hôm nay để mình trả.
besuchen | besuchen | er besucht, er hat besucht | thăm | Im Sommer besuche ich dich. | Mùa hè mình sang thăm bạn.
wecken | wecken | er weckt, er hat geweckt | đánh thức | Weckst du mich um sieben? | Bảy giờ gọi mình dậy nhé?
malen | malen | er malt, er hat gemalt | vẽ | Das Mädchen malt ein Pferd. | Cô bé vẽ con ngựa.
gestern | gestern |  | hôm qua | Gestern habe ich lange geschlafen. | Hôm qua tôi ngủ rất lâu.
heute | heute |  | hôm nay | Heute ist unser Jahrestag! | Hôm nay là ngày kỷ niệm của chúng mình!
morgen | morgen |  | ngày mai | Morgen fliege ich nach Vietnam. | Ngày mai tôi bay về Việt Nam.
zu-hause | zu Hause |  | ở nhà | Bist du schon zu Hause? | Bạn về đến nhà chưa?
tut-mir-leid | Tut mir leid |  | xin lỗi, rất tiếc | Tut mir leid, ich bin zu spät. | Xin lỗi, mình đến muộn.
ueben | üben | er übt, er hat geübt | luyện tập | Wir üben zusammen Deutsch. | Chúng mình cùng luyện tiếng Đức.
duerfen | dürfen | er darf, er hat gedurft | được phép | Darf ich kurz stören? | Mình làm phiền chút được không?
sollen | sollen | er soll, er hat gesollt | nên, được bảo phải | Soll ich dir helfen? | Mình giúp bạn nhé?
erklaeren | erklären | er erklärt, er hat erklärt | giải thích | Kannst du mir den Dativ erklären? | Giải thích cách ba cho mình được không?
zuhoeren | zuhören | er hört zu, er hat zugehört | lắng nghe | Du hörst mir nie zu! | Bạn chẳng bao giờ nghe mình nói!
ansehen | ansehen | er sieht an, er hat angesehen | xem, nhìn | Sieh mich bitte an. | Nhìn mình đi.
nachsprechen | nachsprechen | er spricht nach, er hat nachgesprochen | nói theo | Die Kinder sprechen das Wort nach. | Bọn trẻ nói theo từ đó.
ergaenzen | ergänzen | er ergänzt, er hat ergänzt | điền, bổ sung | In Aufgabe zwei ergänze ich die Verben. | Bài hai tôi điền động từ.
ankreuzen | ankreuzen | er kreuzt an, er hat angekreuzt | đánh dấu chéo | Ich habe A angekreuzt. | Tôi đã chọn A.
zuordnen | zuordnen | er ordnet zu, er hat zugeordnet | ghép cho đúng | Welches Bild ordnest du dem Text zu? | Bạn ghép hình nào với bài đọc?
notieren | notieren | er notiert, er hat notiert | ghi lại | Ich notiere mir die Nummer. | Tôi ghi lại số.
markieren | markieren | er markiert, er hat markiert | đánh dấu | Sie markiert neue Wörter gelb. | Cô ấy đánh dấu từ mới màu vàng.
erzaehlen | erzählen | er erzählt, er hat erzählt | kể | Erzähl mir von deinem Tag! | Kể mình nghe ngày của bạn đi!
zeichnen | zeichnen | er zeichnet, er hat gezeichnet | vẽ (bút chì) | Er zeichnet ein Haus. | Anh ấy vẽ ngôi nhà.
raten | raten | er rät, er hat geraten | đoán; khuyên | Rate mal, wer kommt! | Đoán xem ai tới!
verbinden | verbinden | er verbindet, er hat verbunden | nối | Die Brücke verbindet zwei Städte. | Cây cầu nối hai thành phố.
korrigieren | korrigieren | er korrigiert, er hat korrigiert | sửa lỗi | Korrigierst du meine E-Mail? | Sửa email giúp mình nhé?
aussprechen | aussprechen | er spricht aus, er hat ausgesprochen | phát âm | Wie spricht man das aus? | Từ này phát âm sao?
denken | denken | er denkt, er hat gedacht | nghĩ | Denkst du an mich? | Bạn có nghĩ tới mình không?
sich-erinnern | sich erinnern | er erinnert sich, er hat sich erinnert | nhớ lại | Erinnerst du dich an unser erstes Treffen? | Bạn nhớ lần đầu mình gặp không?
leihen | leihen | er leiht, er hat geliehen | cho mượn | Leihst du mir deinen Stift? | Cho mình mượn bút nhé?
mitkommen | mitkommen | er kommt mit, er ist mitgekommen | đi cùng | Wer kommt mit? | Ai đi cùng?
losfahren | losfahren | er fährt los, er ist losgefahren | xuất phát | Um sieben fahren wir los. | Bảy giờ mình xuất phát.
aufmachen | aufmachen | er macht auf, er hat aufgemacht | mở ra | Macht bitte die Bücher auf. | Các em mở sách ra.
zumachen | zumachen | er macht zu, er hat zugemacht | đóng lại | Mach die Augen zu! | Nhắm mắt lại!
bestehen | bestehen | er besteht, er hat bestanden | đậu, vượt qua | Ich habe den Test bestanden! | Mình đậu bài kiểm tra rồi!
laufen | laufen | er läuft, er ist gelaufen | chạy, đi bộ | Wir laufen zur Schule. | Chúng tôi đi bộ tới trường.
uebung | die Übung | Übungen | bài luyện tập | Diese Übung ist leicht. | Bài này dễ.
diktat | das Diktat | Diktate | bài chính tả | Im Diktat hatte ich zwei Fehler. | Bài chính tả tôi sai hai lỗi.
gespraech | das Gespräch | Gespräche | cuộc trò chuyện | Das war ein gutes Gespräch. | Đó là một cuộc trò chuyện hay.
bild | das Bild | Bilder | bức tranh, hình | Auf dem Bild ist ein Elefant. | Trong hình có con voi.
lektion | die Lektion | Lektionen | bài học | Morgen kommt Lektion acht. | Mai học bài tám.
seite | die Seite | Seiten | trang | Auf welcher Seite sind wir? | Mình đang ở trang mấy?
woerterbuch | das Wörterbuch | Wörterbücher | từ điển | Das steht im Wörterbuch. | Cái đó có trong từ điển.
grammatik | die Grammatik | Grammatiken | ngữ pháp | Die Grammatik ist logisch. | Ngữ pháp logic.
verb | das Verb | Verben | động từ | Das Verb steht am Ende. | Động từ đứng cuối.
regel | die Regel | Regeln | quy tắc | Gibt es dafür eine Regel? | Cái này có quy tắc không?
mathe | die Mathematik |  | môn toán | Mathematik war mein Lieblingsfach. | Toán từng là môn tôi thích nhất.
note | die Note | Noten | điểm số | Sie hat nur gute Noten. | Cô ấy toàn điểm tốt.
kollege | der Kollege | Kollegen | đồng nghiệp | Mein Kollege ist krank. | Đồng nghiệp tôi bị ốm.
aerztin | die Ärztin | Ärztinnen | bác sĩ nữ | Die Ärztin hat heute keine Zeit. | Hôm nay bác sĩ bận.
schwimmbad | das Schwimmbad | Schwimmbäder | hồ bơi | Im Juli sind wir oft im Schwimmbad. | Tháng bảy chúng tôi hay ra hồ bơi.
eintritt | der Eintritt | Eintritte | vé vào cửa | Der Eintritt ist heute frei. | Hôm nay vào cửa miễn phí.
kilometer | der Kilometer | Kilometer | ki-lô-mét | Noch drei Kilometer! | Còn ba cây số nữa!
fahrkarte | die Fahrkarte | Fahrkarten | vé tàu xe | Ohne Fahrkarte wird es teuer. | Không có vé là tốn tiền đấy.
leicht | leicht |  | dễ, nhẹ | Deutsch ist nicht leicht. | Tiếng Đức không dễ.
schwer | schwer |  | khó, nặng | Dein Koffer ist schwer! | Vali của bạn nặng quá!
einfach | einfach |  | đơn giản | Die Lösung ist einfach. | Lời giải đơn giản.
fleissig | fleißig |  | chăm chỉ | Du bist heute aber fleißig! | Hôm nay bạn chăm quá!
nervoes | nervös |  | hồi hộp | Vor Prüfungen bin ich nervös. | Trước kỳ thi tôi hồi hộp.
schade | schade |  | tiếc quá | Du kommst nicht? Schade! | Bạn không tới à? Tiếc quá!
endlich | endlich |  | cuối cùng cũng | Endlich bist du da! | Cuối cùng bạn cũng tới!
allein | allein |  | một mình | Lernst du lieber allein? | Bạn thích học một mình hơn à?
weil | weil |  | vì, bởi vì | Ich lerne Deutsch, weil ich dich liebe. | Anh/em học tiếng Đức vì yêu em/anh.
gute-besserung | Gute Besserung |  | chúc mau khỏe | Du bist krank? Gute Besserung! | Bạn ốm à? Chúc mau khỏe!
team | das Team | Teams | đội, nhóm | Du und ich sind ein gutes Team. | Bạn và mình là một đội ăn ý.
ski | der Ski | Ski | ván trượt tuyết | Kannst du Ski fahren? | Bạn biết trượt tuyết không?
grundschule | die Grundschule | Grundschulen | trường tiểu học | In der Grundschule war ich faul. | Hồi tiểu học tôi lười.
sprachschule | die Sprachschule | Sprachschulen | trường ngoại ngữ | Die Sprachschule ist am Markt. | Trường ngoại ngữ ở cạnh chợ.
sekretariat | das Sekretariat | Sekretariate | văn phòng trường | Das Sekretariat öffnet um neun. | Văn phòng trường mở lúc chín giờ.
kommunikation | die Kommunikation |  | sự giao tiếp | In der Liebe ist Kommunikation wichtig. | Trong tình yêu, giao tiếp rất quan trọng.
loesung | die Lösung | Lösungen | lời giải | Hast du die Lösung gefunden? | Bạn tìm ra lời giải chưa?
partner | der Partner | Partner | bạn đời, bạn cùng cặp | Mein Partner kocht, ich esse. | Bạn đời tôi nấu, tôi ăn.
partnerin | die Partnerin | Partnerinnen | bạn đời, bạn cùng cặp (nữ) | Ich übe mit meiner Partnerin. | Tôi luyện tập với bạn cùng cặp.
thema | das Thema | Themen | chủ đề | Das Thema heute ist Liebe. | Chủ đề hôm nay là tình yêu.
sich-anmelden | sich anmelden | er meldet sich an, er hat sich angemeldet | đăng ký (tham gia) | Ich melde mich zum Kurs an. | Tôi đăng ký khóa học.
variieren | variieren | er variiert, er hat variiert | thay đổi đi | Variiere deine Sätze ein bisschen. | Thay đổi câu một chút đi.
prima | prima |  | tuyệt, tốt lắm | Das hast du prima gemacht! | Bạn làm tốt lắm!
was-ist-los | Was ist los? |  | Có chuyện gì vậy? | Du weinst ja! Was ist los? | Bạn khóc kìa! Có chuyện gì vậy?
auf-jeden-fall | auf jeden Fall |  | chắc chắn | Ich komme auf jeden Fall. | Mình chắc chắn sẽ tới.
auf-keinen-fall | auf keinen Fall |  | tuyệt đối không | Das darfst du auf keinen Fall vergessen! | Bạn tuyệt đối không được quên điều đó!
gar-nicht | gar nicht |  | hoàn toàn không | Das ist gar nicht schwer. | Cái này không khó chút nào.
`);

const cards = lessons.flatMap((lesson) => lesson.cards), sentences = parseSentences("de", cards, DE_ORDERS);

export const deck: Deck = {
  title: "tiếng Đức",
  speech: "de-DE",
  articles,
  lessons,
  sentences,
  grammar: parseGrammar("de", lessons.map((lesson) => lesson.id), cards, sentences, DE_GRAMMAR),
  frames: parseFrames("de", cards, DE_FRAMES),
  frameNeeds: DE_FRAME_NEEDS,
  checks: parseChecks("de", lessons.map((lesson) => lesson.id), DE_CHECKS),
};
