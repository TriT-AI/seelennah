/**
 * Khuôn của động từ: đi với cách nào, giới từ nào. Mỗi dòng: mã thẻ | khuôn | nghĩa | câu | nghĩa câu.
 * Khuôn: A là Akkusativ, D là Dativ, DA là cả hai (cho ai, cái gì), "auf A" là giới từ rồi tới cách.
 * Hai cột cuối trống thì dùng câu ví dụ của thẻ, vì câu đó đã cho thấy khuôn rồi.
 * Nghĩa phải đủ rõ để chỉ một khuôn đúng: "chờ ai", không phải "chờ".
 */
export const DE_FRAMES = `
kommen | aus D | đến từ nước nào | Der Brief kommt aus der Schweiz. | Bức thư đến từ Thụy Sĩ.
sprechen | über A | nói về chuyện gì | Wir sprechen über den Film. | Chúng tôi nói về bộ phim.
buchstabieren | A | đánh vần cái gì | Ich buchstabiere den Namen. | Tôi đánh vần cái tên.
schreiben | D | viết cho ai | |
sagen | DA | nói với ai điều gì | Ich sage dir die Wahrheit. | Tôi nói thật với bạn.
glauben | D | tin lời ai | Ich glaube dir. | Tôi tin bạn.
begruessen | A | chào đón ai | Wir begrüßen den Gast. | Chúng tôi chào đón vị khách.
kennenlernen | A | làm quen với ai | Ich lerne den Nachbarn kennen. | Tôi làm quen với anh hàng xóm.
ausfuellen | A | điền cái gì | Ich fülle den Antrag aus. | Tôi điền tờ đơn.
unterschreiben | A | ký cái gì | Sie unterschreibt den Vertrag. | Cô ấy ký hợp đồng.
wiederholen | A | nhắc lại cái gì | |
uebersetzen | A | dịch cái gì | Ich übersetze den Text. | Tôi dịch bài này.
wohnen | bei D | ở nhà ai | Ich wohne bei meinen Eltern. | Tôi ở nhà bố mẹ.
haben | A | có cái gì | Ich habe einen Bruder. | Tôi có một anh trai.
lieben | A | yêu ai | |
kuessen | A | hôn ai | |
umarmen | A | ôm ai | |
vermissen | A | nhớ ai | |
heiraten | A | lấy ai | Sie heiratet ihren Freund. | Cô ấy lấy bạn trai mình.
kennen | A | quen ai | Ich kenne den Lehrer. | Tôi quen thầy giáo.
fehlen | D | làm ai nhớ | |
geben | DA | đưa cho ai cái gì | |
bekommen | A | nhận được cái gì | Ich bekomme einen Brief. | Tôi nhận được một bức thư.
lachen | über A | cười chuyện gì | Wir lachen über den Witz. | Chúng tôi cười vì câu đùa.
sich-freuen | auf A | mong chờ ai, mong chờ cái gì | |
streiten | mit D | cãi nhau với ai | Sie streitet mit ihrem Bruder. | Cô ấy cãi nhau với anh trai.
gehoeren | D | là của ai | Das Buch gehört dem Lehrer. | Quyển sách là của thầy giáo.
kaufen | A | mua cái gì | Ich kaufe einen Apfel. | Tôi mua một quả táo.
brauchen | A | cần cái gì | Ich brauche einen Stift. | Tôi cần một cây bút.
moechten | A | muốn cái gì | Ich möchte einen Tee. | Tôi muốn một ly trà.
moegen | A | thích cái gì | Ich mag den Sommer. | Tôi thích mùa hè.
schmecken | D | ai thấy ngon | Der Kuchen schmeckt mir. | Tôi thấy bánh ngon.
probieren | A | nếm thử cái gì | |
bestellen | A | gọi món gì | Ich bestelle einen Salat. | Tôi gọi một đĩa xa lát.
verkaufen | A | bán cái gì | Er verkauft den Tisch. | Anh ấy bán cái bàn.
finden | A | tìm thấy cái gì | Ich finde den Schlüssel nicht. | Tôi không tìm thấy chìa khóa.
holen | A | đi lấy cái gì | Ich hole einen Teller. | Tôi đi lấy một cái đĩa.
mitbringen | DA | mang tới cho ai cái gì | |
schneiden | A | cắt cái gì | Er schneidet den Käse. | Anh ấy cắt phô mai.
backen | A | nướng cái gì | |
braten | A | chiên cái gì | Ich brate den Fisch. | Tôi chiên cá.
vergleichen | mit D | so với ai | Vergleich dich nicht mit ihm! | Đừng so mình với anh ấy!
gefallen | D | làm ai thích | |
suchen | A | tìm cái gì | Ich suche den Bahnhof. | Tôi tìm nhà ga.
mieten | A | thuê cái gì | Wir mieten einen Garten. | Chúng tôi thuê một khu vườn.
vermieten | an A | cho ai thuê | Sie vermietet das Zimmer an einen Studenten. | Cô ấy cho một sinh viên thuê phòng.
stehen | auf D | đứng ở trên cái gì | |
liegen | in D | nằm ở trong cái gì | Das Handy liegt in der Tasche. | Điện thoại nằm trong túi.
sitzen | auf D | ngồi ở trên cái gì | |
haengen | an D | đang treo trên cái gì | Das Bild hängt an der Wand. | Bức tranh treo trên tường.
stellen | auf A | đặt đứng lên cái gì | Stell die Vase auf den Tisch. | Đặt bình hoa lên bàn đi.
legen | auf A | đặt nằm lên cái gì | |
putzen | A | lau chùi cái gì | Er putzt den Boden. | Anh ấy lau sàn.
waschen | A | giặt cái gì | Ich wasche den Pullover. | Tôi giặt áo len.
oeffnen | A | mở cái gì | Er öffnet den Brief. | Anh ấy mở bức thư.
schliessen | A | đóng cái gì | Sie schließt den Laden. | Cô ấy đóng cửa hàng.
sehen | A | nhìn thấy cái gì | |
zeigen | DA | cho ai xem cái gì | |
bauen | A | xây cái gì | Sie bauen einen Turm. | Họ xây một cái tháp.
arbeiten | bei D | làm ở công ty nào | |
kochen | A | nấu món gì | Ich koche einen Eintopf. | Tôi nấu một món hầm.
essen | A | ăn cái gì | Ich esse einen Apfel. | Tôi ăn một quả táo.
trinken | A | uống cái gì | Ich trinke einen Kaffee. | Tôi uống một ly cà phê.
aufraeumen | A | dọn cái gì | Ich räume den Schrank auf. | Tôi dọn tủ.
anrufen | A | gọi điện cho ai | |
hoeren | A | nghe thấy cái gì | Hörst du den Regen? | Bạn nghe thấy tiếng mưa không?
spielen | mit D | chơi với ai | Das Kind spielt mit dem Hund. | Đứa trẻ chơi với con chó.
abholen | A | đón ai | |
bringen | DA | mang cho ai cái gì | |
fragen | A | hỏi ai | Ich frage den Lehrer. | Tôi hỏi thầy giáo.
antworten | D | trả lời ai | Er antwortet mir nicht. | Anh ấy không trả lời tôi.
gehen | zu D | tới nhà ai | Ich gehe zu meiner Oma. | Tôi tới nhà bà.
vorbereiten | A | chuẩn bị cái gì | Ich bereite den Salat vor. | Tôi chuẩn bị món xa lát.
schicken | DA | gửi cho ai cái gì | |
planen | A | lên kế hoạch cho cái gì | Wir planen einen Ausflug. | Chúng tôi lên kế hoạch đi chơi.
absagen | A | hủy cái gì | Ich sage den Termin ab. | Tôi hủy cuộc hẹn.
passen | D | tiện cho ai | |
lesen | A | đọc cái gì | Ich lese einen Roman. | Tôi đọc một cuốn tiểu thuyết.
fahren | mit D | đi bằng xe gì | Ich fahre mit dem Bus. | Tôi đi bằng xe buýt.
treffen | A | gặp ai | Ich treffe meinen Bruder. | Tôi gặp anh trai.
nehmen | A | chọn cái gì, đi xe gì | |
vergessen | A | quên ai | |
bleiben | bei D | ở lại với ai | Bleib bei mir! | Ở lại với mình nhé!
steigen | auf A | leo lên cái gì | |
fotografieren | A | chụp ai | |
einladen | zu D | mời tới việc gì | Ich lade dich zu meiner Party ein. | Tôi mời bạn tới bữa tiệc của tôi.
schenken | DA | tặng ai cái gì | Ich schenke ihr eine Blume. | Tôi tặng cô ấy một bông hoa.
gewinnen | A | thắng được cái gì | Er gewinnt den Preis. | Anh ấy thắng giải.
verlieren | A | làm mất cái gì | Ich verliere oft den Schlüssel. | Tôi hay làm mất chìa khóa.
trainieren | für A | tập để chuẩn bị cho cái gì | |
telefonieren | mit D | nói chuyện điện thoại với ai | Ich telefoniere mit meiner Mutter. | Tôi nói chuyện điện thoại với mẹ.
sich-unterhalten | über A | trò chuyện về cái gì | Wir unterhalten uns über den Urlaub. | Chúng tôi trò chuyện về kỳ nghỉ.
sich-interessieren | für A | quan tâm tới cái gì | Ich interessiere mich für den Kurs. | Tôi quan tâm tới khóa học.
traeumen | von D | mơ về ai | |
helfen | D | giúp ai | |
verstehen | A | hiểu cái gì | Ich verstehe den Text nicht. | Tôi không hiểu bài này.
warten | auf A | chờ ai, chờ cái gì | Ich warte auf den Bus. | Tôi chờ xe buýt.
bezahlen | A | trả tiền cho cái gì | Ich bezahle den Kaffee. | Tôi trả tiền cà phê.
besuchen | A | thăm ai | |
wecken | A | đánh thức ai | |
erklaeren | DA | giải thích cho ai cái gì | |
zuhoeren | D | lắng nghe ai | |
ansehen | A | nhìn ai | |
erzaehlen | von D | kể về ai | Er erzählt von seiner Familie. | Anh ấy kể về gia đình mình.
verbinden | mit D | nối với cái gì | Verbinde den Satz mit dem Bild. | Nối câu với bức tranh.
korrigieren | A | sửa cái gì | Sie korrigiert den Fehler. | Cô ấy sửa lỗi.
aussprechen | A | phát âm cái gì | Ich spreche den Namen falsch aus. | Tôi phát âm sai cái tên.
denken | an A | nghĩ tới ai | |
sich-erinnern | an A | nhớ lại cái gì | Ich erinnere mich an den Tag. | Tôi nhớ lại ngày hôm đó.
leihen | DA | cho ai mượn cái gì | |
aufmachen | A | mở cái gì ra | Mach den Koffer auf! | Mở vali ra đi!
zumachen | A | đóng cái gì lại | Mach den Schrank zu! | Đóng tủ lại đi!
bestehen | A | đậu cái gì | |
sich-anmelden | zu D | đăng ký cái gì | Ich melde mich zu einem Kurs an. | Tôi đăng ký một khóa học.
`;

/** Chưa gặp các điểm này thì hai chữ Akkusativ và Dativ còn vô nghĩa, nên chưa hỏi khuôn. */
export const DE_FRAME_NEEDS = ["de-akkusativ", "de-in-auf"];
