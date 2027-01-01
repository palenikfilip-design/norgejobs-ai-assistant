# Job Quality Gate — metodika 2C.1-v1.2.0 a Gold Standard v1.0

## Co je hotové a co není

Samostatné čisté hodnocení a agregace: `supabase/functions/_shared/job-quality/`. Ruční lokální nástroje: `scripts/job-quality-shadow.ts` a `scripts/job-quality-probe.ts`. Modul nemá server, databázového klienta ani AI. Není zapojen do žádného produkčního čtení, sběru nebo filtrace. Výsledek nijak nemění `is_active`, starší skóre ani viditelnost.

## Rozhodování

Precedence: **EXPIRED → REJECTED → NEEDS_REVIEW → UNVERIFIED → NEEDS_ENRICHMENT → APPROVED**. Vrací se všechny důvody, ne pouze důvod výsledného stavu.

- EXPIRED: detailní 404/410, čerstvě potvrzené ukončení odpovídající nabídky nebo doložená expirační lhůta. Datum bez času platí do konce UTC dne.
- REJECTED: odkaz nesplňuje bezpečnou webovou politiku nebo průkazný důkaz nepracovní nabídky s odpovídající identitou. Není důsledkem chybějící mzdy nebo popisu.
- NEEDS_REVIEW: doložený rozpor titul/firmy/geografie, vadná částka nebo rozpětí, nedoložená měna při číselné částce, podezření na zástupný agregátor, duplicity, vadné datum či stáří nad 90 dní.
- UNVERIFIED: nemáme čerstvé potvrzení konkrétního detailu a obsahu. 429, 403, 5xx, timeout i samotné 200 zůstávají neprůkazné. 404 seznamového API neexpiruje jednotlivou nabídku.
- NEEDS_ENRICHMENT: platná nabídka bez zásadního rozporu má prázdný/zástupný titul, chybějící firmu, krátký popis, chybějící lokalitu nebo nekonkrétní zemi.
- APPROVED: vyhovující základní údaje a obsahové potvrzení konkrétního detailu nejvýše sedm dní staré. Neznamená garantovanou pravdivost všech tvrzení, právní audit ani splnění osobních preferencí uchazeče.

Čas musí být explicitní, nevzniká skrytým čtením hodin v evaluátoru. Každý důvod má kód, pole, závažnost, původ a druh: `documented`, `missing_catalog`, `unavailable_original`, `invalid`, `unverified`.

Absenci v originálu lze vyhodnotit jen z výslovného aktuálního offer-bound důkazu. Automatický adaptér nikdy nevyvozuje absenci v celém originálu jen z chybějícího JSON-LD pole. `last_liveness_check` ani `enriched_at` nejsou potvrzením obsahové platnosti.

## Mzda a pracovní podmínky

Částky jsou kladné a konečné, min nesmí převyšovat max. Žádný odhad jednotky, čisté/hrubé mzdy, částek nebo právní jurisdikce. Měna pouze ve strukturovaném formátu; úplná právní/ISO měnová validace není součástí Foundation. Chybějící mzda, text bez strukturované částky, odhad a chybějící jednotka zůstávají odlišnými důvody. Nepovinná absence benefitů není důvod odmítnutí. Neznámá podmínka není označena jako splněná.

Právní mzdové povinnosti se automaticky nevyhodnocují: není zaveden ověřený právní registr s účinností a rozsahem. Proto se chybějící mzda sama nikdy nezamítá. Převod měn nebo jednotek se v tomto modulu neprovádí; stávající mzdová logika je nedotčená.

## Geografie, stáří a duplicity

Geografický slovník v1 je omezený a výslovný. Porovnává celé názvy zemí nebo ISO kódy v poli country a celá jména zemí v čárkami oddělené lokalitě. Neodhaduje země podle města, jazyka ani sídla firmy. Nejednoznačné/multinárodní lokality nejsou automaticky chybné. Neznámá země je zaznamenaná, ne právně posouzená.

Stáří vychází pouze z posted_at. Čas importu nenahrazuje datum zveřejnění. Stáří >90 dní není expirace. Chybějící datum zůstává neznámé.

Přesné duplicity: shodná URL (bez fragmentu a známých tracking parametrů, s ponecháním ostatních parametrů), nebo stejný zdroj a externí ID. Pravděpodobné: neprázdný normalizovaný titul–firma–lokalita–země. Bez slučování, mazání, volby vítěze či změny viditelnosti. Podobnost názvu není plný fuzzy/semantický dedup.

## Originály a bezpečnost

