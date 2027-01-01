# Diagnostika zdrojů — 1. 1. 2027

Výhradně čtení. Nevypnut žádný zdroj, neproveden ingest, oprava ani hromadná změna. Audit JOB QUALITY AUDIT 001 je historický podklad; čísla níže jsou nová měření, ne přepis jeho výsledků.

## Aktuální stav v databázi

| Zdroj | Aktivní nabídky | Prázdný popis |
|---|---:|---:|
| workday:equinor | 123 | 123 |
| portal:The Muse | 8 | 8 |
| portal:Remotive | 9 | 9 |
| greenhouse:n26 | 6 | 3 |
| greenhouse:hellofresh | 93 | 46 |

Měřeno na začátku této fáze. Již běžící úlohy mohou počty měnit. NAV není řádek nabídky s jiným stavem kvality: bez nabídky se nevytváří umělý kvalitativní záznam.

## Skutečný ruční HTTP vzorek

Dvě nabídky z každého z pěti dostupných zdrojů, vybrané podle id; 10 veřejných detailů, přes existující safeFetch s DNS/IP pinning. Žádné tokeny, osobní údaje ani obcházení blokací. Tento vzorek není statisticky reprezentativní pro celý katalog.

| Zdroj | Odpovědi | Obsahově potvrzené nabídky |
|---|---|---:|
| HelloFresh | 500, 500 | 0 |
| N26 | 403, 403 | 0 |
| Remotive | 200, 200; adaptér nedoložil konkrétní identitu | 0 |
| The Muse | 403, 403 | 0 |
| Equinor | 200, 200; adaptér nedoložil konkrétní identitu | 0 |

200/generic zde znamená nedostatečný průkaz pro náš konzervativní parser; není to tvrzení, že stránka určitě není pracovní detail. 403/500 jsou neprůkazné; nevytvářejí EXPIRED. Historické 404 Equinoru z auditu nejsou vydávány za aktuálně naměřené.

Shadow vzorku: 5 NEEDS_REVIEW a 5 UNVERIFIED; 0 APPROVED, NEEDS_ENRICHMENT, REJECTED a EXPIRED. Všech 10 má navíc důvod link_unverified; stav NEEDS_REVIEW tento důvod nezamlčuje. HelloFresh: 1 rozpor lokalita/země; Remotive/The Muse: 4 podněty kvůli firmě odpovídající názvu agregátoru. Žádný ze stavů nemění katalog.

## Co je potvrzeno a co není

### Equinor

Kód Workday adaptéru v ingest-jobs používá omezený seznam, bullet_fields a workday_limited_data, nikoli plný detail. 123 aktivních řádků má prázdný popis. Živé 200 u dvou URL samo neprokazuje správný obsah. Příčina aktuálního chování Workday serveru není určena; nebyla provedena oprava adres ani opakovaný hromadný sweep.

### The Muse

Poslední ingest logy 18:31, 20:00 a 21:00 UTC uvádějí HTTP 404 seznamového API a status error. To je chyba zdroje, nikoli potvrzení expirace všech jeho nabídek. Dva konkrétní detaily byly v našem síťovém prostředí blokované 403. Všechny aktivní nabídky mají prázdný popis; firma odpovídající agregátoru je podnět ke kontrole, ne důkaz podvodu.

### Remotive

Poslední log 21:00 UTC: success, 0 added, 9 skipped. Aktivních 9 nabídek má prázdný popis. Dva detaily odpověděly 200, identita nebyla potvrzena. Neprovedeno kompletní porovnání původního API payloadu a uloženého záznamu.

### N26

Polovina šesti aktivních nabídek má prázdný popis. Kód má detailní Greenhouse fetch, ale síťový vzorek 403 neumožňuje potvrdit dostupnost originálu ani současnou příčinu absence textu. Nezaměňovat existenci detailního fetcheru s jistotou jeho úspěchu pro všechny historické řádky.

### HelloFresh

46 z 93 aktivních nabídek má prázdný popis. Samostatný aktuální SELECT potvrdil deset příkladů country=Germany a výslovné lokality v United States (Goodyear, Phoenix, Aurora, Irving, New York, Schiller Park). Jde o potvrzenou interní datovou nekonzistenci, nikoli nově porovnanou pravdu všech originálů. Ve vzorku modul zachytil jeden tento rozpor; dva originály odpověděly 500. Žádná změna country ani popisu.

### NAV Norway

job_sources: is_active=true, last_run_status=success. ingest_logs: 2 120 běhů nav_no_feed:NAV Norway, součet jobs_added=0; poslední běhy mají added=0 a skipped=0. Starší logy nav.no a portal_api:NAV Norway také mají added=0.

Kód očekává data.items, _feed_entry.status=ACTIVE a next_url; detail/popisy nenačítá. Selhání stránky zachytí a opustí smyčku, což může vést k prázdnému výsledku bez chybového statusu zdroje. Je to prokazatelná možnost kódu, ne potvrzená příčina všech nulových běhů. Žádný nový token nebyl získáván a feed nebyl spuštěn. Bez konkrétní nabídky nebylo možné zařadit NAV do HTTP vzorku.

## Rizika a pozdější návrhy

Vysoký obchodní dopad: prázdné popisy Equinoru, nekonzistence HelloFresh a nulový přísun NAV. Střední dopad: nefunkční seznam The Muse, blokované/neověřené originály a chybějící popisy N26/Remotive. Po schválení výsledků navrhnout jednotlivé opravy zvlášť. V této fázi žádné nevypínat ani neopravovat; nejde o nové bezpečnostní skenování.
