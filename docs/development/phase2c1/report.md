# Fáze 2C.1 — závěrečný implementační report

**Datum:** 1. ledna 2027. **Výchozí commit:** `05c15dd`. **Režim katalogu:** výhradně nezápisová analýza, bez AI, změny viditelnosti nebo produkční migrace.

## 1. Výsledek

Samostatný Job Quality Gate Foundation je implementovaný a otestovaný. Průběžný skalární CLI výsledek s řetězcovými NUMERIC mzdami byl vyřazen z finálních nálezů; finální JSONB čtení typy zachovává a v1.2 přepočet používá stejný zachovaný vstup. Obsahuje šest stavů, explicitní důvody, čtyři nezávislé ukazatele, detekci duplicit, omezené ruční ověření originálů, referenční LGS dle dodaného Leslie Gold Standardu v1.0, tvrdé shadow brány a pět fiktivních modelů (šest nabídek včetně dvou pozic pro pár).

**Finální metodika:** `2C.1-v1.2.0`, `LESLIE-GOLD-STANDARD-v1.0`. **Finální shadow běh:** 90 683 aktivních nabídek, dokončené čtení: ano. Interval 2027-01-01T22:23:54.262Z až 2027-01-01T22:27:01.380Z. Žádná nabídka nebyla tímto modulem změněna, smazána, zveřejněna nebo skryta. Finální přepočet proběhl nad tímto zachovaným vstupem, ne novým katalogovým výběrem; jeho čas je v JSON jako recalculation.

Celkový LGS je dostupný u **0** nabídek, N/A u **90 683**. Předběžné hodnocení: **90 683**. N/A není nula, důkaz podvodu ani známka expirace. Nevyhodnotitelné oblasti nedostávají automaticky maximální body.

**279/279 automatických testů**, z toho 120 nových (87 Foundation + 33 Gold Standard), 159 předchozích; 26 souborů. Deno kontroly prošly. Poslední platformní kontrola sestavení byla bez chyb.

## 2. Co se neměnilo

Design, fotografie, avatary, logo, navigace a uživatelské obrazovky; ceny, platby, předplatné, tarify, Free/Premium limity; RLS, role, stávající RPC, ledger odemčení, vyhledávání, matching, ingest a liveness. Žádné účty nebo testovací nabídky nebyly vloženy do Cloud. Žádná nová automatizace ani funkce nebyla nasazena. AI zůstala paused=true, status 403. Hodnoticí mechanismus nevolá AI a důkazy nebyly získané AI extrakcí. Aplikace nebyla publikována.

Již existující plánované úlohy nebyly spuštěny, upraveny ani zastaveny; mohou katalog měnit během našeho čtení. Proto čísla před/po nemusí souhlasit a report není atomický databázový snapshot.

## 3. Implementace a skutečná architektura

Modul `supabase/functions/_shared/job-quality/` má čisté vstupy/výstupy a není importovaný produkčními katalogovými funkcemi. Nemá server, DB klienta nebo AI. Lokální ručně spouštěné skripty čtou přes read-only CLI; nepoužívají service-role klíč. Dlouhé čtení stránkuje podle unikátního id až do prázdné odpovědi. Agregace je proudová a výsledky rozlišují úspěšné/částečné čtení.

U výstupu každé nabídky je stav, důvody, závažnost, pole, původ, verze metodiky a čas. `is_active` se nepřepisuje. Důkaz je svázán s id, URL, konkrétním detailem a časem. `last_liveness_check` ani `enriched_at` nejsou potvrzením platnosti obsahu.

Originály zpracovává konzervativní adaptér JobPosting JSON-LD. Přesměrování na jinou stránku, chybné metadata nebo nedostatek identity nezakládají schválení. Nejde o univerzální parser všech ATS ani obcházení anti-bot ochrany.

## 4. Rozhodovací pravidla

Precedence: **EXPIRED → REJECTED → NEEDS_REVIEW → UNVERIFIED → NEEDS_ENRICHMENT → APPROVED**. Všechny důvody zůstávají dostupné i při vyšší prioritě jiného stavu.

