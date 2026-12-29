/**
 * Ngữ pháp A1, 19 điểm. Cách đọc: `parseGrammar` trong ../grammar.ts. Mã điểm không bao giờ đổi: tiến độ gắn với nó.
 * # mã | chủ đề | tên | quy tắc
 * ? câu | hỏi | đáp án đúng | đáp án sai ~ đáp án sai | vì sao. Phải nhìn dạng từ mới trả lời được, không đoán được bằng nghĩa.
 * = mã thẻ | gợi ý                                     dùng câu đã cắt trong deOrders.ts
 * = mã thẻ | gợi ý | miếng thừa = vì sao               như trên, thay miếng thừa cho hợp điểm này
 * = mã thẻ | gợi ý | miếng | miếng thừa = vì sao | cách khác    tự cắt câu ví dụ của thẻ, luật như deOrders.ts
 * + câu | nghĩa | gợi ý | miếng | miếng thừa = vì sao | cách khác    câu mới, chưa có giọng thu sẵn
 * Gợi ý là từ ở dạng gốc, để bài gõ cả câu chỉ còn một cách nói. Không để lộ dạng đang hỏi.
 */
export const DE_GRAMMAR = `
# verben | begruessung | Chia động từ | Đuôi động từ đổi theo người: ich -e, du -st, er/sie -t, ihr -t, wir/Sie -en.
? … komme aus Hanoi. | Ai đến từ Hà Nội? | tôi (ich) | bạn (du) ~ cô ấy (sie) | Đuôi -e là của ich.
? … lernst Deutsch. | Ai học tiếng Đức? | bạn (du) | tôi (ich) ~ anh ấy (er) | Đuôi -st là của du.
? … wohnen in Berlin. | Ai sống ở Berlin? | chúng tôi (wir) | tôi (ich) ~ bạn (du) | Đuôi -en là của wir.
? Sie kocht heute. | Ai nấu ăn? | cô ấy | họ ~ chúng tôi | Đuôi -t là một người. Họ thì là sie kochen.
= kommen | Linh · kommen · aus Hanoi
= auch | ich · kommen · auch · aus Asien
= tee | du · trinken · Tee mit Zucker (câu hỏi)
= trinken | abends · wir · Tee · trinken
= liter | ich · trinken · zwei Liter · am Tag
= feiern | wie · ihr · feiern · Neujahr

# w-fragen | begruessung | Đặt câu hỏi | Từ để hỏi (wer, was, wo…) đứng đầu, động từ đứng thứ hai. Câu hỏi có hay không thì động từ đứng đầu.
? Woher kommst du? | Trả lời thế nào? | Aus Hue. | Um acht. ~ Ja, gern. | Woher hỏi từ đâu.
? Kommst du heute? | Trả lời thế nào? | Ja, um acht. | Aus Hue. ~ Das ist Linh. | Động từ đứng đầu là câu hỏi có hay không.
? Wer ist das? | Trả lời thế nào? | Das ist Linh. | Aus Hanoi. ~ Um acht. | Wer hỏi ai.
? Wann kommst du? | Trả lời thế nào? | Um acht. | Aus Hue. ~ Mit Linh. | Wann hỏi khi nào.
= woher | woher · kommen · der Kaffee | wo = Hỏi từ đâu đến thì dùng woher; wo là ở đâu.
= wer | wer · sein · die Frau dort | wo = Hỏi người thì dùng wer; wo là ở đâu.
= wo | wo · sein · mein Handy | wer = Hỏi chỗ thì dùng wo; wer là ai.
= warum | warum · du · lachen | warum / *lachst / du | wer = Hỏi lý do thì dùng warum; wer là ai. | =
= was | was · du · möchten · heute · machen | wer = Hỏi việc gì thì dùng was; wer là ai.
= wann | wann · wir · uns · wiedersehen | wer = Hỏi khi nào thì dùng wann; wer là ai.

# sein-haben | begruessung | sein và haben | sein: ich bin, du bist, er ist, wir/sie sind, ihr seid. haben: ich habe, du hast, er hat, wir haben.
? … bin müde. | Ai mệt? | tôi (ich) | bạn (du) ~ anh ấy (er) | Bin chỉ đi với ich.
? Sie hat eine Katze. | Ai có mèo? | cô ấy | họ ~ chúng tôi | Hat là một người. Họ thì là sie haben.
? … seid spät dran. | Ai đến muộn? | các bạn (ihr) | họ (sie) ~ chúng tôi (wir) | Seid chỉ đi với ihr.
= sein | wir · zu Hause · sein
= gluecklich | mit dir · ich · glücklich · sein
= nervoes | vor Prüfungen · ich · nervös · sein
= geschaeft | sonntags · die Geschäfte · zu · sein
= woche | nächste Woche · ich · Urlaub · haben
= gewitter | bei Gewitter · ich · Angst · haben

# genus | familie | der, die, das | Danh từ nào cũng có giống, học luôn cùng mạo từ. der và das đi với ein, die đi với eine.
? Das Kind hat einen Hund. Er schläft. | Ai ngủ? | con chó | đứa trẻ | Er thay cho der Hund. Das Kind thì phải là es.
? Die Katze und der Hund sind da. Sie schläft. | Con nào ngủ? | con mèo | con chó ~ cả hai | Sie schläft là một con giống die: die Katze.
? Der Lehrer und die Ärztin kommen. | Ai là phụ nữ? | bác sĩ | giáo viên | Die và đuôi -in chỉ phụ nữ.
= frau | Frau · hier · arbeiten | die Frau / *arbeitet / hier | der Frau = Frau giống cái: die Frau. | hier / arbeitet / die Frau
= maedchen | Mädchen · viel · lachen | das Mädchen / *lacht / viel | die Mädchen = Từ có đuôi -chen luôn giống trung: das Mädchen. | =
= saft | Saft · kalt · sein | der Saft / *ist / kalt | das Saft = Saft giống đực: der Saft. | kalt / ist / der Saft
= telefon | Telefon · kaputt · sein | das Telefon / *ist / kaputt | die Telefon = Telefon giống trung: das Telefon. | kaputt / ist / das Telefon
= visitenkarte | Sie · ein/eine · Visitenkarte · haben (câu hỏi)
= tuete | Sie · ein/eine · Tüte · brauchen (câu hỏi)

# mein-dein | familie | mein, dein | mein là của tôi, dein là của bạn. Trước danh từ die và số nhiều thì thêm -e: meine Mutter, deine Eltern.
? Das ist deine Katze. | Mèo của ai? | của bạn | của tôi | Dein là của bạn, mein là của tôi.
? Meine Freundin kommt. | Ai tới? | một bạn nữ | một bạn nam ~ nhiều bạn | Meine và đuôi -in chỉ một bạn nữ.
? Meine Eltern rufen deine Schwester an. | Ai gọi điện? | bố mẹ tôi | chị bạn | Rufen là số nhiều nên người gọi là meine Eltern.
= ehemann | Ehemann · aus Spanien · kommen
= familie | Familie · groß · sein | meine Familie / *ist / groß | mein Familie = Die Familie thì thêm -e: meine Familie. | groß / ist / meine Familie
= vorname | Vorname · kurz · sein | mein Vorname / *ist / kurz | meine Vorname = Der Vorname thì không thêm -e: mein Vorname. | kurz / ist / mein Vorname
= eltern | Eltern · in Hue · leben | meine Eltern / *leben / in Hue | mein Eltern = Die Eltern là số nhiều nên thêm -e: meine Eltern. | in Hue / leben / meine Eltern
= toll | Idee · toll · sein | deine Idee / *ist / toll | dein Idee = Die Idee thì thêm -e: deine Idee. | toll / ist / deine Idee
= wo | wo · sein · Handy

# nicht-kein | familie | nicht và kein | Danh từ có ein hoặc không có mạo từ thì phủ định bằng kein. Còn lại dùng nicht.
? Linh kommt nicht heute, sie kommt morgen. | Khi nào Linh đến? | ngày mai | hôm nay ~ không đến | Nicht đứng ngay trước heute nên chỉ phủ định hôm nay.
? Er isst nicht den Kuchen, er isst das Brot. | Anh ấy ăn gì? | bánh mì | bánh ngọt | Nicht đứng ngay trước den Kuchen nên phủ định món đó.
? Wir haben kein Auto. | Họ có mấy chiếc xe? | không có chiếc nào | một chiếc | Kein là phủ định của ein.
= kein | ich · Geld · dabeihaben | nicht Geld = Geld không có mạo từ nên phủ định bằng kein.
= moegen | ich · Oliven · mögen | nicht Oliven = Oliven không có mạo từ nên phủ định bằng kein.
= leider | leider · ich · Zeit · haben | nicht Zeit = Zeit không có mạo từ nên phủ định bằng kein.
= aufgabe | diese Aufgabe · ich · verstehen | keine = Đã có diese thì phủ định bằng nicht.
= finden | ich · die Nudeln · finden | keine = Đã có die thì phủ định bằng nicht.
= aufzug | der Aufzug · heute · fahren | kein = Phủ định động từ thì dùng nicht.

# akkusativ | einkaufen | Akkusativ: der thành den | Người hay vật nhận hành động đứng ở Akkusativ. Chỉ giống đực đổi: der → den, ein → einen.
? Den Hund sieht die Katze. | Ai nhìn ai? | mèo nhìn chó | chó nhìn mèo | Den Hund là Akkusativ nên con chó bị nhìn.
? Den Mann liebt die Frau. | Ai yêu ai? | cô ấy yêu anh ấy | anh ấy yêu cô ấy | Den Mann là Akkusativ nên anh ấy được yêu.
? Der Lehrer fragt den Schüler. | Ai hỏi? | thầy giáo | học sinh | Der Lehrer giữ der nên là người hỏi.
= kuchen | Oma · ein Kuchen · backen
= schinken | ich · der Schinken dort · nehmen
= noch | Sie · noch · ein Wunsch · haben (câu hỏi)
= haus | das Haus · ein Garten · haben
= sehen | vom Balkon · ich · der Fluss · sehen
= nehmen | ich · der Bus · nehmen

# moechten | einkaufen | möchten: muốn | ich/er möchte, du möchtest, wir/Sie möchten. Món muốn có ở Akkusativ. Động từ thứ hai giữ nguyên mẫu, về cuối câu.
? … möchtest einen Tee. | Ai muốn uống trà? | bạn (du) | tôi (ich) ~ cô ấy (sie) | Đuôi -st là của du.
? Sie möchte Kaffee, wir möchten Tee. | Ai uống cà phê? | cô ấy | họ ~ chúng tôi | Sie möchte là một người. Họ thì là sie möchten.
? Linh möchte ich einladen. | Ai mời ai? | tôi mời Linh | Linh mời tôi | Ich là chủ ngữ. Linh mời thì phải là Linh möchte mich einladen.
= birne | ich · eine Birne · möchten
= ei | du · ein Ei · möchten (câu hỏi)
= stueck | du · ein Stück Torte · möchten (câu hỏi)
= moechten | ich · bitte · zahlen · möchten
= mit | ich · mit dir · reisen · möchten | reise = Sau möchten, động từ thứ hai giữ nguyên mẫu ở cuối: reisen.
= kennenlernen | ich · deine Familie · kennenlernen · möchten

# sie | einkaufen | Lịch sự với Sie | Nói lịch sự thì dùng Sie, động từ đuôi -en. Nhờ việc gì: động từ đứng đầu, rồi tới Sie.
? Wo wohnst du? | Đang nói với ai? | bạn thân | khách hàng ~ bác sĩ | Du là cách nói thân mật.
? Kommen Sie aus Hue? | Đang nói với ai? | khách hàng | em gái ~ bạn thân | Sie viết hoa là cách nói lịch sự.
? Warten Sie bitte hier. | Câu này để làm gì? | nhờ người ta chờ | hỏi có chờ không ~ kể ai đang chờ | Động từ đứng đầu mà không có dấu hỏi là lời nhờ.
= sie-formal | Sie · schon lange · Deutsch · lernen (câu hỏi)
= tuete | Sie · eine Tüte · brauchen (câu hỏi) | brauchst = Với Sie, động từ có đuôi -en: brauchen Sie.
= buchstabieren | Sie · das · buchstabieren · können (câu hỏi) | kannst = Với Sie thì là können Sie; kannst đi với du.
= ausfuellen | Sie · das · bitte · ausfüllen (lời nhờ) | *füllen / Sie / das / bitte / ^aus | füllst = Với Sie, động từ có đuôi -en: füllen Sie. | füllen / Sie / bitte / das / aus ~ bitte / füllen / Sie / das / aus
= langsam | Sie · bitte · langsam · sprechen (lời nhờ) | *sprechen / Sie / bitte / langsam | sprich = Sprich nói với du. Với Sie thì là sprechen Sie. | sprechen / Sie / langsam / bitte ~ bitte / sprechen / Sie / langsam
= wiederholen | Sie · der Satz · wiederholen · können (câu hỏi)

# plural | wohnung | Số nhiều | Số nhiều luôn là die. Đuôi tùy từng từ (-e, -er, -n, -s), nên học luôn cùng từ.
? Die Zimmer sind klein. | Có mấy phòng? | nhiều phòng | một phòng | Một phòng là das Zimmer, die Zimmer là số nhiều.
? Die Lehrer sind da. | Có mấy giáo viên? | nhiều người | một người | Một người là der Lehrer, die Lehrer là số nhiều.
? Das Kind spielt, die Kinder schlafen. | Mấy đứa ngủ? | nhiều đứa | một đứa | Die Kinder là số nhiều của das Kind.
= flur | der Schuh (số nhiều) · im Flur · stehen | die Schuh = Số nhiều của der Schuh là die Schuhe.
= regal | im Regal · viele · das Buch · stehen | viele Buch = Sau viele phải dùng số nhiều: Bücher.
= lernen | ich · jeden Tag · zehn · das Wort · lernen | zehn Wort = Sau zehn phải dùng số nhiều: Wörter.
= raum | der Raum (số nhiều) · hoch · sein | die Räume / *sind / hoch | die Raum = Số nhiều của der Raum là die Räume. | hoch / sind / die Räume
= buchstabe | das Wort · fünf · der Buchstabe · haben
= bus | der Bus · in fünf · die Minute · kommen

# es-gibt | wohnung | es gibt: có | Nói ở đâu có gì thì dùng es gibt. Cụm này không đổi theo số nhiều, và thứ có ở đó đứng ở Akkusativ.
? Gibt es hier einen Supermarkt? | Người này muốn biết gì? | ở đây có siêu thị không | siêu thị mở cửa chưa ~ siêu thị này bán gì | Es gibt là có.
? Linh gibt mir Reis. | Câu này nói gì? | Linh đưa cơm cho tôi | Linh có cơm | Không có es thì geben là đưa, cho.
? Im Bad gibt es kein Fenster. | Phòng tắm có cửa sổ không? | không có | có một cái | Kein Fenster là không có cái nào.
= es-gibt | hier · es gibt · viele Cafés
= obst | in Vietnam · es gibt · viel Obst | geben = Cụm es gibt không đổi.
= pfannkuchen | zum Frühstück · es gibt · Pfannkuchen
= sonderangebot | heute · es gibt · ein Sonderangebot | geben = Cụm es gibt không đổi.
= schnee | in Hanoi · es gibt · kein · der Schnee

# in-auf | wohnung | in, auf: ở đâu? | Hỏi ở đâu thì in và auf đi với Dativ: der/das → dem, die → der. in dem viết gọn là im.
? Linh ist im Park. | Câu này trả lời câu hỏi nào? | Wo? (ở đâu) | Wohin? (đi đâu) | Im là in dem, Dativ, nên là ở đâu.
? Wir fahren in die Stadt. | Câu này trả lời câu hỏi nào? | Wohin? (đi đâu) | Wo? (ở đâu) | In die là Akkusativ, chỉ hướng đi.
? Die Katze springt auf den Tisch. | Lúc này mèo ở đâu? | đang nhảy lên bàn | đã ở sẵn trên bàn | Auf den Tisch là hướng tới. Ở trên bàn là auf dem Tisch.
= sofa | die Katze · auf · das Sofa · schlafen
= wohnzimmer | wir · in · das Wohnzimmer · sitzen
= kueche | in · die Küche · es · gut · riechen
= stehen | die Vase · auf · der Tisch · stehen
= liegen | dein Handy · in · das Bad · liegen
= haengen | unser Foto · in · der Flur · hängen

# trennbar | tag | Động từ tách | Động từ như aufstehen tách đôi: phần chính đứng thứ hai, phần đầu (auf, an, ein…) về cuối câu.
? Ich rufe Linh an. | Tôi làm gì? | gọi điện cho Linh | gọi to tên Linh | An ở cuối: anrufen là gọi điện.
? Er macht das Fenster zu. | Anh ấy làm gì? | đóng cửa sổ | mở cửa sổ ~ lau cửa sổ | Zu ở cuối: zumachen là đóng.
? Wir kaufen heute ein. | Hôm nay làm gì? | đi mua sắm | bán đồ ~ mua một cái | Ein ở cuối là phần của einkaufen: đi mua sắm.
= aufstehen | ich · um sechs Uhr · aufstehen
= fernsehen | am Abend · wir · fernsehen
= einkaufen | samstags · ich · einkaufen
= anfangen | der Film · gleich · anfangen
= aufwachen | ich · oft · nachts · aufwachen
= abfahren | der letzte Bus · um elf · abfahren

# um-am | tag | Nói giờ và ngày | Giờ: um acht. Ngày và buổi: am Sonntag, am Abend. Tháng và mùa: im Mai, im Sommer.
? Ich komme am Montag um neun. | Số chín là gì? | giờ | ngày ~ tháng | Um đi với giờ.
? Die Party ist im Mai. | Bữa tiệc khi nào? | trong tháng Năm | thứ Năm ~ lúc năm giờ | Im đi với tháng và mùa.
? Der Kurs ist am Freitag. | Am cho biết gì? | ngày trong tuần | giờ ~ tháng | Am đi với ngày và buổi.
= um | wir · uns · acht · treffen (câu hỏi)
= wecker | mein Wecker · sechs · klingeln
= schule | die Schule · acht · beginnen
= dienstag | Dienstag · ich · zum Arzt · gehen
= am | Sonntag · ich · lange · schlafen
= heiraten | meine Schwester · Mai · heiraten | meine Schwester / *heiratet / im Mai | am Mai = Nói tháng thì dùng im: im Mai. | im Mai / heiratet / meine Schwester

# v2 | tag | Động từ đứng thứ hai | Trong câu kể, động từ luôn đứng thứ hai. Mở đầu bằng heute hay am Sonntag thì chủ ngữ ra sau động từ.
? Morgen ruft dich Linh an. | Ai gọi điện? | Linh | bạn | Dich là Akkusativ nên bạn là người được gọi.
? Am Sonntag besuchen mich meine Eltern. | Ai đi thăm? | bố mẹ tôi | tôi | Mich là Akkusativ, và besuchen là số nhiều.
? Heute kommt Linh nicht, morgen kommt sie. | Khi nào Linh đến? | ngày mai | hôm nay ~ không đến | Morgen đứng đầu câu sau, động từ kommt theo ngay.
= kochen | heute · ich · Pho · kochen
= treffen | heute · ich · Lan · treffen
= manchmal | manchmal · ich · koreanisch · kochen
= markt | samstags · ich · auf den Markt · gehen
= zuerst | zuerst · ich · ein Tee · trinken
= nach | nach dem Essen · ich · Kaffee · trinken | trinkt = Với ich, động từ có đuôi -e: ich trinke.

# modal | freizeit | Động từ khuyết thiếu | können, müssen, dürfen, wollen, sollen đứng thứ hai. Động từ chính về cuối, giữ nguyên mẫu.
? Er muss heute nicht arbeiten. | Hôm nay anh ấy thế nào? | được nghỉ | bị cấm làm | Muss nicht là không bắt buộc. Bị cấm là darf nicht.
? Hier darf man nicht schwimmen. | Ở đây bơi được không? | không, bị cấm | được, nếu muốn | Darf nicht là không được phép.
? Ich kann heute nicht kommen. | Vì sao không đến? | vì không thể | vì không muốn | Kann nicht là không thể. Không muốn là will nicht.
= schwimmen | ich · nicht · schwimmen · können
= muessen | ich · heute · lange · arbeiten · müssen
= jetzt | ich · jetzt · gehen · müssen
= absagen | ich · leider · absagen · müssen
= unterschreiben | wo · ich · unterschreiben · müssen
= ski | du · Ski fahren · können (câu hỏi)

# perfekt-haben | freizeit | Perfekt với haben | Kể chuyện đã qua: haben đứng thứ hai, động từ chính về cuối ở dạng ge-…-t hoặc ge-…-en.
? Ich habe Pho gekocht. | Phở nấu chưa? | nấu rồi | đang nấu ~ sắp nấu | Habe … gekocht là Perfekt: việc đã xong.
? Linh hat Hunger. | Chuyện này khi nào? | bây giờ | đã qua | Cuối câu không có động từ thứ hai nên hat chỉ là có.
? Wir haben zwei Katzen gesehen. | Câu này nói gì? | chúng tôi đã thấy hai con mèo | chúng tôi nuôi hai con mèo | Gesehen ở cuối nên haben ở đây chỉ để tạo Perfekt.
= anzeige | ich · deine Anzeige · lesen (đã xong)
= gestern | gestern · ich · lange · schlafen (đã xong)
= loesung | du · die Lösung · finden (câu hỏi, đã xong)
= stunde | wir · zwei Stunden · telefonieren (đã xong)
= schluessel | ich · mein Schlüssel · verlieren (đã xong) | verliert = verlieren là động từ bất quy tắc: verloren.
= bestehen | ich · der Test · bestehen (đã xong) | bin = bestehen tạo Perfekt với haben: ich habe bestanden.

# perfekt-sein | schule | Perfekt với sein | Đi từ chỗ này sang chỗ khác, hoặc đổi trạng thái, thì dùng sein thay cho haben. bleiben và sein cũng vậy.
? Er ist müde. | Chuyện này khi nào? | bây giờ | đã qua | Cuối câu không có động từ thứ hai nên ist chỉ là thì.
? Linh ist nach Hue gefahren. | Linh đi Huế khi nào? | đi rồi | mai mới đi ~ đi mỗi ngày | Ist … gefahren là Perfekt của fahren.
? Ich bin geflogen, Linh hat geschlafen. | Từ nào chỉ di chuyển? | geflogen | geschlafen | Geflogen đi với sein vì là di chuyển. Geschlafen đi với haben.
= geboren | ich · in Da Nang · geboren
+ Linh ist nach Hause gegangen. | Linh đã về nhà. | Linh · nach Hause · gehen (đã xong) | Linh / *ist / nach Hause / ^gegangen | hat = gehen là di chuyển nên dùng sein: ist gegangen. | nach Hause / ist / Linh / gegangen
+ Wir sind nach Berlin geflogen. | Chúng tôi đã bay tới Berlin. | wir · nach Berlin · fliegen (đã xong) | wir / *sind / nach Berlin / ^geflogen | haben = fliegen là di chuyển nên dùng sein: sind geflogen. | nach Berlin / sind / wir / geflogen
+ Gestern bin ich zu Hause geblieben. | Hôm qua tôi đã ở nhà. | gestern · ich · zu Hause · bleiben (đã xong) | gestern / *bin / ich / zu Hause / ^geblieben | habe = bleiben tạo Perfekt với sein: bin geblieben. | ich / bin / gestern / zu Hause / geblieben ~ zu Hause / bin / ich / gestern / geblieben
+ Der Bus ist um acht abgefahren. | Xe buýt đã chạy lúc tám giờ. | der Bus · um acht · abfahren (đã xong) | der Bus / *ist / um acht / ^abgefahren | hat = abfahren là di chuyển nên dùng sein: ist abgefahren. | um acht / ist / der Bus / abgefahren
+ Bist du mit dem Zug gekommen? | Bạn đi tàu tới à? | du · mit dem Zug · kommen (câu hỏi, đã xong) | *bist / du / mit dem Zug / ^gekommen | hast = kommen là di chuyển nên dùng sein: bist gekommen. | =
+ Ich bin um sechs aufgestanden. | Tôi đã dậy lúc sáu giờ. | ich · um sechs · aufstehen (đã xong) | ich / *bin / um sechs / ^aufgestanden | habe = aufstehen là đổi trạng thái nên dùng sein: bin aufgestanden. | um sechs / bin / ich / aufgestanden

# dativ | schule | Động từ cần Dativ | helfen, gefallen, gehören, schmecken, fehlen đi với Dativ: mir, dir, ihm, ihr. der/das → dem, die → der.
? Linh hilft mir. | Ai giúp ai? | Linh giúp tôi | tôi giúp Linh | Mir là Dativ nên tôi được giúp.
? Dem Kind hilft die Frau. | Ai giúp? | người phụ nữ | đứa trẻ | Dem Kind là Dativ nên đứa trẻ được giúp.
? Das Kleid gefällt ihr. | Ai thích cái váy? | cô ấy | anh ấy ~ tôi | Ihr là Dativ của sie (cô ấy).
= gefallen | das Kleid · ich · gefallen
= schmecken | wie · die Suppe · du · schmecken
= helfen | er · seine Schwester · helfen
= koennen | du · ich · helfen · können (câu hỏi)
= fehlen | du · ich · fehlen | du / *fehlst / mir | mich = fehlen cần Dativ: mir. | mir / fehlst / du
= herz | mein Herz · du · gehören | mein Herz / *gehört / dir | dich = gehören cần Dativ: dir. | dir / gehört / mein Herz
`;
