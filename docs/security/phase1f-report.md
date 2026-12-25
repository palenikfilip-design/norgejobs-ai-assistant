# Fáze 1F – závěrečný report

Datum: 25. 12. 2026. Schválený rozsah: osm varování ze závěrečného auditu 1E. Žádný nález nebyl ignorován a nebyly opravovány jiné bezpečnostní nálezy.

## Stav osmi nálezů

| Nález | Změna a ověření | Stav |
|---|---|---|
| Soukromí zobrazení e-mailu (`lov_finding_0c16edf8b374e90d`) | Odebrán přímý přístup; autorizovaný souhrnný počet pro vlastní nabídku. Zaměstnavatel v prohlížeči vidí počet 1, přímé čtení identity/času je odmítnuto; cizí uživatel nedostane ani počet. | Opraveno |
| Soukromé chaty adminů (`lov_finding_0d3d9dd62805d156_44662404`) | Čtení jen admin_id odpovídající přihlášenému administrátorovi. Dva administrátoři přečetli jen vlastní označený záznam, přímý dotaz na cizí záznam vrátil prázdno. Klientský zápis do serverové historie je blokován. | Opraveno |
| Historie nastavení (`lov_finding_0d3d9dd62805d156_94dc694c`) | Zrušen ruční INSERT a odebrána oprávnění INSERT/UPDATE/DELETE; původní serverový trigger zachován. Všechny tři pokusy odmítnuty i adminovi, čtyři existující řádky historie zachovány. | Opraveno |
| HTML sběr (`lov_finding_1eeaaeaed16d8239`) | Konfigurovaná adresa i následné HTML stránky přes safeFetch; skutečný adaptér odmítl privátní, číselně zakódované, lokální a DNS-private cíle. Veřejná stránka načtena. | Opraveno |
| RSS sběr (`lov_finding_26f9c20b661c26b6`) | fetchText přes safeFetch; osm zakázaných adres odmítnuto přímo nasazenou funkcí, veřejné XML úspěšně načteno bez fake nabídek. | Opraveno |
| Hlášení nabídek (`lov_finding_6789c9fd44129c01`) | Trigger pouze navyšuje počet pro stávající frontu administrátora. Dvě hlášení neskrývají nabídku, katalog zůstává aktivní a přijímá přihlášku; duplicita odmítnuta. Ruční skrytí a obnovení adminem ověřeno. | Opraveno |
| Statistiky chatu (`lov_finding_bbb66235d0d581b3`) | Zápis pouze serverem; přímé vložení odmítnuto běžným uživatelům i adminovi. Čtení admin statistik a otevření chatu zachováno. | Opraveno |
| Rezervace AI (`lov_finding_df62370fced7ddd3`) | Jednoznačný UUID požadavku, uživatel, druh a den; idempotentní vrácení, stará rezervace nevymaže novou. Skutečné Cloud testy souběhu, expirace a minulého dne; přímé volání aplikačním účtem odmítnuto. | Opraveno |

Všech osm nálezů označeno nástrojem správy bezpečnosti jako opravené. Nová **základní** kontrola nenašla problém; nejde o novou hloubkovou kontrolu celého kódu a neznamená to schválení veřejného spuštění.

## Skutečně provedené testy