- EXPIRED: potvrzené 404/410 detailu, doložené ukončení odpovídající nabídky nebo expirační datum; ne obecné stáří či chyba seznamového API.
- REJECTED: průkazný důvod zamítnutí, například zakázaný/nepoužitelný odkaz. Interní firemní /company odkaz není automaticky zamítnut jako chybějící veřejná URL.
- NEEDS_REVIEW: doložený rozpor nebo podnět ke kontrole, včetně duplicity, zástupného agregátoru a pracovního stáří >90 dní.
- UNVERIFIED: nedostatečný důkaz konkrétní aktuální nabídky. Samotné 200, 429, 403, 5xx nebo timeout nejsou platnost ani expirace.
- NEEDS_ENRICHMENT: platná/identifikovaná nabídka s doplnitelnými základními údaji.
- APPROVED: dostatečné základní údaje, aktuální konkrétní obsah a bez zásadního rozporu; nikoli automatické zveřejnění nebo garantovaná pravdivost všech tvrzení.

**100 znaků, 90 dní a 7 dní jsou pracovní parametry pro kalibraci.** Krátký popis sám neznamená zamítnutí. Město samo neurčuje zemi; Remote/Multiple nejsou automaticky chybné. Chybějící mzda není automatický právní problém. Je odlišena od odhadované mzdy, neznámé jednotky a chybného rozpětí. Žádné odhadované jednotky, čistá mzda nebo náhrada zákonným minimem.

## 5. Stavy finálního shadow běhu

| Stav | Počet |
|---|---:|
| APPROVED | 0 |
| NEEDS_ENRICHMENT | 0 |
| NEEDS_REVIEW | 4 761 |
| REJECTED | 0 |
| EXPIRED | 0 |
| UNVERIFIED | 85 922 |

Obsahově potvrzené nabídky: **0**. Nabídky s aktuálně porovnaným originálem: **0**. Běh vyhodnocuje dostupná katalogová data; neprůkazné originály nejsou vydávány za prokazatelně chybné.

## 6. Čtyři nezávislé ukazatele

### 6.1 Data Completeness

Inventura 14 relevantních katalogových polí; přítomnost není potvrzení pravdivosti. Pole chybějící v DB není automaticky neuvedené v originálu. Počty jsou počty polí přes všechny nabídky, nikoli počet unikátních nabídek.

| Ukazatel | Počet |
|---|---:|
| totalFields | 1 269 562 |
| present | 596 369 |
| missing | 672 099 |
| unavailableOriginal | 0 |
| invalid | 32 |
| uncertain | 1 062 |
| originalFieldsCovered | 0 |

### 6.2 Data Accuracy

Správnost je vedena jako skutečně provedené invarianty a explicitní porovnání s originálem. „Žádný rozpor v kontrolovaném rozsahu“ není „vše správně“.
- checkedInvariants: **90 937**
- originalComparisons: **0**
- originalAgreements: **0**
- originalContradictions: **0**
- offersWithContradictions: **32**

Při nulovém počtu porovnaných originálních hodnot je jejich správnost **N/A**. Když důkazy existují, výstup uvádí správnost mezi ověřenými společně s ověřenými/relevantními počty a pokrytím. Test 9/10 při 10/40 vrací 90 % mezi ověřenými při 25 % pokrytí, nikdy 90 % správnost celé nabídky.

### 6.3 Job Availability

Dostupnost je samostatná od kvality/úplnosti: čerstvé HTTP měření nemusí obsahově potvrdit konkrétní nabídku. Stav NEEDS_REVIEW může mít současně dostupnost UNVERIFIED.
- UNVERIFIED: **90 683**

### 6.4 Relocation Readiness / dostupnost praktických informací

Inventura 10 polí: země, lokalita, mzda, měna, jednotka, úvazek, pracovní doba, ubytování, benefity a jazyky. Jde o dostupnost explicitních dat, nikoli pracovní oprávnění, individuální shodu nebo garantované úspory.

| Ukazatel | Počet |
|---|---:|
| totalFields | 906 830 |
| present | 263 283 |
| missing | 642 453 |
| unavailableOriginal | 0 |
| invalid | 32 |
| uncertain | 1 062 |
| originalFieldsCovered | 0 |

### 6.5 Oddělení nekvality od neověřenosti

Prokázané rozpory, chybějící podklady a neověřená platnost jsou samostatné dimenze. Absence nepovinného benefitu sama nabídku neodmítá.
- INCOMPLETE_DATA: **90 651**
- DEMONSTRATED_ISSUES: **32**

## 7. Leslie Gold Standard v1.0 a LGS

