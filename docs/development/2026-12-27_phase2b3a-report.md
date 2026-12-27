# Fáze 2B.3A — průběžný report

## Výsledek a otevřená překážka

Dostupné uložené výsledky se načítají pro všechny aktivní předvolby, včetně dalších serverových stránek. Výběr předvoleb je součástí klíče požadavku; zrušené nebo opožděné odpovědi nepřepisují nový výběr. Žádná aktivní předvolba znamená žádná doporučení, nikoliv výsledky neaktivních předvoleb. Manuální katalogové hledání je nezávislé.

Fáze není úplně dokončena. Praktická příprava překrývajících se výsledků odhalila jedinečný index `cached_matches_user_url_uidx (user_id, job_url)`. Aktuální `match-jobs` používá stejný konflikt pro upsert. Stejná nabídka proto nemůže mít samostatný uložený záznam a rozdílné skóre ve dvou předvolbách. Zápis překrývající se testovací sady byl odmítnut a celá transakce vrácena. Ověřeno: žádné testovací předvolby ani shody z této transakce nezůstaly.

Cílené rozšíření jedinečnosti na uživatele, předvolbu a URL a navazující ukládání čeká na souhlas majitele. Bez souhlasu nebyl změněn index, schéma, serverové ukládání ani skutečné výsledky. Původní ztracené příslušnosti a skóre nelze rekonstruovat bez dostupné historie; nevymýšlet je ani nespouštět AI.

## Provedené testy

- Premium, nasazený server: osm jazyků dotazu kuchař + Německo vrací stejné ID a počet, otevřené detaily bez umělého skóre; opakování stejných karet spotřebuje jen jednu společnou evidenci. Stránky jsou disjunktní, průnik zemí funguje. Souběžné stránkování dodrží strop 400; nadlimitní karty neobsahují firmu, URL ani kontakty a explicitní odemčení je odmítnuto. Přímý katalog a anonymní hledání odmítnuty.
- Free, nasazený server: předvolba 55 výsledků vrací stránky 50 + 5. Zamčené odpovědi nemají firmu, URL ani kontakt. Čtyři odemčení projdou, páté je odmítnuto, opakování zdarma; doporučení, katalog a `get_job_cards` sdílí evidenci. Neexistující/cizí ID nepřináší cizí výsledky.
- Prohlížeč 1280×1800: Free i Premium, jedna/dvě/tři předvolby = 55/56/57 různých nabídek; žádná = žádné doporučení. Rychlé přepnutí končí pouze ve výsledcích posledního výběru. Manuální textový dotaz zůstává v URL při přepnutí režimu a předvolby se nemažou. Obnova jen čte uložené výsledky. Žádný požadavek `match-jobs` ani chyba stránky.
- Automatické testy 138/138: šest testů sjednocení a stránkování, pět testů načítání včetně opožděných odpovědí, chyby částečného sjednocení, žádného výběru a zachování původních skóre při odemčení. Existující testy platů a katalogových oprávnění prošly.
- Poslední sestavení po úpravách: build OK.
- Testovací názvy, země, learning_data a původní skóre zůstaly po přepínání stejné (ověřeno čtením).

## Skóre a omezení

Zobrazované skóre pochází z uloženého výsledku. Pro společnou kartu se vybere nejvyšší existující skóre, nikdy průměr ani nové skóre; jednotlivé skupiny drží původní hodnoty. Podmínky geografického rozsahu a metadata jednotlivé předvolby zůstávají v původní cestě vyhodnocení; soubor algoritmu Smart Match Score se nezměnil. Dodatečné Premium míchání zobrazeného skóre se nepoužije, protože zadání vyžaduje původní hodnoty.

Deduplikace stejného katalogového ID a zachování rozdílných skóre ověřeny automaticky v simulované chráněné odpovědi. Na skutečných překrývajících se záznamech je zatím nelze ověřit kvůli výše popsanému indexu. Nebyly testovány nové AI výsledky (AI zůstává pozastavená), změna ukládání čeká na souhlas. Mobilní podstránky a hloubkový bezpečnostní audit nejsou součástí tohoto průchodu.

## Zachované oblasti

Žádná změna hlavní stránky, loga, fotografií, barev, rozložení, cen, limitů, plateb, pokročilých filtrů, výpočtů mzdy ani katalogových oprávnění. Pouze izolované testovací záznamy; testovací Premium a odemčení uklizeny, zbytek testovacího účtu je uklizen při ukončení relace. Žádná publikace. Kontrolní bod: f1d3e13, výchozí bde98a4736f2ec8a8cb9d37ce1cff7207365577c.

Povinný komplexní bezpečnostní audit před veřejným spuštěním zůstává v roadmapě. Další postup pouze po rozhodnutí majitele o cílené změně ukládání.

## Doplněk 27. 12. 2026 – schválená změna ukládání

Majitel schválil cílenou změnu. Provedeno:

- Migrace `0034_cached_matches_per_preset_uniqueness`: jedinečnost uložených výsledků je nově uživatel + předvolba + nabídka (řádky bez předvolby zůstávají jednou na uživatele a nabídku). Stávajících 164 záznamů beze změny, nic nebylo smazáno. Oprávnění tabulky beze změny (uživatel čte a maže jen své, zapisuje jen server).
- `get_my_matches`: čtení jedné předvolby beze změny; čtení bez předvolby vrací každou nabídku jednou s nejvyšším existujícím skóre. Zamčené karty, skrytí neaktivních nabídek a evidence odemčení beze změny.
- `match-jobs`: ukládá a počítá nové výsledky v rámci předvolby; nasazeno bez volání AI.

Prakticky ověřeno na dočasném účtu (Free), skript `src/test/presetOverlap_live.py` a prohlížeč 1280×1800:

- stejná nabídka ve dvou aktivních předvolbách má skóre 60 a 85 a dva samostatné záznamy;
- obě předvolby zapnuté: tři nabídky, sdílená jednou se skóre 85; jen první: skóre 60; jen druhá: 85; výsledek neaktivní předvolby (99) se neprojeví;
- jedno odemčení otevře nabídku v obou předvolbách a spotřebuje jednu denní jednotku;
- zamčené karty bez firmy, URL, popisu a portálu; uživatel nemůže výsledky zapisovat;
- opakované uložení do stejné předvolby nevytvoří druhý záznam a nepřepíše jinou předvolbu;
- smazání výsledků jedné předvolby ponechá výsledky druhé;
- žádný požadavek na AI párování, žádná chyba stránky; 138/138 testů, build OK.

Neověřeno: skutečné uložení nových výsledků funkcí `match-jobs` (vyžaduje AI, která je pozastavená) – ověřen jen tvar zápisu v databázi; Premium průchod překryvem; mobil. Noční párování nadále zpracovává jen první aktivní předvolbu uživatele (nezměněno, zapsáno v roadmapě).

Návrat: `docs/rollback/2026-12-27_phase2b3a_storage_reverse.sql` a `git restore --source=f8a928a supabase/functions/match-jobs/index.ts` s novým nasazením. Testovací předvolby, výsledky a odemčení byly odstraněny.
