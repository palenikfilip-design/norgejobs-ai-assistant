# Fáze 1F – postup praktického ověření

## Bezpečné testovací prostředí

Před testováním vytvořit kontrolní bod. Pomocí sandboxové testovací relace vytvořit dva dočasné uživatele a získat relaci majitele-administrátora. Relace zůstávají mimo projekt; nikdy je nezapisovat do reportu. Soubory `phase1f-admin.json`, `phase1f-test.json`, `phase1f-applicant.json` obsahují pouze dočasné relace pro tento běh v soukromém adresáři nástroje.

Vytvořit pouze izolované testovací řádky: druhému uživateli dočasně přidělit admina, vytvořit dva označené chatové záznamy, ověřit vzájemnou izolaci; poté testovacímu uživateli odebrat admina a přidělit zaměstnavatele. Založit testovací firmu a nabídku s povinným nástupem, schválit je majitelem. Použít druhý účet pro přihlášku a odemčení. Testovací UUID a celý text uložit do `state.json` mimo projekt. Nepoužívat existující skutečné firmy či uchazeče.

## Testy a jejich očekávání

- `src/test/phase1f_live.py`: přímé čtení jednotlivých zobrazení je zakázáno, vlastník dostane jen skalární počet; falešné statistiky jsou odmítnuty; dvě hlášení nezmění viditelnost, duplicita vrátí konflikt; zaměstnavatel čte kompletní zprávu; rezervace a vrácení nejsou dostupné aplikačním účtům; admin čte jen vlastní chat; historie nastavení nedovoluje ruční zápis, změnu ani mazání.
- Testovací proměnné `PHASE1F_SESSION_DIR` a `PHASE1F_FIXTURE` umožňují pojmenovat bezpečné relace a izolované údaje. Skript je úmyslně oddělen od běžných testů: vyžaduje vytvořené živé fixtures.
- `supabase/functions/ingest-jobs/phase1f_test.ts`: skutečné Cloud rezervace, expirace, zpožděné vrácení, opakování, správný den a vlastník, 16 souběžných rezervací i vrácení; skutečné veřejné načítání a ochrana DNS; skutečný RSS adaptér.
- `supabase/functions/ingest-direct-employers/phase1f_test.ts`: skutečný HTML adaptér, odmítnutí zakázaných zdrojů; řízené přesměrování nepovolí druhé spojení dovnitř sítě; veřejná stránka je načtena.
- Běžné testy: `bun run test -- --maxWorkers=2`.

## Provedený běh 25. 12. 2026

Všech šest skupin živých přístupových testů prošlo, devět Deno testů prošlo a 105 běžných testů prošlo. Další přímé HTTP testy ověřily druhého administrátora, změnu stavu přihlášky, ruční skrytí a obnovení nabídky, osm zakázaných RSS adres přímo v nasazené funkci a úspěšné načtení veřejného XML bez vložení falešných nabídek. Prohlížeč ověřil administrátorské statistiky, vlastní chat, historii nastavení, nabídku ve schvalovací frontě, souhrnný počet i celý text přihlášky pro zaměstnavatele, uživatelský chat bez odesílání AI zprávy a návštěvnický přístup.

Externí servery určené k testům přesměrování neposkytly použitelné přesměrování na privátní cíl. Tento případ byl proto ověřen řízeným spojením; není vydáván za praktický test externího přesměrování. Skutečný veřejný redirect Ischglu a skutečné DNS překládající veřejné jméno na privátní adresu ověřeny byly.

Neprovádět změnu jediného skutečného řádku nastavení Archilese pouze kvůli testu automatického logu: id=1 je vynuceno databází. Zápisové blokace byly testovány; původní trigger a jeho bezpečná oprávnění byly přečteny, existující čtyři řádky historie zůstaly zachovány. Uložení nové reálné hodnoty a následný nový log nebyly provedeny.

## Úklid

Odstranit jen řádky podle UUID získaných při jejich vytvoření: přihlášku, reporty, zobrazení kontaktu, testovací nabídku/firmu a jejich testovací katalogovou kopii, testovací RSS zdroj (jeho provozní logy ponechat jako označenou diagnostickou historii), dva označené chaty, případnou testovací konverzaci, odemčení a AI usage/reservace testovacích uživatelů. Odebrat dočasné role. Testovací katalogovou kopii pouze deaktivovat, nikdy hard-delete. Nikdy neodstranit skutečná data podle názvu, pořadí nebo času. Automatické odstranění dočasných účtů zajistí sandbox.