Plné původní znění standardu je zachováno v `LESLIE-GOLD-STANDARD-v1.0.md`. Foundation mapování je `2C.1-gold-mapping-v1`: 53 explicitních kritérií v pěti oblastech. Jeho výběr/kalibrace je popsaná, nejde o skrytou či univerzální právní metodiku.

| Oblast | Váha | Relevantní kritéria přes nabídky | Vyhodnotitelná kritéria | Doloženě splněná |
|---|---:|---:|---:|---:|
| identity | 20 | 1 088 196 | 272 049 | 272 049 |
| truth_traceability | 25 | 725 464 | 0 | 0 |
| conditions_requirements | 20 | 1 178 879 | 0 | 0 |
| pay | 20 | 906 830 | 0 | 0 |
| abroad_practical | 15 | 906 830 | 0 | 0 |

Celkový LGS: 0 vyhodnotitelných, 90 683 N/A. N/A oblasti se nenahrazují 0 nebo maximem; součet dostupných částí není přepočítán na 100. Neznámé/odhadované hodnoty nejsou splněné. Nepoužitelnost se uzná jen s důvodem a aktuálním doloženým zdrojem. Chybějící informace se takto nevylučuje kvůli zvýšení skóre.

Tvrdé brány mají přednost: aktuální platnost, aplikační postup, identita, popis, geografie, mzda, podvod/test/užití zdroje. U přímé firemní nabídky musí být doložená mzda; externí chybějící mzda vyžaduje doplnění/individuální posouzení nebo explicitní schválenou výjimku. Jde výhradně o shadow doporučení. Neprovádí se právní závěr, změna produktových formulářů ani filtrování katalogu.

Shadow doporučení:
- NOT_RECOMMENDED: **90 683**

Hlavní brány (důvody se mohou překrývat):

| Brána a druh důkazu | Počet |
|---|---:|
| current_specific_offer_not_confirmed:UNVERIFIED | 90 683 |
| application_method_not_confirmed:UNVERIFIED | 90 683 |
| source_use_permission_not_confirmed:UNVERIFIED | 90 683 |
| no_unresolved_fraud_not_confirmed:UNVERIFIED | 90 683 |
| not_test_offer_not_confirmed:UNVERIFIED | 90 683 |
| external_salary_requires_enrichment_or_review:REVIEW_REQUIRED | 90 683 |
| empty_description:REVIEW_REQUIRED | 5 511 |
| probable_duplicate:REVIEW_REQUIRED | 3 964 |
| location_country_conflict:REVIEW_REQUIRED | 32 |

Tato data neznamenají, že všechny nepřipravené nabídky jsou podvodné či neplatné. U řady z nich především chybí aktuální obsahové potvrzení a ověření dalších kritérií. Pracovní LGS se nesrovnává se starším JQS z auditu bez přepočítání stejných nabídek.

## 8. Agregace podle zdrojů

| Zdroj | Nabídek | Review | Unverified | Expired | Rejected | Potvrzená dostupnost |
|---|---:|---:|---:|---:|---:|---:|
| portal:Arbeitsagentur DE | 46 170 | 2 278 | 43 892 | 0 | 0 | 0 |
| arbeitnow | 23 848 | 1 308 | 22 540 | 0 | 0 | 0 |
| portal:Arbetsförmedlingen SE | 18 651 | 569 | 18 082 | 0 | 0 | 0 |
| greenhouse:stripe | 654 | 238 | 416 | 0 | 0 | 0 |
| rss:WeWorkRemotely - Customer Support | 563 | 203 | 360 | 0 | 0 | 0 |
| greenhouse:gitlab | 228 | 47 | 181 | 0 | 0 | 0 |
| greenhouse:airbnb | 179 | 6 | 173 | 0 | 0 | 0 |
| greenhouse:figma | 144 | 56 | 88 | 0 | 0 | 0 |
| workday:equinor | 123 | 9 | 114 | 0 | 0 | 0 |
| greenhouse:hellofresh | 93 | 25 | 68 | 0 | 0 | 0 |
| portal:Remotive | 9 | 9 | 0 | 0 | 0 | 0 |
| portal:The Muse | 8 | 8 | 0 | 0 | 0 | 0 |
| greenhouse:n26 | 6 | 2 | 4 | 0 | 0 | 0 |
| html:ischgl | 4 | 0 | 4 | 0 | 0 | 0 |
| wp:santaclausreindeer | 3 | 3 | 0 | 0 | 0 | 0 |

