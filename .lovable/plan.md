# Fáze 2C.1 — Job Quality Gate Foundation

## Cíl a hranice fáze

Připravit rozšiřitelný, deterministický modul kvality pracovních nabídek a skutečný nezápisový shadow report. Kvalita, pravdivost, aktuálnost a relevance mají přednost před velikostí katalogu. Jde o základ systému, nikoli o zapnutí filtrace podle kvality.

Bez změn designu, cen, plateb, předplatného, oprávnění, limitů Free/Premium nebo viditelnosti nabídek. Bez AI, nových automatizací, mazání, produkčních zápisových testů a nasazení funkcí. Případnou migraci pouze navrhnout; její aplikace bude vyžadovat další samostatné schválení. Neprovádět úklid ani jiné nedokončené úkoly předchozích fází.

## Ověřený výchozí stav

Ověřeno čtením kódu, historie a databáze 1. 1. 2027:

- `supabase/functions/check-job-liveness/index.ts` již kontroluje dostupnost, řeší 429 pomocí backoffu, používá lease a při 404/410 mění `is_active`. Odpověď neanalyzuje obsahově. `last_liveness_check` se aktualizuje také po některých neprůkazných výsledcích; není důkazem posledního úspěšného potvrzení nabídky.
- `supabase/functions/archiles-enrich/index.ts` má skóre důvěry a úplnosti, ale obohacení je navázané na AI. Nenahrazuje požadovaných šest kvalitativních stavů.
- Schéma `public_jobs` obsahuje `needs_review`, `trust_score`, `data_completeness`, `enriched_at`, `last_liveness_check` a `is_active`. Dotaz na kvalitativní tabulky/sloupce nepotvrdil samostatný Job Quality Gate.
- `src/lib/jobPay.ts` již rozlišuje doloženou částku, měnu, jednotku a hrubou/čistou mzdu. Quality Gate nebude zavádět odlišná pravidla odhadování nebo převodu mezd.
- AI je v `ai_gateway_state` pozastavená, status 403, důvod `credit_limit_reached`.
- Aktuální aktivní nabídky / prázdné popisy: Equinor 123/123; The Muse 8/8; Remotive 9/9; N26 6/3; HelloFresh 93/46. Jde o okamžitý stav, nikoliv neměnná čísla auditu.
- The Muse má v `job_sources` poslední stav `error` s HTTP 404 seznamového API; Remotive a NAV poslední stav `success`. Záznamy `ingest_logs` pro `nav_no_feed:NAV Norway` mají 2 120 běhů a součet přidaných nabídek 0. Úspěch zdroje proto neprokazuje funkční přísun nabídek.
- Workday adaptér používá omezená data seznamu a označení `workday_limited_data`. Greenhouse má detailní načítání; NAV adaptér ponechává popis prázdný a pracuje s `_feed_entry`. Přesnou příčinu každého konkrétního selhání bude nutné odlišit od hypotéz.

## Postup realizace

### 1. Kontrolní bod a mapování vstupů

Zaznamenat výchozí commit, pracovní změny a hranice zásahu. Připravit mapu existujících polí a původu důkazů: katalog, původní data, výsledky dostupnosti a historický audit. Nezaměňovat odhad, příznak obohacení či obecný zdrojový status za potvrzenou skutečnost o nabídce.

Nezasahovat do ingestu, liveness, matching, vyhledávacích funkcí, odemykání ani statistik homepage. Modul bude samostatný a v této fázi nebude importován do produkčního čtecího nebo zapisovacího toku.

### 2. Čistý modul hodnocení

Připravit typovaný modul v `supabase/functions/_shared/job-quality/`, bez `Deno.serve`, klienta databáze, AI a vedlejších účinků. Oddělit vstupní typy, metodiku, jednotlivá pravidla, rozhodování, detekci duplicit a agregaci výsledků.

Vstup obsahuje nabídku, explicitní čas hodnocení a důkazy s původem a datem. Výstup obsahuje stav, důvody, závažnost, pole, druh důkazu, verzi metodiky a čas kontroly. Výstup nepřepisuje `is_active`, `needs_review`, obsah nabídky ani původní skóre.

Pro každé hodnocené pole rozlišit:
- doloženou hodnotu;
- chybějící hodnotu v katalogu;
- doloženou absenci v skutečně prohlédnutém originálu;
- skutečný rozpor či neplatnou hodnotu;
- neověřený původní stav.

Chybějící pole v DB samo neprokazuje absenci v originálu. Bez čerstvého obsahového důkazu nelze nabídku označit APPROVED.

