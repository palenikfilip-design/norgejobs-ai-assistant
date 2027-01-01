# Roadmap

- [x] Daily highlights: stable muted category colours, top seven plus Ostatní, count/percentage legend; 3 tests pass, signed-in desktop and 320/390/727px verified

- [x] Preserve chat AI error status/reason, display actionable failure and stop loading — authenticated UI verified with 403 and restored draft
- [x] Persist workspace AI pause and gate all AI entrypoints; blocked path verified after deployment, 25 tests passed
- [ ] Restore AI access — blocked by workspace monthly AI cap (120 credits); owner must choose a higher cap

- [x] Apply Norgejobs theme across app, replace black styling, verify AA on vineyard/forest desktop and mobile
- [x] Extend employer headlines to Czechia, Slovakia and other countries

- [x] Six-scene landing background: licensed self-hosted clips, still-photo fallback, contrast and desktop/mobile performance verification

- [x] Newest-jobs landing counter: refresh-time active/24-hour count, durable snapshot, mobile layout and count verification

- [x] Fáze 2: firemní nabídky (tabulka, pravidla stavů, synchronizace do katalogu, formulář, přehled, karty, admin tlačítko Zveřejnit)
- [x] Pravidlo: nezměněný stav povolen; uzavření/koncept zveřejněné nabídky ji skryje z katalogu
- [x] Fáze 3: schvalovací fronta, trust levely, hlášení, pozastavení firmy
- [x] Pravidlo: nabídku lze zveřejnit jen u schválené firmy; majitel vidí náhled své firmy
- [x] E-maily zaměstnavatelům (Resend) – napojeno na uložený klíč; odesílatel onboarding@resend.dev doručí jen vlastníkovi účtu, dokud nebude ověřená doména

- [x] Verify employer logo ownership, route separation, email confirmation settings and auth triggers; server-side anonymous logos implemented. Full employer/email/logo flow awaits a confirmed employer and company logo.

- [x] Zmapovat Archiles a všechny aktuální zdroje pracovních nabídek
- [x] Shrnout způsob načítání a stav zdrojů pro uživatele
- [ ] Opravit přihlášení (tlačítko Povolit) – server teď běží; zvětšení čeká na potvrzení po diagnostice
- [x] Diagnostika po 3 měsících (jen čtení, žádné změny)
- [ ] Nahradit neplatný model motivačních dopisů – plán schválen; blokuje chybějící dokumentace Gateway Messages pro tento projekt a neověřené obnovení AI přístupu; kód nezměněn
- [x] Krok 4: kontaktní možnosti u firemních nabídek (CV / zpráva / e-mail), přihlášky, Moje přihlášky se stažením, přehled pro firmu, upozornění e-mailem, mazání 6 měsíců po uzavření
- [x] Zobrazení e-mailu se jen počítá zvlášť (bez upozornění, bez limitu), není to přihláška
- [x] Job cards: Kč/hour pay (ČNB + verified minimums), data-backed tags, 5 quick filters (dashboard + Leslie)
- [ ] Fill missing minimum wages (SE, CH, AT, DK, FI, IT, ES, US, CA, other NO sectors) — waiting on owner
- [x] Probe SkiJobs.com as a source (report only)
- [x] Fáze 1B: dokončené testy (Free, zaměstnavatel, admin stránky, zrušené předplatné, plánované úlohy), nová bezpečnostní kontrola, drobné opravy, oprava smyčky požadavků na přehledu
- [x] Fáze 1C: katalog jen přes server, 4 odemčení denně pro Free (souběh, opakování, nový den ověřeny), strop Premium, limity AI na uživatele (simulováno bez kreditů); 79 testů
- [ ] Schválit konečné limity AI (návrh v app_limits) — čeká na majitele, Fáze 2
- [x] Fáze 1D: všech 12 nálezů prověřeno jednotlivě; limity a jeden e-mail na přihlášku, e-mail firmy jen po odemčení, historie asistentů ze serveru, záznam změn rozpočtu, opravené Moje přihlášky a přehled přihlášek pro firmu; ověřeno přes server i v prohlížeči (Free, Premium, zaměstnavatel, admin)
- [x] Závěrečná hloubková kontrola nad kódem po Fázi 1D: 1 kritický (opraven: e-mail jen jako pevné upozornění, text zůstává v aplikaci) + 8 varování; 4 související opraveny a ověřeny
- [x] Čtyři varování mimo zadání 1D (datum registrace, počitadlo zobrazení 2×, filtr zemí) — opravena ve Fázi 1E a prakticky ověřena přes server
- [ ] Schválit limity přihlášek (návrh v app_limits: 15/den, 5/firma/den, 2 pokusy/nabídka, 200 e-mailů/den) — čeká na majitele
- [ ] Fáze 2 (se zapnutou AI): Leslie hledání a ukládání shod, Archiles dotazy do katalogu, doručení e-mailu firmě na skutečnou adresu, přihláška z neověřeného e-mailu