`content.ts` rozpoznává konzervativně JobPosting JSON-LD se shodným názvem i firmou a validThrough. Bez průkazu je výsledek generic/unknown — nikoli tvrzení, že stránka určitě není nabídka. Neobsahuje kompletní parser každého portálu, anti-bot bypass ani právní odhady. Stav not_job je vstupním explicitním důkazem, ne odhadem z klíčových slov celé stránky.

Ruční probe má maximálně 12 explicitních URL a používá existující DNS/IP pinning, redirect ochranu a velikost/časové meze `safeFetch.ts`. Neposílá osobní údaje, tokeny ani klíče. Neprovádí automatické retry při 429. Je to jednorázová diagnostika, ne crawler.

## Spuštění shadow

```text
bun scripts/job-quality-shadow.ts --output /tmp/quality-shadow.json
DENO_NO_PACKAGE_JSON=1 deno run --allow-read --allow-write=/tmp --allow-net scripts/job-quality-probe.ts /tmp/sample.json /tmp/evidence.json
bun scripts/job-quality-shadow.ts --input /tmp/sample.json --evidence /tmp/evidence.json --output /tmp/sample-shadow.json
```

Cloud čtení probíhá přes read-only CLI s explicitními SELECT, žádným service-role klíčem. Celý aktivní katalog se čte po id, krátká stránka není konec. Ukončí až prázdná odpověď. Rozsah mimo aktivní katalog má samostatné souhrnné počty. Chyba nebo page budget znamená explicitně nekompletní report. Počty před/po a interval se uvádí, protože existující plánované úlohy nejsou zastavovány.

Výstup obsahuje pouze agregace, ne URL, kontakty ani kompletní popisy. Důvody jsou počty výskytů; součet důvodů může překročit počet nabídek. Skupiny countries používají původní hodnoty (ne sjednocený ISO registr). Lokální input/evidence jsou diagnostické soubory, nikoli veřejná data aplikace.

Při vstupním souboru `--input` nástroj načte z Cloud pouze kontrolní souhrnné počty; samotné nabídky pocházejí z explicitního souboru.

## Doplnění majitele: čtyři nezávislé ukazatele (v1.1)

Aktuální metodika je **2C.1-v1.2.0**; v1.0 byla průběžná verze před doplněním požadavků; v1.1 průběžná verze Gold mapování. V1.2 sjednocuje požadavek na doplnění chybějící mzdy i v primárním stavu. Parametry **100 znaků, 90 dní a 7 dní jsou pracovní** (`parametersProvisional=true`), nikoli schválený Gold Standard.

1. **Úplnost dat:** inventura 14 polí, počty PRESENT / MISSING_CATALOG / UNAVAILABLE_ORIGINAL / INVALID / UNCERTAIN. Krátký popis je nevyhovující pracovnímu minimu; pole s údaji není automaticky ověřená pravda. U každého pole se vede pokrytí originálem. Záměrně žádné souhrnné JQS procento.
2. **Správnost:** seznam skutečně provedených invariantů a kódy zjištěných rozporů; zvlášť počty porovnání s originálem (titul, firma, země), shod, rozporů a neporovnaných polí. NO_CONTRADICTIONS_IN_CHECKED_FIELDS znamená pouze žádný rozpor v kontrolovaném rozsahu, ne „100 % správné“. Žádné celkové procento správnosti; správnost skutečně ověřených polí se uvádí výhradně společně s počtem ověřených a relevantních polí.
3. **Dostupnost nabídky:** CONFIRMED_ACTIVE, CONFIRMED_EXPIRED, UNUSABLE_LINK nebo UNVERIFIED; zvlášť čerstvý offer-bound důkaz a potvrzená identita obsahu. 429 může být čerstvě naměřený důkaz blokace, ale není důkaz platné ani expirované nabídky.
4. **Informace pro práci v zahraničí:** samostatná inventura 10 polí: země, lokalita, mzda, měna, jednotka, úvazek, pracovní doba, ubytování, benefity a jazyky. Jde o dostupnost dat, ne zaručenou vhodnost uchazeče, právní povolení, čistý příjem nebo splnění všech požadavků.

Výsledný stav zůstává samostatný. Navíc `distinction` odděluje DEMONSTRATED_ISSUES / INCOMPLETE_DATA / NO_DEMONSTRATED_ISSUES od VERIFIED / NOT_SUFFICIENTLY_VERIFIED. Podezření má samostatné kódy; neověřenost nesmí být vydávána za prokázanou špatnou kvalitu.

Každý ukazatel má identifikátor metodiky, explicitní počty pokrytí a výčet nejistot. Agregace uvádí denominátory polí a počty kontrol, ne procento správnosti. Pokrytí katalogových polí není pokrytí pravdivostí originálů.