### 3. Metodika v1 a precedence stavů

Stavy jsou rozhodnutím pravidel, nikoli přejmenováním stávajícího skóre. Ukládat všechny nalezené důvody, i když konečný stav určí závažnější pravidlo.

| Stav | Navržené rozhodovací pravidlo |
|---|---|
| EXPIRED | Potvrzené ukončení konkrétní nabídky, průkazné 404/410 jejího detailu nebo doložené datum expirace v minulosti. Ne 404 seznamového API ani obecné stáří. |
| REJECTED | Jednoznačně nepoužitelný nebo zakázaný odkaz či průkaz, že nejde o pracovní nabídku; pouze silný konkrétní důkaz. Ne chybějící mzda/popisek/nejistá duplicita. |
| NEEDS_REVIEW | Doložený rozpor zaměstnavatele, identity či geografie; chybné mzdové rozpětí; podezření na duplicitu nebo stáří vyžadující kontrolu. |
| UNVERIFIED | Chybí dostatečný aktuální důkaz platnosti; HTTP 429, blokace, timeout, 5xx, samotné 200 nebo nedostatečná identifikace stránky. |
| NEEDS_ENRICHMENT | Platnost a identita potvrzeny, bez zásadního rozporu, ale chybí doplnitelné základní údaje či dostatečný popis. |
| APPROVED | Potvrzená aktuální konkrétní nabídka, dostatečné základní údaje, bez blokujícího rozporu. Neznamená garantovanou pravdivost všech tvrzení zaměstnavatele. |

Precedence: průkazná expirace → průkazné zamítnutí → doložený rozpor ke kontrole → nedostatečné ověření → doplnění → schválení. Nikdy neodvozovat expiraci jen z `is_active=false`; může mít jiný důvod.

Hodnocené oblasti:
- **Odkaz:** oddělit HTTP dostupnost od identity nabídky. Rozpoznat detail, přesměrování na obecnou kariérní stránku, přihlašovací či blokovací stránku a průkazný text ukončení. Porovnat identifikátor/název/firmu tam, kde je důkaz dostupný. Zastaralé důkazy nezakládají schválení.
- **Popis a název:** normalizace HTML a prázdného obsahu; počáteční hranice krátkého popisu 100 znaků je varování k doplnění, ne automatické zamítnutí. Chybějící titul nebo obecná zástupná hodnota vyžaduje doplnění či kontrolu podle důkazu.
- **Zaměstnavatel:** odlišit doloženou firmu od názvu agregátoru. Shoda s portálem je podnět ke kontrole, ne důkaz podvodu.
- **Geografie:** jistý rozpor jen podle výslovné, nezaměnitelné země v lokalitě/originálu. Remote/Global/Multiple nebo nejednoznačné město nejsou automaticky chybné; evidovat rozsah a nejistotu. Nikdy nedosazovat sídlo zaměstnavatele jako místo výkonu práce.
- **Mzda:** kladné konečné částky, pořadí rozpětí, doložená měna/jednotka; neodhadovat jednotku z výše částky. Zachovat rozdíl mezi chybějící, odhadovanou a chybnou mzdou. Neznámá jurisdikce není právní závěr; chybějící mzda sama nevede k REJECTED. Právní porušení lze hodnotit jen s výslovně doloženým pravidlem, jeho účinností a použitelnou jurisdikcí; tato fáze nezavádí odhadované právní předpisy.
- **Pracovní podmínky:** doložený úvazek, pracovní doba, ubytování, jazyky a benefity; neznámý údaj není splněný požadavek. Absence nepovinného benefitu není vada.
- **Stáří:** používat doložené datum zveřejnění; `created_at`/`fetched_at` označit pouze jako jiný typ časového údaje. Počáteční hranice >90 dní dává podnět ke kontrole, nikoli expiraci. Navržená platnost obsahového ověření pro APPROVED je nejvýše 7 dní; vše verzované a testovatelné.
- **Duplicity:** oddělit přesnou shodu URL/zdrojového ID od podezřelé shody titul–firma–lokalita. Zachovat relevantní parametry a rozdílné země/obočky; bez automatického výběru vítěze, slučování a mazání.

### 4. Nezápisový shadow režim

Připravit ručně spouštěný lokální nástroj, ne novou veřejnou funkci nebo cron. Spuštění nikdy nebude zapisovat do Lovable Cloud, spouštět existující ingest/liveness funkce ani dělat skryté AI požadavky. Žádný service-role klíč nebude vyžadován ani zveřejněn.