- [x] Kritický nález e-mailů: pouze pevné upozornění bez textu uchazeče, jména a názvu nabídky; vlastní zpráva zachována uvnitř aplikace.
- [x] Fáze 1E dokončena 25. 12. 2026: čtyři opravy ověřeny přes nasazený server; regrese pro návštěvníka, Free, Premium, zaměstnavatele a admina (přes server 165 kontrol, v prohlížeči 45); přihlášky (délka textu, příjemce, duplicity, souběh) ověřeny; e-mail firmě zůstává pevné upozornění a celý text uchazeče čte firma v aplikaci; nová hloubková kontrola: 0 kritických, 8 varování; postup návratu v docs/rollback/2026-12-25_phase1e_security_rollback.sql
- [x] Osm varování z hloubkové kontroly 25. 12. 2026 (firma vidí, kdo a kdy zobrazil e-mail; admin čte chaty jiných adminů; admin může dopsat záznam do historie nastavení Archilese; admin může zadat libovolnou adresu zdroje 2×; dvě hlášení skryjí nabídku nové firmy; uživatel může zapsat vlastní záznam o chatu do admin statistik; vrácení AI pokusu po vypršení rezervace) — opraveno a cíleně ověřeno ve Fázi 1F; všech osm označeno jako opravené, ne ignorované
- [ ] Vlastní text uchazeče: majitel podmíněně schválil zachování (max. 2 000 znaků, jeden e-mail na uchazeče a nabídku, ověření příjemce, ochrana proti spamu a souběhu) — evidovat jako vědomě akceptovanou funkci s ochranou; text zůstává v přihlášce v aplikaci, e-mail firmě je pevné upozornění
- [ ] POVINNÉ před veřejným spuštěním Leslie: komplexní bezpečnostní kontrola po dokončení celého webu — databáze, uživatelské účty, oprávnění, katalog, AI agenti, automatizace, externí služby, platby, předplatné, ochrana osobních údajů, provozní náklady. Současná bezpečnostní fáze je jen předběžně uzavřená.
- [x] Fáze V1: hlavní stránka upravena podle schválené předlohy (lišta se schváleným logem, úvod s vyhledáváním → registrace, pruh statistik ze skutečných dat, bílé zaoblené karty, ukázkové karty „Tvoje šance“, plán a průvodci bez čísel); ověřeno v prohlížeči na počítači, tabletu a mobilu. Kontrolní bod: docs/checkpoints/2026-12-23_before_V1_homepage.md
- [ ] V1 čeká na podklady: samostatné fotografie ve vyšším rozlišení (nyní použity výřezy z dodané předlohy); hledaný text z úvodu se po registraci zatím nikde nepoužije; úvodní video „Jak Leslie funguje“ (videa zakázána)

- [x] Oprava V1 podle druhého dodaného návrhu: kompaktní úvod s dodanou Leslie, fotografie všech průvodců, propojené karty a nové rozložení; ověřeno na 1280/390/320 px. Majitel potvrdil pouze úvodní stránku, podstránky beze změny.

