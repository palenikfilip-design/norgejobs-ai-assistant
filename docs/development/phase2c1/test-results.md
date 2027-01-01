# Testy Fáze 2C.1

## Provedeno

- První čisté hodnocení: 66/66 cílených testů.
- Po doplnění přesměrování a pracovních hranic: 76/76.
- Po požadavku na čtyři ukazatele: první běh 85/86. Selhal chybný test, který hledal slovo percent i ve vysvětlení „No percentage of correctness is calculated“. Opraven na kontrolu absence percentage/score polí a přítomnosti vysvětlení; následný běh 86/86.
- Porovnávací export: cílená sada 87/87.
- Kompletní regrese po ukazatelích a komprimovaném exportu: **246/246**, 25 testovacích souborů, 1. 1. 2027 22:18:51 UTC. Z toho 87 nových testů Foundation, 159 předchozích testů.
- `DENO_NO_PACKAGE_JSON=1 deno check` pro evaluate a ruční probe: prošlo; importuje také typy, metodiku, ukazatele, duplicity a adaptér obsahu.
- Deset ručních bezpečných HTTP kontrol originálů; detaily v source-diagnostics.md.
- Skutečný lokální export deseti komprimovaných porovnávacích záznamů: rozbaleno a načteno 10 JSON záznamů; všechny mají goldStandardVersion=null. Agregovaný vzorek se čtyřmi ukazateli je v samostatném JSON výsledku.
- Live read-only SELECT potvrdil zapnuté RLS public_jobs. Produkční RLS, role, RPC a limity se v diffu nemění.

## Oblasti nových 87 testů

Šest kvalitativních stavů a precedence; 404/410 detail versus seznam; 200 versus identita obsahu; 429/403/5xx/timeout; stáří/future důkazů a vazba na id/URL; neměnnost is_active a vstupů; chybějící versus nedostupné/chybné údaje; výslovné geografické rozpory, remote a více zemí; vadné/odhadované/chybějící mzdy, jednotky a měna; datum zveřejnění versus importu; přesné/pravděpodobné duplicity a rozdílné lokality; krátké stránky až do skutečně prázdné odpovědi a částečné selhání; obsahový adaptér, metadata URL a redirect; hranice 99/100 znaků, 90/91 dní a přesně 7 dní; nezávislé ukazatele a jejich originální pokrytí; absence zavádějící správnosti; Gold Standard export bez vymyšlených pravidel a bez chráněného obsahu.

## Neprovedeno

Žádné produkční zápisové testy, tvorba účtů, předplatného nebo testovacích nabídek. Žádné nové AI volání, ingest, cron, matching nebo aktivace AI. Žádný živý Free/Premium průchod, který by zapisoval do evidence odemčení; ochrana pokrytá stávajícími automatickými testy a nezměněným produkčním kódem. Žádná nová vizuální kontrola v prohlížeči — nebyl změněn vzhled ani UI. Žádný hloubkový bezpečnostní sken; povinný finální audit zůstává před spuštěním. Žádné úplné porovnání pravdivosti všech originálů; Gold Standard je následně dodán a referenčně vyhodnocován. Žádná plná obsahová kontrola všech originálů.


## Doplnění po dodání Gold Standardu

Kompletní regrese: **278/278 testů**, 26 souborů, 1. 1. 2027 22:24:19 UTC. Z toho 87 Foundation + 32 Gold Standard = 119 nových testů, 159 předchozích. Všech pět fiktivních modelů, šest samostatných nabídek, varianty chybějících/konfliktních/neověřených údajů, přesné váhy 20/25/20/20/15, nulové důkazy N/A, odůvodnění výjimek, mzdové brány, stejné hodnocení všech tarifů, scoped Data Accuracy 9/10 při 10/40 a bezpečný export bez originálních URL/popisu/firmy. Deno check všech modulů včetně referenceFixtures a Gold Standardu prošel.

Po doplnění standardu je původní null verze standardu jen historický průběžný stav. Finální export a report používají LESLIE-GOLD-STANDARD-v1.0.


## Finální sjednocení v1.2

Při doplnění mzdové podmínky do primárního stavu tři starší testy nevymazaly novou výchozí vzorovou měnu/částku/jednotku. Běh 276/279 proto selhal na jejich vstupu. Vstupy byly explicitně nastavené na chybějící měnu, chybějící jednotku a sirotčí jednotku; očekávání zůstala stejná. Následná kompletní regrese **279/279** prošla, 26 souborů, 1. 1. 2027 22:30:51 UTC. 87 Foundation + 33 Gold = 120 nových, 159 předchozích. Přidán test explicitně schválené mzdové výjimky: povolená jen externí, ne přímá nabídka.

První skalární transport CLI vracel NUMERIC jako string; průběžné falešné salary_amount_invalid nejsou finálním katalogovým nálezem. Finální JSONB stránkování zachovává skutečná čísla a přepočet stejného vstupu nevytváří tyto falešné rozpory.
