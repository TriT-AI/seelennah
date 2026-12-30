/**
 * Câu ví dụ đã cắt miếng để xếp lại. Luật viết và cách đọc: `parseSentences` trong ../order.ts.
 * Mỗi dòng: mã thẻ | miếng (`*` động từ chia, `^` miếng phải ở cuối) | miếng thừa = vì sao sai | cách xếp khác cũng đúng (`=`: chỉ có một cách)
 * Miếng thừa phải làm câu sai thật. Câu hơi gượng mà đúng ngữ pháp thì nhận: chê oan một câu đúng tệ hơn.
 */
export const DE_ORDERS = `
woher | woher / *kommt / der Kaffee | den Kaffee = Der Kaffee là chủ ngữ của kommt nên giữ der. | =
du | *bist / du / aus Vietnam | bin = Với du, sein thành bist: du bist. | =
sie-formal | *lernen / Sie / schon lange / Deutsch | lernst = Với Sie lịch sự, động từ có đuôi -en: Sie lernen. | lernen / Sie / Deutsch / schon lange
wer | wer / *ist / die Frau / dort | sind = Die Frau là một người nên dùng ist. | wer / ist / dort / die Frau
sein | wir / *sind / zu Hause | seid = Với wir, sein thành sind; seid đi với ihr. | zu Hause / sind / wir
was | was / *möchtest / du / heute / ^machen | macht = Sau möchten, động từ thứ hai giữ nguyên mẫu ở cuối: machen. | =
auch | ich / *komme / auch / aus Asien | kommst = Với ich, động từ có đuôi -e: ich komme. | aus Asien / komme / ich / auch ~ auch / komme / ich / aus Asien ~ auch / ich / komme / aus Asien ~ aus Asien / komme / auch / ich
kommen | Linh / *kommt / aus Hanoi | kommst = Với Linh (er, sie), động từ có đuôi -t: Linh kommt. | aus Hanoi / kommt / Linh
land | Vietnam / *ist / ein schönes Land | eine schöne Land = Das Land giống trung nên là ein schönes Land. | ein schönes Land / ist / Vietnam
buchstabe | das Wort / *hat / fünf Buchstaben | fünf Buchstabe = Sau fünf phải dùng số nhiều: Buchstaben. | fünf Buchstaben / hat / das Wort
buchstabieren | *können / Sie / das / ^buchstabieren | buchstabiert = Sau können, động từ thứ hai giữ nguyên mẫu ở cuối: buchstabieren. | =
schreiben | ich / *schreibe / dir / später | dich = Viết cho ai thì người đó ở Dativ: dir. | später / schreibe / ich / dir ~ dir / schreibe / ich / später ~ ich / schreibe / später / dir
herr | der Herr dort / *ist / mein Lehrer | meinen Lehrer = Sau sein vẫn dùng Nominativ: mein Lehrer. | mein Lehrer / ist / der Herr dort
vorstellen | ich / *stelle / dir / meine Freundin / ^vor | vorstelle = vorstellen tách đôi: stelle đứng thứ hai, vor về cuối. | dir / stelle / ich / meine Freundin / vor ~ meine Freundin / stelle / ich / dir / vor ~ ich / stelle / meine Freundin / dir / vor
begruessen | wir / *begrüßen / die Gäste / an der Tür | an die Tür = Làm gì ở đâu thì an dùng Dativ: an der Tür. | an der Tür / begrüßen / wir / die Gäste ~ die Gäste / begrüßen / wir / an der Tür ~ wir / begrüßen / an der Tür / die Gäste
kennenlernen | ich / *möchte / deine Familie / ^kennenlernen | kennenlerne = Sau möchten, động từ thứ hai giữ nguyên mẫu ở cuối: kennenlernen. | deine Familie / möchte / ich / kennenlernen
gast | heute Abend / *kommen / Gäste | kommt = Gäste là số nhiều nên dùng kommen. | Gäste / kommen / heute Abend
visitenkarte | *haben / Sie / eine Visitenkarte | ein Visitenkarte = Die Visitenkarte giống cái nên là eine Visitenkarte. | =
wiederholen | *können / Sie / den Satz / ^wiederholen | der Satz = wiederholen cần Akkusativ, nên der Satz thành den Satz. | =
unterschreiben | wo / *muss / ich / ^unterschreiben | unterschreibe = Sau müssen, động từ thứ hai giữ nguyên mẫu ở cuối: unterschreiben. | =
uebersetzen | *kannst / du / das / ins Vietnamesische / ^übersetzen | können = Với du, können thành kannst: du kannst. | =
nicht | das / *weiß / ich / leider nicht | weißt = Với ich, wissen thành weiß: ich weiß. | ich / weiß / das / leider nicht
tuerkei | im Urlaub / *fahren / wir / in die Türkei | fahrt = Với wir, động từ có đuôi -en: wir fahren. | wir / fahren / im Urlaub / in die Türkei ~ in die Türkei / fahren / wir / im Urlaub ~ wir / fahren / in die Türkei / im Urlaub
oesterreich | in Österreich / *spricht / man / auch Deutsch | sprecht = Với man, sprechen thành spricht: man spricht. | man / spricht / in Österreich / auch Deutsch ~ man / spricht / auch Deutsch / in Österreich ~ auch Deutsch / spricht / man / in Österreich
englisch | mit Touristen / *spreche / ich / Englisch | sprechen = Với ich, động từ có đuôi -e: ich spreche. | ich / spreche / mit Touristen / Englisch ~ ich / spreche / Englisch / mit Touristen ~ Englisch / spreche / ich / mit Touristen
bei | heute / *schlafe / ich / bei dir | bei dich = bei luôn đi với Dativ: bei dir. | ich / schlafe / heute / bei dir ~ bei dir / schlafe / ich / heute ~ ich / schlafe / bei dir / heute
man | wie / *sagt / man / das / auf Deutsch | sagst = Với man, động từ có đuôi -t: man sagt. | wie / sagt / man / auf Deutsch / das

schwester | meine Schwester / *studiert / in Berlin | studieren = Meine Schwester là một người nên động từ có đuôi -t: studiert. | in Berlin / studiert / meine Schwester
ehemann | mein Ehemann / *kommt / aus Spanien | meine Ehemann = Der Ehemann giống đực nên là mein, không có -e. | aus Spanien / kommt / mein Ehemann
leben | viele Vietnamesen / *leben / in Berlin | lebt = Viele Vietnamesen là số nhiều nên dùng leben. | in Berlin / leben / viele Vietnamesen
enkel | der Enkel / *besucht / seine Oma | seiner Oma = besuchen cần Akkusativ: seine Oma. | seine Oma / besucht / der Enkel
lernen | ich / *lerne / jeden Tag / zehn Wörter | jeder Tag = Nói “mỗi ngày” thì dùng Akkusativ: jeden Tag. | jeden Tag / lerne / ich / zehn Wörter ~ zehn Wörter / lerne / ich / jeden Tag ~ ich / lerne / zehn Wörter / jeden Tag
haben | wir / *haben / eine Katze | einer Katze = haben cần Akkusativ: eine Katze. | eine Katze / haben / wir
mann | der Mann / *liest / ein Buch | lest = lesen đổi âm với er: der Mann liest. | ein Buch / liest / der Mann
dein | *ist / das / dein Schlüssel | deinen Schlüssel = Sau sein vẫn dùng Nominativ: dein Schlüssel. | =
wo | wo / *ist / mein Handy | meine Handy = Das Handy giống trung nên là mein, không có -e. | =
kennen | wir / *kennen / uns / seit drei Jahren | seit drei Jahre = seit đi với Dativ, số nhiều thêm -n: seit drei Jahren. | seit drei Jahren / kennen / wir / uns ~ uns / kennen / wir / seit drei Jahren
jetzt | ich / *muss / jetzt / ^gehen | gehe = Sau müssen, động từ thứ hai giữ nguyên mẫu ở cuối: gehen. | jetzt / muss / ich / gehen
kuessen | sie / *küsst / ihn / zum Abschied | ihm = küssen cần Akkusativ: ihn. | zum Abschied / küsst / sie / ihn ~ ihn / küsst / sie / zum Abschied ~ sie / küsst / zum Abschied / ihn
umarmen | *umarm / mich / ganz fest | mir = umarmen cần Akkusativ: mich. | =
gut | mir / *geht / es / heute / gut | ich = Nói về sức khỏe thì dùng Dativ: mir geht es gut. | es / geht / mir / heute / gut ~ heute / geht / es / mir / gut ~ es / geht / mir / gut / heute ~ mir / geht / es / gut / heute ~ gut / geht / es / mir / heute
geboren | ich / *bin / in Da Nang / ^geboren | habe = “Được sinh ra” là geboren sein: ich bin geboren. | in Da Nang / bin / ich / geboren ~ geboren / bin / ich / in Da Nang
pause | nach der Pause / *lernen / wir / ^weiter | nach die Pause = nach luôn đi với Dativ: nach der Pause. | wir / lernen / nach der Pause / weiter
vermissen | ich / *vermisse / dich / so sehr | dir = vermissen cần Akkusativ: dich. | dich / vermisse / ich / so sehr ~ so sehr / vermisse / ich / dich
lachen | mit dir / *lache / ich / am meisten | mit dich = mit luôn đi với Dativ: mit dir. | ich / lache / mit dir / am meisten ~ am meisten / lache / ich / mit dir ~ ich / lache / am meisten / mit dir
junge | der Junge / *sucht / seinen Ball | sein Ball = suchen cần Akkusativ, nên sein Ball thành seinen Ball. | seinen Ball / sucht / der Junge
sich-freuen | ich / *freue / mich / auf dich | auf dir = sich freuen auf cần Akkusativ: auf dich. | auf dich / freue / ich / mich
nichte | ich / *kaufe / meiner Nichte / ein Eis | meine Nichte = Mua cho ai thì người đó ở Dativ: meiner Nichte. | meiner Nichte / kaufe / ich / ein Eis ~ ein Eis / kaufe / ich / meiner Nichte
streiten | meine Brüder / *streiten / jeden Tag | streitet = Meine Brüder là số nhiều nên dùng streiten. | jeden Tag / streiten / meine Brüder
hochzeit | die Hochzeit / *ist / am Strand | an den Strand = Ở đâu thì an dùng Dativ: am Strand. | am Strand / ist / die Hochzeit
sueden | im Süden / *ist / es / immer / warm | sind = Với es thì sein thành ist: es ist warm. | es / ist / im Süden / immer / warm ~ es / ist / immer / warm / im Süden ~ immer / ist / es / im Süden / warm ~ es / ist / immer / im Süden / warm ~ warm / ist / es / im Süden / immer ~ warm / ist / es / immer / im Süden ~ immer / ist / es / warm / im Süden
gehoeren | wem / *gehört / der Schlüssel | den Schlüssel = Vật thuộc về ai là chủ ngữ của gehören: der Schlüssel. | =
westen | die Sonne / *geht / im Westen / ^unter | untergeht = untergehen tách đôi: geht đứng thứ hai, unter về cuối. | im Westen / geht / die Sonne / unter
gluecklich | mit dir / *bin / ich / glücklich | bist = Với ich, sein thành bin: ich bin. | ich / bin / mit dir / glücklich ~ ich / bin / glücklich / mit dir ~ glücklich / bin / ich / mit dir
siebzehn | im Bus / *sitzen / siebzehn Leute | in den Bus = Ngồi ở đâu thì in dùng Dativ: im Bus. | siebzehn Leute / sitzen / im Bus
sechs | um sechs / *bin / ich / da | am sechs = Nói giờ thì dùng um: um sechs. | ich / bin / um sechs / da ~ da / bin / ich / um sechs ~ ich / bin / da / um sechs
einundzwanzig | sie / *wird / morgen / einundzwanzig | | morgen / wird / sie / einundzwanzig ~ einundzwanzig / wird / sie / morgen ~ sie / wird / einundzwanzig / morgen
fuer | das Geschenk / *ist / für dich | für dir = für luôn đi với Akkusativ: für dich. | für dich / ist / das Geschenk
acht | ich / *schlafe / acht Stunden | schläft = Với ich, động từ có đuôi -e: ich schlafe. | acht Stunden / schlafe / ich

brot | ich / *esse / gern / Brot mit Butter | esst = Với ich, động từ có đuôi -e: ich esse. | Brot mit Butter / esse / ich / gern ~ ich / esse / Brot mit Butter / gern ~ gern / esse / ich / Brot mit Butter
birne | ich / *möchte / eine Birne | einer Birne = möchten cần Akkusativ: eine Birne. | eine Birne / möchte / ich
ei | *möchtest / du / ein Ei | einen Ei = Das Ei giống trung, Akkusativ vẫn là ein Ei. | =
kuchen | Oma / *backt / einen Kuchen | ein Kuchen = backen cần Akkusativ, nên ein Kuchen thành einen Kuchen. | einen Kuchen / backt / Oma
reis | Reis / *esse / ich / jeden Tag | jeder Tag = Nói “mỗi ngày” thì dùng Akkusativ: jeden Tag. | ich / esse / jeden Tag / Reis ~ jeden Tag / esse / ich / Reis ~ ich / esse / Reis / jeden Tag
obst | in Vietnam / *gibt / es / viel Obst | viele Obst = Obst không đếm được nên là viel Obst. | es / gibt / in Vietnam / viel Obst ~ es / gibt / viel Obst / in Vietnam ~ viel Obst / gibt / es / in Vietnam
tee | *trinkst / du / Tee / mit Zucker | trinkt = Với du, động từ có đuôi -st: du trinkst. | =
salz | die Suppe / *braucht / Salz | brauchen = Die Suppe là số ít nên động từ có đuôi -t: braucht. | Salz / braucht / die Suppe
kaese | der Käse / *kommt / aus Holland | den Käse = Der Käse là chủ ngữ của kommt nên giữ der. | aus Holland / kommt / der Käse
moechten | ich / *möchte / bitte / ^zahlen | zahle = Sau möchten, động từ thứ hai giữ nguyên mẫu ở cuối: zahlen. | ich / möchte / zahlen / bitte
moegen | ich / *mag / keine Oliven | mögen = Với ich, mögen thành mag: ich mag. | keine Oliven / mag / ich
finden | ich / *finde / die Nudeln / nicht | findet = Với ich, động từ có đuôi -e: ich finde. | die Nudeln / finde / ich / nicht
liter | ich / *trinke / zwei Liter / am Tag | trinkt = Với ich, động từ có đuôi -e: ich trinke. | am Tag / trinke / ich / zwei Liter ~ zwei Liter / trinke / ich / am Tag ~ ich / trinke / am Tag / zwei Liter ~ zwei Liter / am Tag / trinke / ich
kosten | was / *kostet / die Tasche | kosten = Die Tasche là một cái nên động từ có đuôi -t: kostet. | =
schmecken | wie / *schmeckt / dir / die Suppe | dich = schmecken cần Dativ: dir. | wie / schmeckt / die Suppe / dir
sonderangebot | heute / *gibt / es / ein Sonderangebot | | es / gibt / heute / ein Sonderangebot ~ ein Sonderangebot / gibt / es / heute ~ es / gibt / ein Sonderangebot / heute
probieren | *probier / mal / den Käse | der Käse = probieren cần Akkusativ, nên der Käse thành den Käse. | probier / den Käse / mal
mitbringen | *bringst / du / mir / Obst / ^mit | mitbringst = mitbringen tách đôi: bringst đứng đầu, mit về cuối. | =
kaufen | ich / *kaufe / dir / ein Eis | dich = Mua cho ai thì người đó ở Dativ: dir. | dir / kaufe / ich / ein Eis ~ ein Eis / kaufe / ich / dir
kein | ich / *habe / kein Geld / ^dabei | keinen Geld = Das Geld giống trung, Akkusativ vẫn là kein Geld. | kein Geld / habe / ich / dabei
dose | die Dose / *geht / nicht / ^auf | aufgeht = aufgehen tách đôi: geht đứng thứ hai, auf về cuối. | =
noch | *haben / Sie / noch / einen Wunsch | ein Wunsch = haben cần Akkusativ, nên ein Wunsch thành einen Wunsch. | =
backen | am Sonntag / *backe / ich / einen Kuchen | ein Kuchen = backen cần Akkusativ, nên ein Kuchen thành einen Kuchen. | ich / backe / am Sonntag / einen Kuchen ~ einen Kuchen / backe / ich / am Sonntag ~ ich / backe / einen Kuchen / am Sonntag
schinken | ich / *nehme / den Schinken dort | der Schinken dort = nehmen cần Akkusativ, nên der Schinken thành den Schinken. | den Schinken dort / nehme / ich
karotte | der Hase / *frisst / eine Karotte | fresst = fressen đổi âm với er: der Hase frisst. | eine Karotte / frisst / der Hase
pfannkuchen | zum Frühstück / *gibt / es / Pfannkuchen | geben = Cụm es gibt không đổi, dù món đó là số nhiều. | es / gibt / zum Frühstück / Pfannkuchen ~ Pfannkuchen / gibt / es / zum Frühstück ~ es / gibt / Pfannkuchen / zum Frühstück ~ Pfannkuchen / zum Frühstück / gibt / es
stueck | *möchtest / du / ein Stück Torte | möchte = Với du, möchten thành möchtest: du möchtest. | =
vergleichen | ich / *vergleiche / immer / die Preise | den Preise = Die Preise là số nhiều, Akkusativ vẫn là die Preise. | immer / vergleiche / ich / die Preise ~ die Preise / vergleiche / ich / immer ~ ich / vergleiche / die Preise / immer
wuerstchen | die Würstchen / *liegen / auf dem Grill | auf den Grill = Nằm ở đâu thì auf dùng Dativ: auf dem Grill. | auf dem Grill / liegen / die Würstchen
mehl | für den Teig / *brauchst / du / Mehl | für dem Teig = für luôn đi với Akkusativ: für den Teig. | du / brauchst / für den Teig / Mehl ~ du / brauchst / Mehl / für den Teig ~ Mehl / brauchst / du / für den Teig ~ Mehl / für den Teig / brauchst / du
tuete | *brauchen / Sie / eine Tüte | ein Tüte = Die Tüte giống cái nên là eine Tüte. | =
spinat | mit Spinat / *wird / man / stark | werden = Với man, werden thành wird: man wird. | man / wird / mit Spinat / stark ~ stark / wird / man / mit Spinat ~ man / wird / stark / mit Spinat
lauch | in die Suppe / *kommt / noch / Lauch | in der Suppe = Cho vào đâu thì in dùng Akkusativ: in die Suppe. | Lauch / kommt / noch / in die Suppe
haette-gern | ich / *hätte / gern / einen Tee | ein Tee = hätte gern cần Akkusativ, nên ein Tee thành einen Tee. | einen Tee / hätte / ich / gern ~ gern / hätte / ich / einen Tee ~ ich / hätte / einen Tee / gern
markt | samstags / *gehe / ich / auf den Markt | geht = Với ich, động từ có đuôi -e: ich gehe. | ich / gehe / samstags / auf den Markt ~ auf den Markt / gehe / ich / samstags ~ ich / gehe / auf den Markt / samstags
teig | der Teig / *muss / eine Stunde / ^ruhen | ruht = Sau müssen, động từ thứ hai giữ nguyên mẫu ở cuối: ruhen. | eine Stunde / muss / der Teig / ruhen
etwas | *möchtest / du / etwas / ^trinken | trinkst = Sau möchten, động từ thứ hai giữ nguyên mẫu ở cuối: trinken. | =

haus | das Haus / *hat / einen Garten | ein Garten = haben cần Akkusativ, nên ein Garten thành einen Garten. | einen Garten / hat / das Haus
sofa | die Katze / *schläft / auf dem Sofa | auf das Sofa = Ngủ ở đâu thì auf dùng Dativ: auf dem Sofa. | auf dem Sofa / schläft / die Katze
wohnzimmer | wir / *sitzen / im Wohnzimmer | ins Wohnzimmer = Ngồi ở đâu thì in dùng Dativ: im Wohnzimmer. | im Wohnzimmer / sitzen / wir
badewanne | ich / *liege / gern / in der Badewanne | in die Badewanne = Nằm ở đâu thì in dùng Dativ: in der Badewanne. | in der Badewanne / liege / ich / gern ~ gern / liege / ich / in der Badewanne ~ ich / liege / in der Badewanne / gern
kueche | in der Küche / *riecht / es / gut | in die Küche = Ở đâu thì in dùng Dativ: in der Küche. | es / riecht / in der Küche / gut ~ es / riecht / gut / in der Küche ~ gut / riecht / es / in der Küche
flur | die Schuhe / *stehen / im Flur | in den Flur = Đứng ở đâu thì in dùng Dativ: im Flur. | im Flur / stehen / die Schuhe
stock | ich / *wohne / im dritten Stock | wohnt = Với ich, động từ có đuôi -e: ich wohne. | im dritten Stock / wohne / ich
regal | im Regal / *stehen / viele Bücher | steht = Viele Bücher là số nhiều nên dùng stehen. | viele Bücher / stehen / im Regal
bad | das Bad / *hat / kein Fenster | keinen Fenster = Das Fenster giống trung, Akkusativ vẫn là kein Fenster. | kein Fenster / hat / das Bad
dunkel | im Winter / *ist / es / früh / dunkel | | es / ist / im Winter / früh / dunkel ~ es / ist / früh / dunkel / im Winter ~ früh / ist / es / im Winter / dunkel ~ dunkel / ist / es / im Winter / früh ~ früh / ist / es / dunkel / im Winter ~ es / ist / früh / im Winter / dunkel
umziehen | nächsten Monat / *ziehen / wir / ^um | umziehen = umziehen tách đôi: ziehen đứng thứ hai, um về cuối. | wir / ziehen / nächsten Monat / um
gefallen | das Kleid / *gefällt / mir | mich = gefallen cần Dativ: mir. | mir / gefällt / das Kleid
einziehen | wann / *ziehst / du / bei mir / ^ein | bei mich = bei luôn đi với Dativ: bei mir. | =
suchen | ich / *suche / meine Brille | meiner Brille = suchen cần Akkusativ: meine Brille. | meine Brille / suche / ich
stehen | die Vase / *steht / auf dem Tisch | auf den Tisch = Đứng ở đâu thì auf dùng Dativ: auf dem Tisch. | auf dem Tisch / steht / die Vase
mieten | wir / *mieten / ein Haus am See | einen Haus am See = Das Haus giống trung, Akkusativ vẫn là ein Haus. | ein Haus am See / mieten / wir
liegen | dein Handy / *liegt / im Bad | ins Bad = Nằm ở đâu thì in dùng Dativ: im Bad. | im Bad / liegt / dein Handy
haengen | unser Foto / *hängt / im Flur | in den Flur = Treo ở đâu thì in dùng Dativ: im Flur. | im Flur / hängt / unser Foto
tuer | wer / *klopft / an die Tür | klopfst = Với wer, động từ có đuôi -t: wer klopft. | =
anzeige | ich / *habe / deine Anzeige / ^gelesen | gelest = lesen là động từ bất quy tắc: gelesen. | deine Anzeige / habe / ich / gelesen
arbeitszimmer | im Arbeitszimmer / *ist / es / ruhig | | es / ist / im Arbeitszimmer / ruhig ~ es / ist / ruhig / im Arbeitszimmer ~ ruhig / ist / es / im Arbeitszimmer
sehen | vom Balkon / *sehe / ich / den Fluss | der Fluss = sehen cần Akkusativ, nên der Fluss thành den Fluss. | ich / sehe / vom Balkon / den Fluss ~ den Fluss / sehe / ich / vom Balkon ~ ich / sehe / den Fluss / vom Balkon
putzen | heute / *putzt / du / das Bad | putzen = Với du, putzen thành putzt: du putzt. | du / putzt / heute / das Bad ~ das Bad / putzt / du / heute ~ du / putzt / das Bad / heute
zeigen | *zeig / mir / dein Zimmer | mich = Chỉ cho ai thì người đó ở Dativ: mir. | zeig / dein Zimmer / mir
schluessel | ich / *habe / meinen Schlüssel / ^verloren | mein Schlüssel = verlieren cần Akkusativ: meinen Schlüssel. | meinen Schlüssel / habe / ich / verloren
waschen | ich / *wasche / am Sonntag | im Sonntag = Nói ngày trong tuần thì dùng am: am Sonntag. | am Sonntag / wasche / ich
bauen | meine Eltern / *bauen / ein Haus | baut = Meine Eltern là số nhiều nên dùng bauen. | ein Haus / bauen / meine Eltern
aufzug | der Aufzug / *fährt / heute / nicht | fahrt = fahren đổi âm với er: der Aufzug fährt. | heute / fährt / der Aufzug / nicht
anruf | ich / *warte / auf deinen Anruf | auf deinem Anruf = warten auf cần Akkusativ: auf deinen Anruf. | auf deinen Anruf / warte / ich
decke | *teilen / wir / uns / die Decke | teilt = Với wir, động từ có đuôi -en: wir teilen. | =
ab | ab Mai / *wohne / ich / in Köln | nach Köln = Sống ở thành phố nào thì dùng in: in Köln. | ich / wohne / ab Mai / in Köln ~ in Köln / wohne / ich / ab Mai ~ ich / wohne / in Köln / ab Mai
ruhig | nachts / *ist / die Straße / ruhig | | die Straße / ist / nachts / ruhig ~ ruhig / ist / die Straße / nachts ~ die Straße / ist / ruhig / nachts
gemuetlich | bei dir / *ist / es / so gemütlich | bei dich = bei luôn đi với Dativ: bei dir. | es / ist / bei dir / so gemütlich ~ es / ist / so gemütlich / bei dir ~ so gemütlich / ist / es / bei dir
zeitung | Opa / *liest / jeden Morgen / Zeitung | jeder Morgen = Nói “mỗi sáng” thì dùng Akkusativ: jeden Morgen. | jeden Morgen / liest / Opa / Zeitung ~ Zeitung / liest / Opa / jeden Morgen ~ Opa / liest / Zeitung / jeden Morgen

aufstehen | ich / *stehe / um sechs Uhr / ^auf | aufstehe = aufstehen tách đôi: stehe đứng thứ hai, auf về cuối. | um sechs Uhr / stehe / ich / auf
trinken | wir / *trinken / abends / Tee | trinkt = Với wir, động từ có đuôi -en: wir trinken. | abends / trinken / wir / Tee ~ Tee / trinken / wir / abends ~ wir / trinken / Tee / abends
fernsehen | am Abend / *sehen / wir / ^fern | fernsehen = fernsehen tách đôi: sehen đứng thứ hai, fern về cuối. | wir / sehen / am Abend / fern
anfangen | der Film / *fängt / gleich / ^an | anfängt = anfangen tách đôi: fängt đứng thứ hai, an về cuối. | gleich / fängt / der Film / an
antworten | warum / *antwortest / du / nicht | antwortet = Với du, antworten có đuôi -est: du antwortest. | =
einkaufen | samstags / *kaufe / ich / ^ein | einkaufe = einkaufen tách đôi: kaufe đứng thứ hai, ein về cuối. | ich / kaufe / samstags / ein
abholen | ich / *hole / dich / vom Bahnhof / ^ab | abhole = abholen tách đôi: hole đứng thứ hai, ab về cuối. | vom Bahnhof / hole / ich / dich / ab ~ dich / hole / ich / vom Bahnhof / ab ~ ich / hole / vom Bahnhof / dich / ab
kochen | heute / *koche / ich / Pho | kocht = Với ich, động từ có đuôi -e: ich koche. | ich / koche / heute / Pho ~ Pho / koche / ich / heute ~ ich / koche / Pho / heute
aufraeumen | *räumst / du / bitte / dein Zimmer / ^auf | aufräumst = aufräumen tách đôi: räumst đứng đầu, auf về cuối. | räumst / du / dein Zimmer / bitte / auf
bringen | *bringst / du / mir / ein Wasser | mich = Mang cho ai thì người đó ở Dativ: mir. | =
woche | nächste Woche / *habe / ich / Urlaub | hat = Với ich, haben thành habe: ich habe. | ich / habe / nächste Woche / Urlaub ~ Urlaub / habe / ich / nächste Woche ~ ich / habe / Urlaub / nächste Woche
anrufen | *ruf / mich / später / ^an | mir = anrufen cần Akkusativ: mich. | ruf / später / mich / an
fragen | *darf / ich / dich / etwas / ^fragen | dir = fragen cần Akkusativ: dich. | =
aufwachen | ich / *wache / oft / nachts / ^auf | aufwache = aufwachen tách đôi: wache đứng thứ hai, auf về cuối. | ich / wache / nachts / oft / auf ~ nachts / wache / ich / oft / auf ~ oft / wache / ich / nachts / auf
dienstag | am Dienstag / *gehe / ich / zum Arzt | im Dienstag = Nói ngày trong tuần thì dùng am: am Dienstag. | ich / gehe / am Dienstag / zum Arzt ~ zum Arzt / gehe / ich / am Dienstag ~ ich / gehe / zum Arzt / am Dienstag
wann | wann / *sehen / wir / uns / ^wieder | sieht = Với wir, động từ có đuôi -en: wir sehen. | =
ausgehen | heute / *gehen / wir / zu zweit / ^aus | ausgehen = ausgehen tách đôi: gehen đứng thứ hai, aus về cuối. | wir / gehen / heute / zu zweit / aus ~ zu zweit / gehen / wir / heute / aus ~ wir / gehen / zu zweit / heute / aus
um | *treffen / wir / uns / um acht | am acht = Nói giờ thì dùng um: um acht. | =
muede | nach der Arbeit / *bin / ich / müde | nach die Arbeit = nach luôn đi với Dativ: nach der Arbeit. | ich / bin / nach der Arbeit / müde ~ müde / bin / ich / nach der Arbeit ~ ich / bin / müde / nach der Arbeit
ankommen | wann / *kommst / du / in Berlin / ^an | nach Berlin = ankommen hỏi “ở đâu” nên dùng in: in Berlin. | =
termin | ich / *habe / um drei / einen Termin | ein Termin = haben cần Akkusativ, nên ein Termin thành einen Termin. | um drei / habe / ich / einen Termin ~ einen Termin / habe / ich / um drei ~ ich / habe / einen Termin / um drei ~ einen Termin / um drei / habe / ich
abfahren | der letzte Bus / *fährt / um elf / ^ab | abfährt = abfahren tách đôi: fährt đứng thứ hai, ab về cuối. | um elf / fährt / der letzte Bus / ab
schicken | *schick / mir / ein Foto / von dir | mich = Gửi cho ai thì người đó ở Dativ: mir. | schick / mir / von dir / ein Foto
kindergarten | mein Sohn / *liebt / den Kindergarten | der Kindergarten = lieben cần Akkusativ: den Kindergarten. | den Kindergarten / liebt / mein Sohn
geschaeft | sonntags / *sind / die Geschäfte / zu | ist = Die Geschäfte là số nhiều nên dùng sind. | die Geschäfte / sind / sonntags / zu ~ zu / sind / die Geschäfte / sonntags ~ die Geschäfte / sind / zu / sonntags
vorbereiten | ich / *bereite / das Abendessen / ^vor | vorbereite = vorbereiten tách đôi: bereite đứng thứ hai, vor về cuối. | das Abendessen / bereite / ich / vor
stunde | wir / *haben / zwei Stunden / ^telefoniert | sind = telefonieren tạo Perfekt với haben: wir haben telefoniert. | zwei Stunden / haben / wir / telefoniert
jeder | ich / *denke / jeden Tag / an dich | an dir = denken an cần Akkusativ: an dich. | jeden Tag / denke / ich / an dich ~ an dich / denke / ich / jeden Tag ~ ich / denke / an dich / jeden Tag
wecker | mein Wecker / *klingelt / um sechs | am sechs = Nói giờ thì dùng um: um sechs. | um sechs / klingelt / mein Wecker
naechste | wir / *sehen / uns / nächste Woche | sieht = Với wir, động từ có đuôi -en: wir sehen. | nächste Woche / sehen / wir / uns
absagen | ich / *muss / leider / ^absagen | absage = Sau müssen, động từ thứ hai giữ nguyên mẫu ở cuối: absagen. | leider / muss / ich / absagen
kino | *kommst / du / mit / ins Kino | im Kino = Đi vào đâu thì in dùng Akkusativ: ins Kino. | kommst / du / ins Kino / mit
manchmal | manchmal / *koche / ich / koreanisch | kochen = Với ich, động từ có đuôi -e: ich koche. | ich / koche / manchmal / koreanisch ~ koreanisch / koche / ich / manchmal ~ ich / koche / koreanisch / manchmal
am | am Sonntag / *schlafe / ich / lange | im Sonntag = Nói ngày trong tuần thì dùng am: am Sonntag. | ich / schlafe / am Sonntag / lange ~ ich / schlafe / lange / am Sonntag ~ lange / schlafe / ich / am Sonntag
nach | nach dem Essen / *trinke / ich / Kaffee | nach das Essen = nach luôn đi với Dativ: nach dem Essen. | ich / trinke / nach dem Essen / Kaffee ~ Kaffee / trinke / ich / nach dem Essen ~ ich / trinke / Kaffee / nach dem Essen
zuerst | zuerst / *trinke / ich / einen Tee | ein Tee = trinken cần Akkusativ, nên ein Tee thành einen Tee. | ich / trinke / zuerst / einen Tee ~ einen Tee / trinke / ich / zuerst ~ ich / trinke / einen Tee / zuerst
mit | ich / *möchte / mit dir / ^reisen | mit dich = mit luôn đi với Dativ: mit dir. | mit dir / möchte / ich / reisen

wetter | wie / *ist / das Wetter / bei euch | der Wetter = Wetter giống trung nên là das Wetter. | wie / ist / bei euch / das Wetter
freizeit | in der Freizeit / *male / ich | in die Freizeit = Nói lúc nào thì in dùng Dativ: in der Freizeit. | ich / male / in der Freizeit
sonne | ich / *liebe / die Sonne | der Sonne = lieben cần Akkusativ: die Sonne. | die Sonne / liebe / ich
windig | an der Küste / *ist / es / immer / windig | an die Küste = Ở đâu thì an dùng Dativ: an der Küste. | es / ist / an der Küste / immer / windig ~ es / ist / immer / windig / an der Küste ~ immer / ist / es / an der Küste / windig ~ es / ist / immer / an der Küste / windig ~ windig / ist / es / an der Küste / immer ~ windig / ist / es / immer / an der Küste ~ immer / ist / es / windig / an der Küste
regen | der Regen / *hört / nicht / ^auf | aufhört = aufhören tách đôi: hört đứng thứ hai, auf về cuối. | =
schnee | in Hanoi / *gibt / es / keinen Schnee | kein Schnee = es gibt cần Akkusativ, nên kein Schnee thành keinen Schnee. | es / gibt / in Hanoi / keinen Schnee ~ es / gibt / keinen Schnee / in Hanoi ~ keinen Schnee / gibt / es / in Hanoi
fruehling | im Frühling / *blühen / die Bäume | blüht = Die Bäume là số nhiều nên dùng blühen. | die Bäume / blühen / im Frühling
sommer | im Sommer / *fahren / wir / ans Meer | fahrt = Với wir, động từ có đuôi -en: wir fahren. | wir / fahren / im Sommer / ans Meer ~ ans Meer / fahren / wir / im Sommer ~ wir / fahren / ans Meer / im Sommer
schlecht | mir / *geht / es / heute / schlecht | ich = Nói về sức khỏe thì dùng Dativ: mir geht es schlecht. | es / geht / mir / heute / schlecht ~ heute / geht / es / mir / schlecht ~ es / geht / mir / schlecht / heute ~ mir / geht / es / schlecht / heute ~ schlecht / geht / es / mir / heute
foto | *schick / mir / bitte / ein Foto | mich = Gửi cho ai thì người đó ở Dativ: mir. | schick / mir / ein Foto / bitte ~ schick / bitte / mir / ein Foto ~ bitte / schick / mir / ein Foto
getraenk | welches Getränk / *möchtest / du | welcher Getränk = Das Getränk giống trung nên là welches Getränk. | =
grillen | bei Sonne / *grillen / wir / im Park | in den Park = Làm gì ở đâu thì in dùng Dativ: im Park. | wir / grillen / bei Sonne / im Park ~ im Park / grillen / wir / bei Sonne ~ wir / grillen / im Park / bei Sonne ~ bei Sonne / im Park / grillen / wir
treffen | heute / *treffe / ich / Lan | trefft = Với ich, động từ có đuôi -e: ich treffe. | ich / treffe / heute / Lan ~ Lan / treffe / ich / heute ~ ich / treffe / Lan / heute
leider | leider / *habe / ich / keine Zeit | kein Zeit = Die Zeit giống cái nên là keine Zeit. | ich / habe / leider / keine Zeit ~ keine Zeit / habe / ich / leider ~ ich / habe / keine Zeit / leider
schwimmen | ich / *kann / nicht / schwimmen | schwimme = Sau können, động từ thứ hai giữ nguyên mẫu: schwimmen. | schwimmen / kann / ich / nicht
nehmen | ich / *nehme / den Bus | der Bus = nehmen cần Akkusativ, nên der Bus thành den Bus. | den Bus / nehme / ich
hunger | ich / *habe / noch / keinen Hunger | kein Hunger = haben cần Akkusativ, nên kein Hunger thành keinen Hunger. | noch / habe / ich / keinen Hunger
vergessen | ich / *vergesse / dich / nie | dir = vergessen cần Akkusativ: dich. | dich / vergesse / ich / nie ~ nie / vergesse / ich / dich
wandern | wir / *wandern / in den Bergen | in dem Bergen = Die Berge là số nhiều, Dativ là in den Bergen. | in den Bergen / wandern / wir
steigen | wir / *steigen / auf den Turm | auf der Turm = Leo lên đâu thì auf dùng Akkusativ: auf den Turm. | auf den Turm / steigen / wir
joggen | morgens / *jogge / ich / am Fluss | joggt = Với ich, động từ có đuôi -e: ich jogge. | ich / jogge / morgens / am Fluss ~ am Fluss / jogge / ich / morgens ~ ich / jogge / am Fluss / morgens ~ morgens / am Fluss / jogge / ich
schenken | was / *schenkst / du / deiner Mutter | deine Mutter = Tặng cho ai thì người đó ở Dativ: deiner Mutter. | =
reisen | wir / *reisen / gern / mit dem Zug | mit den Zug = mit luôn đi với Dativ: mit dem Zug. | mit dem Zug / reisen / wir / gern ~ gern / reisen / wir / mit dem Zug ~ wir / reisen / mit dem Zug / gern
fliegen | im Dezember / *fliegen / wir / nach Hause | zu Hause = Đi về nhà là nach Hause; zu Hause là đang ở nhà. | wir / fliegen / im Dezember / nach Hause ~ nach Hause / fliegen / wir / im Dezember ~ wir / fliegen / nach Hause / im Dezember
sich-interessieren | *interessierst / du / dich / für Kunst | dir = sich interessieren cần Akkusativ: dich. | =
gewitter | bei Gewitter / *habe / ich / Angst | hat = Với ich, haben thành habe: ich habe. | ich / habe / bei Gewitter / Angst ~ Angst / habe / ich / bei Gewitter ~ ich / habe / Angst / bei Gewitter ~ Angst / bei Gewitter / habe / ich
feiern | wie / *feiert / ihr / Neujahr | feierst = Với ihr, động từ có đuôi -t: ihr feiert. | =
traeumen | ich / *träume / oft / von dir | von dich = von luôn đi với Dativ: von dir. | oft / träume / ich / von dir ~ von dir / träume / ich / oft ~ ich / träume / von dir / oft
einladen | ich / *lade / dich / zum Essen / ^ein | einlade = einladen tách đôi: lade đứng thứ hai, ein về cuối. | zum Essen / lade / ich / dich / ein ~ dich / lade / ich / zum Essen / ein ~ ich / lade / zum Essen / dich / ein
surfen | abends / *surfe / ich / im Internet | surft = Với ich, động từ có đuôi -e: ich surfe. | ich / surfe / abends / im Internet ~ im Internet / surfe / ich / abends ~ ich / surfe / im Internet / abends
verein | in welchem Verein / *spielst / du | in welchen Verein = Chơi ở đâu thì in dùng Dativ: in welchem Verein. | =
vielleicht | vielleicht / *regnet / es / morgen | | es / regnet / vielleicht / morgen ~ morgen / regnet / es / vielleicht ~ es / regnet / morgen / vielleicht
gern | ich / *tanze / gern / mit dir | mit dich = mit luôn đi với Dativ: mit dir. | mit dir / tanze / ich / gern ~ gern / tanze / ich / mit dir ~ ich / tanze / mit dir / gern
geschenk | *mach / dein Geschenk / ^auf | deinen Geschenk = Das Geschenk giống trung, Akkusativ vẫn là dein Geschenk. | =
schach | beim Schach / *verliere / ich / immer | verliert = Với ich, động từ có đuôi -e: ich verliere. | ich / verliere / beim Schach / immer ~ ich / verliere / immer / beim Schach ~ immer / verliere / ich / beim Schach
lieber | ich / *bleibe / lieber / zu Hause | nach Hause = Ở nhà là zu Hause; nach Hause là đi về nhà. | zu Hause / bleibe / ich / lieber ~ lieber / bleibe / ich / zu Hause ~ ich / bleibe / zu Hause / lieber
smartphone | *leg / mal / dein Smartphone / ^weg | wegleg = weglegen tách đôi: leg đứng đầu, weg về cuối. | leg / dein Smartphone / mal / weg
es-gibt | es / *gibt / hier / viele Cafés | geben = Cụm es gibt không đổi, dù đi với số nhiều. | hier / gibt / es / viele Cafés ~ viele Cafés / gibt / es / hier ~ es / gibt / viele Cafés / hier

schule | die Schule / *beginnt / um acht | am acht = Nói giờ thì dùng um: um acht. | um acht / beginnt / die Schule
unterricht | der Unterricht / *fällt / heute / ^aus | ausfällt = ausfallen tách đôi: fällt đứng thứ hai, aus về cuối. | heute / fällt / der Unterricht / aus
stift | *hast / du / einen Stift / für mich | ein Stift = haben cần Akkusativ, nên ein Stift thành einen Stift. | hast / du / für mich / einen Stift
problem | wir / *lösen / das Problem / zusammen | den Problem = Problem giống trung, Akkusativ vẫn là das Problem. | zusammen / lösen / wir / das Problem ~ das Problem / lösen / wir / zusammen ~ wir / lösen / zusammen / das Problem
aufgabe | diese Aufgabe / *verstehe / ich / nicht | dieser Aufgabe = verstehen cần Akkusativ: diese Aufgabe. | ich / verstehe / diese Aufgabe / nicht
bus | der Bus / *kommt / in fünf Minuten | in fünf Minute = Sau fünf phải dùng số nhiều: Minuten. | in fünf Minuten / kommt / der Bus
antwort | ich / *warte / auf deine Antwort | auf deiner Antwort = warten auf cần Akkusativ: auf deine Antwort. | auf deine Antwort / warte / ich
brief | Oma / *schreibt / mir / einen Brief | mich = Viết cho ai thì người đó ở Dativ: mir. | einen Brief / schreibt / mir / Oma ~ einen Brief / schreibt / Oma / mir ~ mir / schreibt / Oma / einen Brief
arzt | der Arzt / *hat / heute / keine Zeit | kein Zeit = Die Zeit giống cái nên là keine Zeit. | heute / hat / der Arzt / keine Zeit ~ keine Zeit / hat / der Arzt / heute ~ der Arzt / hat / keine Zeit / heute
wecken | *weckst / du / mich / um sieben | mir = wecken cần Akkusativ: mich. | weckst / du / um sieben / mich
koennen | *kannst / du / mir / ^helfen | mich = helfen cần Dativ: mir. | =
erklaeren | *kannst / du / mir / den Dativ / ^erklären | der Dativ = erklären cần Akkusativ, nên der Dativ thành den Dativ. | kannst / du / den Dativ / mir / erklären
wissen | ich / *weiß / es / leider / nicht | | leider / weiß / ich / es / nicht
wollen | ich / *will / bei dir / ^sein | bei dich = bei luôn đi với Dativ: bei dir. | bei dir / will / ich / sein
gestern | gestern / *habe / ich / lange / ^geschlafen | geschlaft = schlafen là động từ bất quy tắc: geschlafen. | ich / habe / gestern / lange / geschlafen ~ lange / habe / ich / gestern / geschlafen
muessen | ich / *muss / heute / lange / ^arbeiten | arbeite = Sau müssen, động từ thứ hai giữ nguyên mẫu ở cuối: arbeiten. | heute / muss / ich / lange / arbeiten ~ lange / muss / ich / heute / arbeiten
zuhoeren | du / *hörst / mir / nie / ^zu | mich = zuhören cần Dativ: mir. | mir / hörst / du / nie / zu ~ nie / hörst / du / mir / zu
helfen | er / *hilft / seiner Schwester | seine Schwester = helfen cần Dativ: seiner Schwester. | seiner Schwester / hilft / er
besuchen | im Sommer / *besuche / ich / dich | dir = besuchen cần Akkusativ: dich. | ich / besuche / dich / im Sommer ~ dich / besuche / ich / im Sommer ~ ich / besuche / im Sommer / dich
nachsprechen | die Kinder / *sprechen / das Wort / ^nach | nachsprechen = nachsprechen tách đôi: sprechen đứng thứ hai, nach về cuối. | das Wort / sprechen / die Kinder / nach
morgen | morgen / *fliege / ich / nach Vietnam | zu Vietnam = Đi tới nước không có mạo từ thì dùng nach: nach Vietnam. | ich / fliege / morgen / nach Vietnam ~ nach Vietnam / fliege / ich / morgen ~ ich / fliege / nach Vietnam / morgen
sollen | *soll / ich / dir / ^helfen | dich = helfen cần Dativ: dir. | =
denken | *denkst / du / an mich | an mir = denken an cần Akkusativ: an mich. | =
zeichnen | er / *zeichnet / ein Haus | einen Haus = Das Haus giống trung, Akkusativ vẫn là ein Haus. | ein Haus / zeichnet / er
zumachen | *mach / die Augen / ^zu | den Augen = zumachen cần Akkusativ: die Augen. | =
bestehen | ich / *habe / den Test / ^bestanden | der Test = bestehen cần Akkusativ, nên der Test thành den Test. | den Test / habe / ich / bestanden
leihen | *leihst / du / mir / deinen Stift | dein Stift = Vật cho mượn ở Akkusativ: deinen Stift. | leihst / du / deinen Stift / mir
markieren | sie / *markiert / neue Wörter / gelb | markierst = Với sie (cô ấy), động từ có đuôi -t: sie markiert. | neue Wörter / markiert / sie / gelb ~ gelb / markiert / sie / neue Wörter
losfahren | um sieben / *fahren / wir / ^los | losfahren = losfahren tách đôi: fahren đứng thứ hai, los về cuối. | wir / fahren / um sieben / los
aussprechen | wie / *spricht / man / das / ^aus | ausspricht = aussprechen tách đôi: spricht đứng thứ hai, aus về cuối. | =
laufen | wir / *laufen / zur Schule | zum Schule = Die Schule giống cái nên là zur Schule. | zur Schule / laufen / wir
nervoes | vor Prüfungen / *bin / ich / nervös | bist = Với ich, sein thành bin: ich bin. | ich / bin / vor Prüfungen / nervös ~ nervös / bin / ich / vor Prüfungen ~ ich / bin / nervös / vor Prüfungen
fahrkarte | ohne Fahrkarte / *wird / es / teuer | | es / wird / ohne Fahrkarte / teuer ~ es / wird / teuer / ohne Fahrkarte ~ teuer / wird / es / ohne Fahrkarte
sich-anmelden | ich / *melde / mich / zum Kurs / ^an | mir = sich anmelden cần Akkusativ: mich. | zum Kurs / melde / ich / mich / an ~ mich / melde / ich / zum Kurs / an
endlich | endlich / *bist / du / da | | du / bist / endlich / da ~ da / bist / du / endlich
loesung | *hast / du / die Lösung / ^gefunden | gefindet = finden là động từ bất quy tắc: gefunden. | =
ski | *kannst / du / Ski / ^fahren | fährst = Sau können, động từ thứ hai giữ nguyên mẫu ở cuối: fahren. | =
`;