Čtení přes povolenou analytickou cestu Lovable Cloud. Explicitní výběr potřebných katalogových polí, stabilní stránkování podle unikátního klíče a pokračování až do skutečného konce, nikoliv předpoklad 1 000 řádků. Do reportu uvést časový interval čtení a rozdíly způsobené tím, že již existující úlohy mohou katalog během čtení měnit.

Výchozí skutečný běh: aktivní katalog; neaktivní záznamy samostatně jako souhrn a případně označený diagnostický vzorek. Přesné/pravděpodobné duplicity vyhodnotit nad celým načteným rozsahem, nikoli izolovaně po stránkách. Pokud čtení selže či je omezené, označit report jako částečný a uvést skutečné pokrytí.

Report podle zdroje a země: počty stavů, hlavní důvody, chybějící/chybné/neověřené údaje, stáří, duplicity a pokrytí důkazů. Výsledky deterministického hodnocení DB nejsou totéž jako živé obsahové ověření originálů. Bez obsahových důkazů je UNVERIFIED očekávaný výsledek, nikoli selhání modulu.

Případné ruční HTTP ověření omezit na malý diagnostický vzorek šesti zdrojů; pouze veřejné adresy, bez zasílání uživatelských dat. Využít stávající `safeFetch.ts`, omezení velikosti, timeout a ochranu přesměrování. Neobcházet blokace/429; pokud původní obsah nelze průkazně vyhodnotit, zůstává neověřený. Nespouštět rozsáhlý crawler.

### 5. Cílená diagnostika šesti zdrojů

Equinor: omezený Workday seznam, detailní URL, chybějící popisy, rozdíl mezi 200/429 a konkrétní 404. The Muse/Remotive: seznam versus skutečný detail, prázdné popisy a zástupná firma. N26: dostupnost detailu a původ popisu. HelloFresh: chybějící popis a auditní podezření na nesoulad lokality a země. NAV: nulový přísun, dostupné logy a kontrakt feedu/paginace.

Každý závěr označit jako potvrzený kódem/databází, ověřený originálem, historický nález nebo dosud nepotvrzenou hypotézu. Žádné hromadné opravy, přepínání zdrojů nebo nový ingest.

### 6. Automatické testy a bezpečnostní regrese

Syntetické nabídky bez produkčních zápisů; testy čistého modulu vedle existujících Vitest testů. Samostatný test pro každé pravidlo a hraniční případ:
- všech šest stavů a jejich precedence;
- 200 se skutečnou identitou proti obecné/ukončené stránce; 429, 403, timeout, 5xx a 404 seznamu proti detailu;
- chybějící versus nedostupný versus chybný údaj;
- chybějící mzda, neznámá jurisdikce, odhad, chybějící jednotka, vadné rozpětí;
- geografická nejednoznačnost a doložený rozpor;
- datum zveřejnění versus importu, stáří a expirační datum;
- přesné a podezřelé duplicity včetně přechodu mezi stránkami;
- reprodukovatelnost času/metodiky a neměnnost vstupů;
- žádné síťové/AI/DB vedlejší účinky evaluátoru; shadow čtení bez zapisovacích operací;
- správná agregace a přiznání částečného čtení.

Spustit cílené a stávající automatické testy s omezenými pracovníky; kontrola sestavení. Zápisové živé testy předchozích fází nespouštět. Zachování oprávnění a katalogových toků potvrdit také diffem: žádná změna RLS, čtecích RPC, ledgeru ani produkčních importů modulu. Neprohlašovat praktický Free/Premium zápisový průchod za provedený.

### 7. Návrh uložení, dokumentace a zastavení

Foundation nevyžaduje žádnou aplikovanou migraci. Případný návrh uložit pouze do dokumentace mimo migrační journal: nullable `quality_status`, `quality_reasons`, `quality_methodology_version`, `quality_checked_at` na `public_jobs`, se stejnou serverovou ochranou a bez vystavení v uzamčených kartách. Žádný backfill, triggery či změna visibility v této fázi. Historii všech hodnocení případně navrhnout až jako samostatné rozšíření.

Závěrečný český report: seznam skutečně změněných souborů a commitů, metodika, skutečné výsledky testů, shadow výsledky a jejich pokrytí, diagnostika šesti zdrojů, neprovedené kontroly a rizika. Jasně oddělit hotový modul od budoucího zapojení do ingestu, ukládání a viditelnosti. Další fáze a finální komplexní audit před spuštěním zůstávají podmíněné novým schválením. Po reportu se zastavit; nepublikovat.