## 9. Agregace podle původní země v katalogu

Země jsou původní hodnoty, nikoli tvrzení o ověřené geografii. UNKNOWN, Remote, Multiple a Global zůstávají odlišné; součástí této fáze není přepis zemí.

| Země / rozsah | Nabídek | Review | Unverified |
|---|---:|---:|---:|
| Germany | 48 540 | 2 497 | 46 043 |
| Sweden | 18 647 | 569 | 18 078 |
| Multiple | 10 014 | 584 | 9 430 |
| United Kingdom | 5 115 | 494 | 4 621 |
| UNKNOWN | 2 968 | 6 | 2 962 |
| France | 1 675 | 36 | 1 639 |
| Remote | 1 388 | 267 | 1 121 |
| Netherlands | 919 | 25 | 894 |
| Switzerland | 825 | 10 | 815 |
| United States | 331 | 184 | 147 |
| Norway | 57 | 5 | 52 |
| Canada | 35 | 8 | 27 |
| Singapore | 29 | 15 | 14 |
| Ireland | 19 | 7 | 12 |
| India | 18 | 10 | 8 |
| Brazil | 15 | 5 | 10 |
| Mexico | 15 | 10 | 5 |
| Poland | 10 | 3 | 7 |
| Japan | 9 | 6 | 3 |
| Global | 8 | 8 | 0 |
| Australia | 6 | 3 | 3 |
| Spain | 5 | 0 | 5 |
| Taiwan | 4 | 2 | 2 |
| Austria | 4 | 0 | 4 |
| South Korea | 4 | 1 | 3 |
| Finland | 3 | 3 | 0 |
| Egypt | 2 | 0 | 2 |
| New Zealand | 2 | 1 | 1 |
| Romania | 2 | 0 | 2 |
| Luxembourg | 2 | 0 | 2 |
| Philippines | 2 | 0 | 2 |
| Lebanon | 1 | 0 | 1 |
| Denmark | 1 | 0 | 1 |
| Colombia | 1 | 0 | 1 |
| Kazakhstan | 1 | 0 | 1 |
| South Africa | 1 | 1 | 0 |
| China | 1 | 1 | 0 |
| Bulgaria | 1 | 0 | 1 |
| Belgium | 1 | 0 | 1 |
| Argentina | 1 | 0 | 1 |
| Armenia | 1 | 0 | 1 |

## 10. Důvody hodnocení

| Důvod | Výskyty |
|---|---:|
| link_unverified | 90 683 |
| working_hours_unknown | 90 683 |
| accommodation_unknown | 90 583 |
| benefits_unknown | 86 091 |
| salary_needs_enrichment_or_review | 82 977 |
| salary_missing | 81 882 |
| language_requirements_unknown | 79 829 |
| work_type_unknown | 34 338 |
| posted_date_unknown | 24 090 |
| country_missing | 14 378 |
| description_missing | 5 556 |
| salary_period_without_amount | 4 962 |
| probable_duplicate | 3 964 |
| location_missing | 2 582 |
| salary_text_not_structured | 1 095 |
| country_not_in_methodology | 1 062 |
| offer_old_review | 638 |
| employer_may_be_aggregator | 138 |
| location_country_conflict | 32 |

Duplicitní kandidáti nejsou automaticky slučovaní ani mazaní. Chybějící pole může dát více podnětů; součet důvodů není počet nabídek. Absence v originálu je doložená jen explicitním důkazem, ne odhadem z prázdné DB nebo JSON-LD.

## 11. Ruční vzorek deseti originálů

Dvě nabídky z HelloFresh, N26, Remotive, The Muse a Equinor; NAV nemá vhodnou katalogovou nabídku pro tento vzorek. Jde o diagnostický vzorek, ne reprezentativní úspěšnost celého katalogu.

- HelloFresh: 500 a 500.
- N26: 403 a 403.
- Remotive: 200 a 200, bez dostatečné potvrzené identity.
- The Muse: 403 a 403.
- Equinor: 200 a 200, bez dostatečné potvrzené identity.

Žádný průkazný aktuální obsah; 5 NEEDS_REVIEW a 5 UNVERIFIED. U review jsou zároveň všechny důvody neověřenosti. Toto neprokazuje, že 200/generic je určitě nepracovní stránka nebo že 403/500 znamená expiraci.

## 12. Potvrzené problémy šesti zdrojů