- [x] Fáze 1F: kontrolní bod 32e3de3 (výchozí e32f80d), osm cílených oprav, 6 skupin živých přístupových testů + 9 Deno + 105 běžných testů, 8 kontrol v prohlížeči, čistá základní bezpečnostní kontrola; report a selektivní návrat v docs/security a docs/rollback. Vzhled, platby, limity i pauza AI zachovány. Neopakované testy jsou výslovně uvedeny v reportu; povinný komplexní audit před spuštěním zůstává otevřený.

- [x] Čtyři nová varování z auditu: datum firmy chráněné při založení i úpravě; neaktivní nabídky vyloučené z karet, odemčení i uložených výsledků včetně počtů a stránkování. Čtyři uložené živé regresní testy prošly pro Free/Premium před i po deaktivaci (16 běhů), stávající testy 105/105; bez změn vzhledu, AI, plateb a skutečných uživatelských dat.

- [ ] Spuštění: pořadí kroků v docs/launch/2026-12-25_next-steps-to-launch.md (A dokončit web → B povinný audit → C publikace po schválení). Čeká na majitele: limit AI kreditů, limity, právní texty, odesílací doména, ceny Premium, doména.
- [x] Fáze 1H-B (26. 12. 2026): i18next 26.3.4, ws 8.23.4, lodash 4.18.1, webový zod odebrán, react-router-dom 7.18.5 – pět samostatných commitů, po každém 105 testů, sestavení a kontrola v prohlížeči; kontrola závislostí bez nálezu. Serverový Zod beze změny. Report: docs/security/2026-12-26_phase1h-b-report.md
- [x] Fáze 1H-C (26. 12. 2026): Zod ve třech serverových funkcích připnut na 4.6.6 (tři samostatné kroky s kontrolním bodem); 11 Deno testů, 53 živých odpovědí beze změny, 105 běžných testů; report v docs/security/2026-12-26_phase1h-c-report.md. Zaznamenáno, neopraveno: 21 funkcí načítá starší knihovnu pro přístup k databázi (nízká závažnost). Povinný komplexní audit před spuštěním zůstává otevřený.
- [x] V1.1: kontrolní bod e51216b, skutečné statistiky bez výchozí cache, čas computed_at, zelený přírůstek s AA kontrastem; označené grafické ukázky a sjednocené karty průvodců. 109 testů, živá čísla a simulace výpadku/obnovy, CS/EN a 1280/820/390/320 px ověřeny. Report: docs/visual/2026-12-26_v1-1.md; podstránky a AI beze změny.

- [x] Fáze 2B krok 1: samostatný aktivní katalog podle země, stránkování, přesné počty, bezpečné karty bez AI skóre; regrese Free/Premium a doporučení.

- [ ] Fáze 2B.2: vícejazyčné textové hledání cs/en/sk/de/hu/uk/ro/pl — větší rozšíření vyhodnocování, společný slovník a indexování čekají na schválení návrhu; bez AI a bez zpřístupnění nedokončených jazykových verzí.
- [ ] Budoucí samostatná funkce Work Eligibility: občanství, země pobytu, pracovní oprávnění a jeho územní platnost, cílová země zaměstnání a podpora zaměstnavatele. Jazyk není občanství ani oprávnění; nyní bez nových profilových polí, právních pravidel zemí a automatického vylučování.

- [x] Fáze 2B.2: textové hledání v katalogu s osmijazyčným slovníkem zemí (30) a profesí (27), bez AI; 88 živých dotazů, 7 kontrol v prohlížeči, 127 testů. Omezení a připravené části v docs/development/2026-12-26_phase2b2-report.md. Maďarské, ukrajinské a rumunské rozhraní zůstává vypnuté.
- [ ] Po Fázi 2B.2 zbývá: jazyková kontrola slovníku rodilými mluvčími, rozšíření slovníku profesí, hloubkový bezpečnostní audit nové tabulky a hledání (součást povinného auditu před spuštěním).

