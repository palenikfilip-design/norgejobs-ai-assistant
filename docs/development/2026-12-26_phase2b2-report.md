# Fáze 2B.2 – Mezinárodní vícejazyčné vyhledávání (report)

Výchozí stav: commit 1607240, kontrolní bod `docs/checkpoints/2026-12-26_before_phase2b2.md`. AI zůstala pozastavená (počet AI volání beze změny: 261 246). Nic nebylo publikováno.

## Co se změnilo
- Režim **Všechny nabídky** má textové pole. Text se posílá na server spolu se zemí a stránkou; adresa stránky si hledání pamatuje (`catalogQuery`).
- Server text sjednotí (malá písmena, bez diakritiky, cyrilice zůstává) a rozpozná v něm zemi, běžnou profesi a pomocná slova („práce v“, „jobs in“, „робота в“…). Zbylá slova hledá v názvu nabídky tak, jak jsou napsaná.
- Hledá se v původním názvu a v českém překladu názvu – tedy jen v tom, co už ukazuje zamčená karta. Zaměstnavatel, popis ani odkaz se neprohledávají, takže hledáním nejde zjistit skrytý údaj.
- Rozpoznaná země se s vybranou zemí kombinuje jako průnik; při rozporu je výsledek prázdný a stránka to vysvětlí. Dvě země v textu znamenají „kterákoli z nich“.
- Pod počtem výsledků je vidět, čemu hledání rozumělo (země, profese včetně synonym, volný text).

## Společný slovník
- Jediný ručně upravovaný zdroj: `supabase/search/dictionary.json`. Skript `scripts/build-search-dictionary.mjs` z něj vyrobí `dictionary.seed.sql`; databázová tabulka `search_terms` je odvozená kopie. Normalizovaný tvar si databáze počítá sama, takže neexistují dvě ručně udržované verze.
- Identifikátory nezávislé na jazyce: země kódem ISO (DE, NO…), profese vlastním id (`cook`, `driver`…), kategorie stávajícími id kategorií.
- Obsah verze 1: 30 zemí v osmi jazycích včetně běžných tvarů („v Německu“, „w Niemczech“, „Németországban“, „в Німеччині“), 15 dalších zemí katalogu jen anglicky, 27 běžných profesí v osmi jazycích (+ švédské a norské výrazy kvůli názvům v katalogu), 100 pomocných slov. Celkem 1 365 záznamů.
- Rozšíření: doplnit řádek do JSON, spustit skript, nahrát vygenerovaný soubor. Vyhledávací logika se nemění.

## Stav jazykových funkcí
**Hotové a prakticky ověřené (všech osm jazyků: cs, en, sk, de, hu, uk, ro, pl)**
- rozpoznání 30 zemí včetně tvarů, bez diakritiky, velkými písmeny a v cyrilici;
- 27 profesí: stejný dotaz v kterémkoli z osmi jazyků vrací stejný počet (kuchař v Německu = 381 ve všech jazycích; řidič = 2 437; zdravotní sestra = 2 427);
- jednoduché koncovky jednoslovných profesí („kuchaři“, „chefs“, „drivers“);
- volný text, kombinace textu, profese a země, stránkování a přesné počty;
- hledání funguje nezávisle na jazyce rozhraní.

**Omezené**
- Profese mimo slovník se hledají jen doslova; slovník má 27 profesí, ne celý trh práce.
- Skloňování: u zemí jen vyjmenované tvary (např. 7. pád „s Německem“ rozpoznán není); u profesí jen jednoduché koncovky.
- Přeložený název existuje jen český a jen u 12 405 z 87 649 aktivních nabídek. Ostatní nabídky se najdou díky synonymům ve slovníku, ne díky překladu.
- Ukrajinština psaná latinkou se nerozpozná. Anglicky pojmenovaných je 15 méně častých zemí.
- „Island“ se bere jako země (česky/německy), i když anglicky znamená ostrov. „Anglie“ se počítá jako Spojené království.
- Jedno- a dvoupísmenná slova se hledají pomaleji (asi 4 s místo 1–2 s).
- Texty rozhraní pro hledání jsou v pěti dostupných jazycích (cs, en, sk, de, pl).

**Pouze připravené**
- Maďarské, ukrajinské a rumunské texty nového hledání jsou v `src/i18n/prepared/` – aplikace je nenačítá, neprošly kontrolou rodilým mluvčím a v přepínači jazyků nejsou.
- Slovník umí i kategorie (`kind = category`), ale žádné nejsou naplněné a podle kategorie se nefiltruje – 85 % katalogu je v kategorii „other“.
- Work Eligibility je jen zapsaná jako samostatná budoucí funkce (roadmap); žádná pravidla, pole ani vylučování nevznikly.

## Provedené testy
- `src/test/multilingualSearch_live.py` proti skutečnému katalogu, 88 dotazů jako dočasný účet Free: země v osmi jazycích (11 variant = 46 136), 10 dalších tvarů zemí, dvě země, průnik, „německy“ není země, země bez nabídek = 0; profese ve všech jazycích; volný text; stránky bez překryvu; neznámé slovo = 0; jen pomocná slova = celý katalog (87 649); zamčené karty bez skrytých polí; nepřihlášený odmítnut; text nad 120 znaků a více než 8 slov odmítnut; škodlivé řetězce brány jako obyčejný text; hledání nic neodemkne.
- `src/test/manualCatalog_live.py` (dřívější kontrola Free): země, stránky, limit 4/den, páté odemčení odmítnuto – prošlo.
- Prohlížeč, 7 kontrol: český dotaz, ukrajinská cyrilice, rozpor zemí, vymazání textu, neznámé slovo, polský dotaz v anglickém rozhraní, mobil 390 px bez přetečení, režim doporučení beze změny, přepínač stále nabízí 5 jazyků, žádný požadavek na AI.
- Automatické testy 127/127 (18 nových: úplnost slovníku v osmi jazycích, žádný tvar s dvěma významy, zpracování dotazu, připravené jazyky mimo přepínač), sestavení bez chyb, základní bezpečnostní kontrola bez nálezu.

## Neprovedeno
- Premium průchod novým textovým hledáním (ochrana proti hromadnému stahování používá stejnou, nezměněnou cestu; ověřena ve Fázi 2B).
- Hloubkový bezpečnostní audit po této změně.
- Jazyková kontrola slovníku a připravených textů rodilými mluvčími.
- Cokoli závislé na aktivní AI.

## Návrat
Viz kontrolní bod. Slovník, index a pomocné funkce lze ponechat; stačí vrátit funkci hledání a tři soubory rozhraní.