**Equinor:** 123/123 aktivních řádků mělo prázdný popis. Kód má omezený Workday seznam; dvě aktuální 200 neopravňují potvrdit detail. Historické 404 z auditu nejsou prezentované jako nová měření.

**The Muse:** osm aktivních nabídek, všechny prázdný popis; seznamové API v posledních logách 404, ale to není expirace jednotlivých nabídek. Vzorek detailů 403.

**Remotive:** devět aktivních nabídek bez popisu; poslední success se 0 added a 9 skipped. Dva detaily 200 bez potvrzené identity; zástupná firma je podnět, nikoli důkaz podvodu.

**N26:** šest aktivních, tři prázdný popis; detailní Greenhouse fetch existuje, ale vzorek 403 neumožňuje určit současnou příčinu absence.

**HelloFresh:** 93 aktivních, 46 prázdný popis; aktuální SELECT potvrdil deset příkladů Germany s výslovnou lokací United States. To je interní rozpor; úplná pravdivost originálů nebyla nově ověřena. Vzorek 500.

**NAV Norway:** status success, ale 2 120 běhů nav_no_feed s nulovým přísunem. Kontrakt items/_feed_entry/next_url a zachycení chyby stránky bez propagace umožňují prázdný „úspěšný“ výsledek; není prokázáno, že to vysvětluje všechny běhy. Nezískával se nový token ani se nespouštěl feed.

Všechna čísla této diagnostiky jsou časově označená počátkem fáze; mohou se lišit od finálního neatomického čtení. Žádné hromadné opravy nebo vypnutí zdrojů.

## 13. Fiktivní referenční modely a testy

A hotel NO: 210–230 NOK/h hrubého a 40 hodin; B sklad DE: 16–18 EUR/h hrubého a 40 hodin; C software CH: 110 000–125 000 CHF/rok hrubého při plném úvazku, model 80–100 %; D offshore NO: 600 000–760 000 NOK/rok hrubého; E dvě samostatné hotelové nabídky CH: 4 200 a 4 400 CHF/měsíc hrubého se společným ubytováním.

Částky jsou fiktivní zadání, nikoli tržní mzdy. Další názvy, firmy, termíny, rotace a podmínky jsou výslovně vytvořené pro testování. Všechny modely jsou is_test=true a nebyly do Cloud vloženy.

Doložené syntetické modely mají LGS 96,88: testovací nabídka nesplní not_test_offer, proto nejsou ke zveřejnění doporučené navzdory vysokému skóre. Pro každou nabídku jsou missing, conflicting a unverified varianty. Model páru zachovává dvě identity a dvě individuální mzdy. Týdenní jednotka je otestovaná v referenčním skórování; existující UI jednotky a filtry se nemění.

## 14. Souborové změny

### Nový modul

`types.ts`, `methodology.ts`, `evaluate.ts`, `duplicates.ts`, `indicators.ts`, `content.ts`, `shadow.ts`, `goldStandard.ts`, `referenceFixtures.ts` pod `supabase/functions/_shared/job-quality/`.

### Lokální nástroje a testy

`scripts/job-quality-shadow.ts`, `scripts/job-quality-probe.ts`, `src/test/jobQuality.test.ts`, `src/test/jobQualityGold.test.ts`.

### Dokumentace a pravidla

`docs/development/phase2c1/`: kontrolní bod, plný standard, metodika, mapování polí, diagnostika zdrojů, testy, finální/samplový shadow JSON, výsledky syntetických modelů, návrh uložení a tento report. `AGENTS.md` obsahuje pouze nové pravidlo izolace modulu; `roadmap.md` průběžný rozsah; schválený plán archivovaný v `.lovable/plan/`. Projektová paměť ukládá pravidla kvality a plný standard, ne uživatelská data.

Nebyl změněn produkční aplikační soubor, migrace v journalu, typy databáze, konfigurace, závislosti, UI nebo ceny.

## 15. Návrh uložení — pouze návrh

Foundation žádnou aplikovanou migraci nepotřebuje. `storage-proposal.md` obsahuje pouze nullable návrh quality_status/reasons/methodology_version/checked_at na public_jobs, bez backfillu, triggerů a změny visibility. Před aplikací vyžaduje samostatné schválení a kontrolu column grants/RLS. Hodnocení nesmí být automaticky vystavené na uzamčených kartách.