- 105/105 běžných automatických testů v 17 souborech.
- 9/9 Deno testů: skutečné rezervace Cloud, 16 souběžných začátků (jen jeden povolen), 16 vrácení (jen jedno), špatný uživatel/den, dvojí vrácení, expirace a nová rezervace, refund minulého dne, denní strop; skutečné RSS/HTML adaptéry, veřejné adresy a DNS-private blokace, řízená nebezpečná přesměrování.
- 6/6 opakovatelných skupin přístupových testů v src/test/phase1f_live.py. Další cílené HTTP testy ověřily druhého administrátora, dvě nezávislá hlášení, ruční moderaci, skutečnou přihlášku a její stav, souhrnné počty, zakázané adresy v nasazeném RSS sběrači.
- 8 kontrol prohlížeče na 1280×1800: statistiky admina; jen vlastní chat; nastavení a existující historie (bez uložení); hlášená nabídka ve frontě; počet kontaktů a celý text přihlášky pro zaměstnavatele; otevření chatu běžného uživatele; hlavní stránka pro návštěvníka; přesměrování návštěvníka z firemního přehledu na přihlášení.
- Zaměstnavatel přečetl celý uložený text znak po znaku, změnil stav přihlášky, ale přepsání zprávy bylo odmítnuto. Standardizované e-mailové upozornění nebylo změněno.
- Nasazený chat vrátil 403 credit_limit_reached; počet AI volání zůstal 261 246. Žádné AI kredity nebyly čerpány.
- Sestavení OK a git diff --check bez chyb. Vzhledové soubory, logo, fotografie, avatary, tarify a platby nemají změny.

## Neprovedené testy a omezení

- Nový hloubkový audit celého aktuálního kódu nebyl spuštěn. Povinný komplexní audit před veřejným spuštěním zůstává v plánu.
- Automatické vytvoření nového auditního záznamu po uložení jiné reálné hodnoty Archilese nebylo vyvoláno: tabulka je singleton id=1 a nastavení majitele nesmí být měněno jen kvůli testu. Původní trigger a oprávnění byly ověřeny, klientské blokace prakticky testovány.
- Živé externí přesměrování na interní cíl nebylo možné ověřit přes veřejné testovací služby (nevrátily použitelný redirect). Ochrana této větve byla ověřena řízeným spojením; skutečný veřejný redirect Ischglu, privátní DNS odpověď i pinning byly ověřeny odděleně.
- Nebyl spuštěn hromadný sběr všech zdrojů; cílený RSS sběr a skutečné HTML/RSS adaptéry ověřeny, ne úplná produkční ingest pipeline všech ATS.
- AI generování, platební proces, nové doručení e-mailu, přihláška s CV, Premium interaktivně a mobilní podstránky nebyly v této fázi znovu testovány.
- Návrat bezpečnostních oprav nebyl proveden ani prakticky testován, protože by znovu otevřel opravené zranitelnosti.

## Zbývající rizika a informativní zjištění

Nenalezen nový potvrzený bezpečnostní problém v cílených testech a základní kontrole; bez nové komplexní hloubkové kontroly nelze tvrdit celkovou bezpečnost aplikace. Konečné obchodní limity přihlášek a AI zůstávají ke schválení v plánu, jejich hodnoty nebyly změněny. AI zůstává pozastavena.

Prohlížeč na hlavní stránce hlásí vývojové upozornění React na fetchPriority. Jde o informativní, nesouvisející upozornění (nikoli nový bezpečnostní nález); hlavní stránka ani její vzhled nebyly měněny.

## Zachování dat a úklid

Po úklidu: 1 admin, 1 předplatné, 0 firem, 0 přihlášek, 4 původní záznamy historie nastavení, AI paused=true, 261 246 AI záznamů. Dočasné role, firma, nabídka, přihláška, hlášení, zdroj a označené chatové záznamy odstraněny pouze podle známých testovacích UUID. Sandbox odstraní dočasné účty po ukončení turnu. Testovací katalogová kopie zůstává neaktivní (historie se nemaže), provozní logy testovacího RSS sběru zůstávají označené. Skutečná uživatelská data nebyla měněna.

## Kontrolní bod a návrat

Kontrolní bod 32e3de3, výchozí aplikace e32f80d. Postup v docs/rollback/2026-12-25_phase1f_rollback.md, kompenzační SQL v docs/rollback/2026-12-25_phase1f_reverse.sql. Návrat vyžaduje schválení, novou migraci a selektivní obnovu pouze bezpečnostních souborů; žádná obnova celého projektu či stavu před V1. Historie rezervací a uživatelská data se zachovají.

Aplikace nebyla publikována. Fáze 1F je uzavřena v schváleném rozsahu; další práce čeká na pokyn majitele.
