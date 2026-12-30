/**
 * Kiểm tra cuối mỗi chủ đề: 12 câu người học chưa từng thấy ở đâu khác trong app, chỉ dùng từ đã học tới chủ đề đó.
 * # mã chủ đề
 * h câu | hỏi | đáp án đúng | đáp án sai ~ đáp án sai | vì sao    nghe, không thấy chữ
 * r câu | hỏi | đáp án đúng | đáp án sai ~ đáp án sai | vì sao    đọc
 * w câu | nghĩa | gợi ý ở dạng gốc | cách nói khác ~ cách nói khác    viết; `=` là chỉ có một cách
 */
export const DE_CHECKS = `
# begruessung
h Guten Abend, ich heiße Lan. Ich komme aus Hue. | Lan đến từ đâu? | Huế | Hà Nội ~ Đà Nẵng | Ich komme aus Hue là tôi đến từ Huế.
h Sprechen Sie ein bisschen Deutsch? | Người này hỏi gì? | bạn nói được tiếng Đức không | bạn đến từ Đức à ~ bạn dạy tiếng Đức à | Sprechen là nói, ein bisschen là một chút.
h Einen Moment, bitte. Ich schreibe die Adresse. | Người này nhờ gì? | chờ một chút | nói chậm lại ~ đọc lại địa chỉ | Einen Moment, bitte là xin chờ một lát.
h Entschuldigung, wie heißen Sie? | Người này hỏi gì? | tên bạn | quê bạn ~ địa chỉ của bạn | Heißen là tên là gì.
r Der Herr kommt aus Österreich und spricht Französisch. | Ông ấy đến từ đâu? | Áo | Pháp ~ Thụy Sĩ | Aus Österreich là từ Áo. Französisch chỉ là tiếng ông ấy nói.
r Woher kommt die Dame? | Trả lời thế nào? | Aus Berlin. | Das ist Frau Wolf. ~ Ja, natürlich. | Woher hỏi từ đâu tới.
r Ihr seid wirklich nett. | Ai dễ thương? | các bạn (ihr) | họ (sie) ~ chúng tôi (wir) | Seid chỉ đi với ihr.
r Schreiben Sie bitte die Hausnummer. | Bạn cần viết gì? | số nhà | tên đường ~ mã bưu điện | Die Hausnummer là số nhà.
w Ich heiße Lan und komme aus Hanoi. | Tôi tên là Lan và đến từ Hà Nội. | ich · heißen · Lan · und · kommen · aus Hanoi | Ich heiße Lan und ich komme aus Hanoi.
w Woher kommen Sie? | Ông từ đâu tới? (lịch sự) | Sie · kommen · woher | =
w Linh spricht Deutsch und Englisch. | Linh nói tiếng Đức và tiếng Anh. | Linh · sprechen · Deutsch · und · Englisch | Linh spricht Englisch und Deutsch.
w Bist du aus Deutschland? | Bạn từ Đức à? | du · sein · aus Deutschland (câu hỏi) | =

# familie
h Meine Tante hat drei Kinder, zwei Jungen und ein Mädchen. | Cô ấy có mấy con trai? | hai | một ~ ba | Zwei Jungen là hai con trai.
h Mein Bruder wohnt in Berlin, meine Schwester wohnt in Hue. | Ai sống ở Huế? | chị tôi | anh tôi ~ cả hai | Meine Schwester là chị hoặc em gái tôi.
h Nein, ich bin nicht verheiratet. Ich bin ledig. | Người này thế nào? | còn độc thân | đã kết hôn ~ đã ly hôn | Ledig là độc thân.
h Mein Onkel hat siebzehn Katzen. | Chú ấy có mấy con mèo? | 17 | 70 ~ 7 | Siebzehn là 17, siebzig là 70.
r Das ist nicht mein Cousin, das ist mein Neffe. | Người này là ai? | cháu trai | anh em họ ~ con trai | Nicht phủ định mein Cousin. Mein Neffe là cháu trai tôi.
r Der Vater und die Tochter sind da. Sie lacht. | Ai cười? | con gái | bố ~ cả hai | Sie lacht là một người giống cái: die Tochter.
r Wir haben keine Geschwister. | Câu này nói gì? | chúng tôi không có anh chị em | chúng tôi không có con ~ chúng tôi xa anh chị em | Keine Geschwister là không có anh chị em nào.
r Das ist deine Oma, und das ist mein Opa. | Ông của ai? | của tôi | của bạn | Mein là của tôi, dein là của bạn.
w Meine Schwester lebt in Berlin. | Chị tôi sống ở Berlin. | Schwester · leben · in Berlin | In Berlin lebt meine Schwester.
w Ich habe keine Kinder. | Tôi không có con. | ich · Kinder · haben | =
w Das Baby weint nicht. | Em bé không khóc. | Baby · nicht · weinen | =
w Sind deine Eltern glücklich? | Bố mẹ bạn có hạnh phúc không? | Eltern · glücklich · sein (câu hỏi) | =

# einkaufen
h Ich hätte gern drei Brötchen und einen Kaffee. | Người này mua gì? | bánh mì nhỏ và cà phê | bánh ngọt và cà phê ~ bánh mì nhỏ và trà | Das Brötchen là bánh mì nhỏ.
h Ein Kilo Tomaten kostet zwei Euro. | Cà chua giá bao nhiêu? | hai euro một ký | hai euro một quả ~ ba euro một ký | Ein Kilo là một ký, zwei Euro là hai euro.
h Noch etwas? Nein, danke, das ist alles. | Khách muốn mua thêm không? | không | có, thêm một món ~ có, thêm hai món | Das ist alles là đủ rồi.
h Der Käse schmeckt gut, aber die Wurst schmeckt nicht. | Món nào không ngon? | xúc xích | phô mai ~ cả hai | Die Wurst schmeckt nicht là xúc xích không ngon.
r Den Verkäufer fragt die Kundin. | Ai hỏi? | người mua | người bán | Den Verkäufer là Akkusativ nên người bán được hỏi.
r Du möchtest den Saft, ich möchte das Bier. | Ai uống bia? | tôi | bạn | Ich möchte das Bier là tôi muốn bia.
r Wir brauchen noch eine Zwiebel und Salz. | Còn thiếu gì? | hành tây và muối | hành tây và đường ~ cà chua và muối | Die Zwiebel là hành tây, das Salz là muối.
r Probieren Sie bitte den Käse. | Câu này để làm gì? | mời ăn thử | hỏi có thích phô mai không ~ hỏi giá phô mai | Động từ đứng đầu mà không có dấu hỏi là lời mời.
w Ich möchte einen Apfel kaufen. | Tôi muốn mua một quả táo. | ich · ein Apfel · kaufen · möchten | Einen Apfel möchte ich kaufen.
w Kaufen Sie den Fisch? | Bà mua con cá đó không? (lịch sự) | Sie · der Fisch · kaufen (câu hỏi) | =
w Wir haben kein Brot. | Chúng tôi không có bánh mì. | wir · Brot · haben | =
w Er bestellt einen Tee. | Anh ấy gọi một ly trà. | er · ein Tee · bestellen | Einen Tee bestellt er.

# wohnung
h Die Wohnung hat drei Zimmer, aber keinen Balkon. | Căn hộ thiếu gì? | ban công | phòng bếp ~ phòng tắm | Keinen Balkon là không có ban công.
h Das Bett steht im Schlafzimmer, das Sofa steht im Flur. | Ghế sofa ở đâu? | hành lang | phòng ngủ ~ phòng khách | Der Flur là hành lang.
h Die Miete ist billig, aber der Keller ist dunkel. | Chỗ này có gì không hay? | tầng hầm tối | tiền thuê đắt ~ tầng hầm nhỏ | Dunkel là tối, billig là rẻ.
h Im Garten gibt es vier Stühle und einen Tisch. | Trong vườn có mấy cái ghế? | bốn | một ~ ba | Vier Stühle là bốn cái ghế.
r Die Fenster sind neu, die Tür ist alt. | Có mấy cửa sổ mới? | nhiều cái | một cái ~ không cái nào | Die Fenster sind là số nhiều. Một cái là das Fenster ist.
r Der Mann stellt die Lampe auf den Schreibtisch. | Câu này trả lời câu hỏi nào? | Wohin? (đi đâu) | Wo? (ở đâu) | Auf den là Akkusativ, chỉ hướng đặt tới.
r In der Küche gibt es kein Regal. | Bếp có kệ không? | không có | có một cái | Kein Regal là không có cái kệ nào.
r Das Zimmer ist klein, aber hell und ruhig. | Căn phòng thế nào? | nhỏ mà sáng, yên tĩnh | nhỏ, tối và ồn ~ rộng, sáng và yên tĩnh | Klein là nhỏ, hell là sáng, ruhig là yên tĩnh.
w Die Katze liegt auf dem Teppich. | Con mèo nằm trên tấm thảm. | die Katze · auf · der Teppich · liegen | Auf dem Teppich liegt die Katze.
w Im Flur gibt es zwei Türen. | Ở hành lang có hai cánh cửa. | in · der Flur · es gibt · zwei · die Tür | Es gibt im Flur zwei Türen. ~ Es gibt zwei Türen im Flur. ~ Zwei Türen gibt es im Flur.
w Die Stühle stehen in der Küche. | Những cái ghế ở trong bếp. | der Stuhl (số nhiều) · in · die Küche · stehen | In der Küche stehen die Stühle.
w Der Spiegel hängt im Bad. | Cái gương treo trong phòng tắm. | der Spiegel · in · das Bad · hängen | Im Bad hängt der Spiegel.

# tag
h Der Kurs fängt um halb acht an. | Khóa học bắt đầu lúc mấy giờ? | 7 giờ 30 | 8 giờ 30 ~ 8 giờ | Halb acht là còn nửa tiếng nữa tới tám giờ.
h Am Samstag räume ich auf, am Sonntag schlafe ich lange. | Chủ nhật người này làm gì? | ngủ nướng | dọn nhà ~ đi làm | Am Sonntag schlafe ich lange là Chủ nhật tôi ngủ lâu.
h Nach dem Mittagessen holt Papa die Kinder ab. | Bố làm gì sau bữa trưa? | đón các con | nấu ăn cho các con ~ gọi điện cho các con | Ab ở cuối: abholen là đón.
h Das Kino ist heute geschlossen, morgen ist es geöffnet. | Khi nào rạp mở cửa? | ngày mai | hôm nay ~ cuối tuần | Geöffnet là mở cửa, geschlossen là đóng cửa.
r Den Termin sage ich ab. | Cuộc hẹn thế nào? | tôi hủy | tôi đặt ~ tôi quên | Ab ở cuối: absagen là hủy.
r Am Freitag ruft mich mein Bruder an. | Ai gọi điện? | anh tôi | tôi | Mich là Akkusativ nên tôi là người được gọi.
r Das Geschäft ist von neun bis sechs geöffnet. | Bảy giờ tối thì sao? | đã đóng cửa | còn mở cửa ~ sắp mở cửa | Von neun bis sechs là từ chín giờ tới sáu giờ.
r Zuerst dusche ich, danach frühstücke ich. | Việc nào làm trước? | tắm | ăn sáng | Zuerst là trước hết, danach là sau đó.
w Am Abend rufe ich meine Eltern an. | Buổi tối tôi gọi điện cho bố mẹ tôi. | Abend · ich · meine Eltern · anrufen | Ich rufe am Abend meine Eltern an. ~ Ich rufe meine Eltern am Abend an. ~ Meine Eltern rufe ich am Abend an.
w Die Party beginnt um acht. | Bữa tiệc bắt đầu lúc tám giờ. | die Party · acht · beginnen | Um acht beginnt die Party.
w Wir kommen am Montag zurück. | Thứ Hai chúng tôi quay về. | Montag · wir · zurückkommen | Am Montag kommen wir zurück.
w Heute arbeite ich nicht. | Hôm nay tôi không làm việc. | heute · ich · nicht · arbeiten | Ich arbeite heute nicht.

# freizeit
h Heute regnet es, aber am Wochenende scheint die Sonne. | Cuối tuần trời thế nào? | có nắng | có mưa ~ có tuyết | Die Sonne scheint là trời nắng.
h Ich kann heute nicht joggen, ich muss arbeiten. | Vì sao không chạy bộ? | vì phải làm việc | vì trời mưa ~ vì mệt | Ich muss arbeiten là tôi phải làm việc.
h Wir haben am Strand Fußball gespielt. | Họ đã làm gì? | đá bóng ở bãi biển | bơi ở biển ~ xem bóng đá ở nhà | Fußball gespielt là đã đá bóng, am Strand là ở bãi biển.
h Im Herbst ist es kühl und windig. | Câu này nói về mùa nào? | mùa thu | mùa xuân ~ mùa đông | Der Herbst là mùa thu.
r Hier dürfen Sie nicht fotografieren. | Ở đây chụp ảnh được không? | không, bị cấm | được, nếu muốn ~ không bắt buộc | Nicht dürfen là không được phép.
r Er hat das Spiel nicht gewonnen. | Trận đấu thế nào? | anh ấy không thắng | anh ấy đã thắng ~ anh ấy chưa đấu | Hat … gewonnen là đã thắng, nicht là không.
r Linh singt gern, aber sie tanzt lieber. | Linh thích gì hơn? | nhảy | hát | Lieber là thích hơn, gern là thích.
r Du musst das Geschenk nicht kaufen. | Câu này nói gì? | bạn không cần mua | bạn không được mua ~ bạn không muốn mua | Nicht müssen là không bắt buộc. Bị cấm là nicht dürfen.
w Wir können im See schwimmen. | Chúng ta có thể bơi trong hồ. | wir · in · der See · schwimmen · können | Im See können wir schwimmen.
w Gestern habe ich einen Film gesehen. | Hôm qua tôi đã xem một bộ phim. | gestern · ich · ein Film · sehen (đã xong) | Ich habe gestern einen Film gesehen. ~ Einen Film habe ich gestern gesehen.
w Hast du das Foto gemacht? | Bạn đã chụp tấm ảnh đó à? | du · das Foto · machen (câu hỏi, đã xong) | =
w Am Sonntag muss ich lange arbeiten. | Chủ nhật tôi phải làm việc lâu. | Sonntag · ich · lange · arbeiten · müssen | Ich muss am Sonntag lange arbeiten.

# schule
h Der Bus ist weg. Der Unterricht beginnt erst um zehn. | Mấy giờ vào học? | mười giờ | chín giờ ~ hai giờ | Erst um zehn là mãi mười giờ mới bắt đầu.
h Wir sind mit dem Zug nach Hamburg gefahren. | Họ đi bằng gì? | tàu hỏa | xe buýt ~ ô tô | Mit dem Zug là bằng tàu hỏa.
h Hast du Fieber? Dann musst du zum Arzt gehen. | Người này khuyên gì? | đi khám bác sĩ | ở nhà ngủ ~ uống nhiều nước | Zum Arzt gehen là đi khám.
h Die Prüfung war schwer, aber ich habe sie bestanden. | Bài thi thế nào? | khó mà vẫn đậu | dễ nên đậu ~ khó nên trượt | Schwer là khó, bestanden là đã đậu.
r Dem Schüler hilft die Lehrerin. | Ai được giúp? | học sinh | cô giáo | Dem Schüler là Dativ nên học sinh được giúp.
r Das Heft gehört ihr. | Quyển vở của ai? | của cô ấy | của anh ấy ~ của tôi | Ihr là Dativ của sie (cô ấy).
r Der Test ist leicht, aber mir fehlt ein Stift. | Người này thiếu gì? | cây bút | tờ giấy ~ quyển vở | Mir fehlt ein Stift là tôi thiếu một cây bút.
r Linh ist zu Hause geblieben, weil sie krank ist. | Vì sao Linh ở nhà? | vì bị ốm | vì trời mưa ~ vì phải học | Weil sie krank ist là vì cô ấy bị ốm.
w Die Tasche gefällt mir. | Tôi thích cái túi đó. | die Tasche · ich · gefallen | Mir gefällt die Tasche.
w Kannst du meiner Schwester helfen? | Bạn giúp chị tôi được không? | du · meine Schwester · helfen · können (câu hỏi) | =
w Wir sind nach Hue gefahren. | Chúng tôi đã đi Huế. | wir · nach Hue · fahren (đã xong) | Nach Hue sind wir gefahren.
w Gestern bin ich früh aufgestanden. | Hôm qua tôi đã dậy sớm. | gestern · ich · früh · aufstehen (đã xong) | Ich bin gestern früh aufgestanden.
`;