GoldFact má kompatibilní strukturu pro budoucí důkazy: stav, zdroj, reference, datum, metoda a odůvodněná nepoužitelnost. Není to nová tabulka ani právní/finanční agent. Detailní kontext destinace se odděluje od tvrzení firmy a nemění kvalitu originálu.

## 16. Omezení a zbývající rizika

1. **Vysoký obchodní dopad:** slabé podklady klíčových zdrojů, nekonzistence geografie a nulový přísun NAV. Žádná oprava ještě nebyla schválena touto fází.
2. **Vysoká nejistota pravdivosti:** plný katalog nebyl obsahově ověřen na originálech. Metadata, existence pole nebo HTTP 200 nejsou pravda. Vysoké UNVERIFIED a N/A jsou transparentní pokrytí, ne umělé zhoršování skóre.
3. **Střední riziko kalibrace:** 100/90/7 a operationalizace kritérií jsou pracovní. Budoucí hodnocení musí kontrolovat falešné pozitivní/negativní výsledky; aktuální skóre nezapíná zveřejnění.
4. **Střední omezení parserů:** JSON-LD adaptér je konzervativní, ne kompletní ATS parser. Interní firemní odkaz se neprobeuje jako externí URL. Neobchází 403/429.
5. **Střední omezení geografie a dedup:** omezený explicitní slovník, žádné hádání měst; normalizovaná shoda titul–firma–lokalita–země není sémantická deduplikace.
6. **Časová konzistence:** katalog čten neatomicky při běžících existujících úlohách; snapshot nezaručuje jednu transakční chvíli.
7. **Budoucí funkce:** právní registr, Justitia, Marco, podrobný destinační kontext, Salary Reality, úspory a Career Passport nejsou tímto dokončené ani zapnuté. Standard tarif nebyl vytvořen.

## 17. Provedené a neprovedené kontroly

Provedeno: 279 testů, Deno typové kontroly, platformní build kontrola, celý read-only shadow, deset HTTP originálů, mapování aktuálního schématu, read-only potvrzení RLS, opakované potvrzení pauzy AI a diff izolace od produkčních toků. Komprimovaný porovnávací export byl ověřen rozbalením a kontrolou záznamů.

Neprovedeno: produkční zápisové/odemknutí/platební testy; nové účty nebo produkční fixtures; živé AI hledání/obohacení; kompletní obsahové/legislativní ověření každé nabídky; nový hloubkový bezpečnostní sken; nové vizuální testy (UI se neměnilo). Povinný komplexní audit před spuštěním zůstává povinný a toto jej nenahrazuje.

## 18. Prioritizovaný návrh další fáze — neprovedeno

1. Vyhodnotit tento shadow a zkalibrovat metodu na fiktivních modelech i malém ručně ověřeném reálném vzorku; oddělit chybějící důkazy od skutečných chyb.
2. Schválit cílenou diagnostiku/opravné kroky pro Equinor, HelloFresh a NAV; potom The Muse, N26 a Remotive. Každý krok zvlášť, bez předčasného hromadného filtrování.
3. Doplnit získávání doložených originálních hodnot a field-level provenance bez AI tam, kde je dostupné; vyhodnotit praktickou funkčnost aplikačních postupů bez odeslání přihlášek.
4. Teprve po samostatném schválení řešit uložení hodnocení, admin workflow a případné změny viditelnosti. Nezapínat je na základě předběžného LGS.
5. Budoucí agenty a finance řešit odděleně; před veřejným spuštěním celý finální bezpečnostní a funkční audit a výslovné schválení publikace.

## 19. Reprodukovatelnost a výstupy

Finální agregovaný JSON obsahuje metodiku, původní počty před/po, úplnost čtení, všechny zdroje/země, důvody, čtyři ukazatele, LGS a tvrdé brány. Samplový JSON používá stejné finální moduly a dodaný standard. NDJSON gzip obsahuje jednotlivé analytické záznamy bez názvů, zaměstnavatelů, originálních popisů, URL, referencí nebo osobních údajů; slouží pro další kalibraci standardu, ne veřejný katalog.

Návrat nevyžaduje DB rollback: odstranit pouze nově přidané moduly/nástroje a pravidlo v AGENTS.md; vzhled a existující zdrojové funkce neobnovovat do starší verze. Schéma nebylo změněno.

**Po tomto reportu se práce zastavuje. Žádné další opravy, aktivace nebo publikace nebyly zahájené.**