## Příprava Gold Standard porovnání

Majitel následně dodal a schválil **LESLIE GOLD STANDARD v1.0**, uložený v plném znění v této dokumentaci. Původní čekání na standard je uzavřené.

`2C.1-comparison-v1` nyní uvádí `goldStandardVersion=LESLIE-GOLD-STANDARD-v1.0` a SHADOW_REFERENCE_ONLY. `--comparison-output` exportuje NDJSON (volitelně gzip) s id nabídky, zdrojem, zemí, časem, stavem, kódy důvodů, čtyřmi ukazateli a referenčním LGS. Originální názvy, zaměstnavatelé, popisy, URL a reference se v porovnávacím exportu nepřenášejí. Kritéria LGS obsahují jen identifikátor, druh důkazu a splnění.

Foundation operationalizace má 53 explicitních kritérií v pěti oblastech: 12 identita/aktuálnost (20 bodů), 8 pravdivost/dohledatelnost (25), 13 podmínky/požadavky (20), 10 finanční transparentnost (20) a 10 praktické informace (15). Jde o verzované mapování dodaného standardu, které se bude kalibrovat; nepředstírá, že každé budoucí pole již existuje v katalogu.

Bodová oblast = váha × počet doloženě splněných / počet relevantních kritérií. Neznámé a odhadované se nepočítají jako splněné. NOT_APPLICABLE vylučuje jen aktuální offer-bound doklad se zdrojem, referencí, metodou a zdůvodněním. Pokud oblast nemá žádné vyhodnotitelné důkazy, její body jsou N/A. Pokud některá oblast je N/A, celkový score je N/A; evaluatedSubtotal není přepočtený výsledek ze 100. Neúplné důkazy označují preliminary=true. Pracovní pásma 90/80/60 se použijí jen při existujícím score. Tvrdé brány mají přednost.

Samostatná Data Accuracy je počet shod mezi skutečně porovnanými originálními poli, s relevantním denominátorem a pokrytím. Například 9/10 při 10/40 je 90 % mezi ověřenými při 25 % pokrytí, ne 90 % správnost celé nabídky. Při 0 ověřených je přesnost N/A, nikdy automaticky 100 %.

Produktová brána vyžaduje doloženou mzdu přímé firemní nabídky. U externí chybějící mzdy vyžaduje doplnění/posouzení nebo výslovně doloženou schválenou výjimku. Jde jen o shadow doporučení; produkční formulář, databázové triggery a limity se nemění. Právní porušení z toho nevyvozujeme.

Pět fiktivních vzorů obsahuje šest samostatných nabídek (pár má dvě). Všechny jsou explicitně testovací, nikdy se nevkládají do katalogu. Fiktivní doložené modely mohou mít vysoké LGS, ale testovací brána zakazuje doporučení publikace. Modelové mzdy pocházejí ze zadání, doplňující názvy a podmínky jsou vytvořené výhradně pro testování, ne tržní nebo právní tvrzení.

Budoucí porovnání musí oddělit: splnění skutečně dodaného pravidla, nesplnění a nevyhodnotitelnost pro nedostatek důkazů. Neprokázané se nesmí započíst jako chybné. Připravené záznamy dovolují porovnávat stejný výchozí vzorek s později schválenou metodikou; nezavádějí ji samy.

Pro úsporu paměti shadow SQL vrací normalizovaný začátek popisu do 500 znaků: pro pracovní práh 100 znaků dostačuje, není to kompletní srovnání obsahů. Agregátor zpracovává hodnocení proudově. Výstup v1.1 musí uvést skutečné pokrytí a neatomický interval čtení.


### Důležité ověření transportu numerických hodnot

První průběžný skalární CLI běh vracel NUMERIC mzdy jako řetězce. Strict evaluátor je správně nepřijal jako čísla, ale takový transport by falešně vytvářel katalogové rozpory. Tento průběžný výsledek není použit jako finální nález. Finální čtení přes JSONB agregované stránky zachovává číselné JSON typy. Rozdíl byl ověřen konkrétním read-only dotazem (20.8 a 29.85 v numerickém poli versus skalární textový formát). Finální v1.2 přepočet používá stejný zachovaný správně typovaný vstup, ne nový výběr nabídek.

V1.2: ověřená externí nabídka bez částky/jen s odhadem vyžaduje doplnění či posouzení. Doložená schválená výjimka může tento požadavek zmírnit jen u externí, nikdy u přímé firemní nabídky. Neověřenost platnosti stále má přednost před doplněním. Nejde o právní zamítnutí ani produkční filtr.