- [x] Fáze 2B.3A dostupné výsledky: Premium osmijazyčné hledání, všechny aktivní předvolby včetně stránkování, bezpečné přepínání, Free/Premium prohlížeč a server, 138 testů; report docs/development/2026-12-27_phase2b3a-report.md.
- [x] Fáze 2B.3A překrývající se uložené výsledky: jedinečnost uživatel/předvolba/nabídka, ukládání podle předvolby, živý test rozdílných skóre a deduplikace (src/test/presetOverlap_live.py) a prohlížeč; AI nespuštěna.
- [ ] Po obnovení AI (čeká na limit kreditů): prakticky ověřit, že nové párování ukládá výsledky zvlášť pro každou aktivní předvolbu; noční párování dnes zpracovává jen první aktivní předvolbu uživatele.

- [x] Filtry v obou režimech (27. 12. 2026): kategorie, sezónní/trvalé, sezóna, nástup, ubytování, angličtina, úvazek, místo, mzda, profese, jazyky a benefity přes společná serverová pravidla v doporučených i katalogových nabídkách; zamčená karta ukazuje jazykové požadavky a obecné štítky benefitů. Free ověřeno na serveru (src/test/offerFilters_live.py) i v prohlížeči (13 kontrol); report docs/development/2026-12-27_offer-filters-report.md.
- [ ] Po filtrech zbývá: průchod Premium a zaměstnavatele, filtr portálu ve Všech nabídkách (vědomě vypnutý), mzda známá jen u ~540 nabídek a sezónnost u ~9 600 (doplní až obohacení po obnovení AI), texty rozšířených filtrů jsou zčásti jen anglicky.

- [x] Filtry ověřeny pro Premium, zaměstnavatele a Leslie (27. 12. 2026): opraveny firemní nabídky ve filtrech (jazyky názvem, strava/doprava, nástup ihned), mzda v hledání Leslie (jen doložená), doplněno upozornění u rychlých filtrů, zdvojená země na kartě; 151 testů + 4 testy Leslie + živé testy Free/Premium/zaměstnavatel. Report: docs/development/2026-12-27_filters-premium-employer-leslie-report.md
- [ ] Po obnovení AI: ověřit skutečnou odpověď Leslie s filtry; přeložit hlášku chatu při pozastavené AI; zobrazit „food/transport“ u odemčené firemní nabídky česky

- [ ] Fáze 2B.3B.2: Premium regrese, audit mzdových dat, měnové přepočty a společné finanční filtry; AI zachovat pozastavenou.
- [ ] Budoucí samostatné funkce (nyní neimplementovat): dostupnost mezd při sběru/obohacení, životní náklady, ověřená čistá mzda, kupní síla, jazykové úrovně a rozšíření profesí po získání dat.

- [x] Fáze 2C.1: izolovaný Job Quality Gate v1.2, Gold Standard v1.0, 279/279 testů, 90 683 nabídek v nezápisovém shadow, 10 HTTP kontrol; report docs/development/phase2c1/report.md. Žádné produkční migrace ani změny viditelnosti.
- [ ] Po Fázi 2C.1 pouze po samostatném schválení: vyhodnotit shadow výsledky, návrh uložení kvality a případné opravy zdrojů; automatické filtrování katalogu nyní nezapínat.
- [x] Doplnění 2C.1: oddělit úplnost, správnost, dostupnost nabídky a informace pro práci v zahraničí; u všech uvést metodiku, pokrytí a nejistotu, parametry označit pracovní a připravit Gold Standard porovnání bez smyšleného standardu.
- [x] Gold Standard v1.0: uložit dodaný referenční standard, zmapovat existující/chybějící pole, implementovat shadow LGS a tvrdé brány, připravit pět syntetických vzorů a varianty; budoucí agenty ani databázovou architekturu nezavádět.
