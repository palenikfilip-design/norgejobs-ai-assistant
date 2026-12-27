# Filtry v doporučených i katalogových nabídkách (27. 12. 2026)

Výchozí commit 181bb33. AI pozastavená (261 246 volání beze změny), nic nepublikováno.

## Co se změnilo
- Jedna serverová sada pravidel (`catalog_candidate_ids`) rozhoduje filtry pro Všechny nabídky (počet i stránka) i pro Doporučené nabídky (`filter_job_ids` nad načtenými nabídkami). Prohlížeč tyto údaje sám nefiltruje.
- Zapojené filtry: země, kategorie, sezónní/trvalé, zimní/letní sezóna, nástup ihned, s ubytováním, stačí angličtina, typ úvazku (plný, částečný, sezónní, na dálku), místo (region z karty), mzda (EUR/měsíc; hodinová se přepočítá 173,3 h), profese (27 profesí ze slovníku, stejná synonyma jako textové hledání), jazyky, benefity.
- Rozhodnutí majitele: zamčená karta nově ukazuje jazykové požadavky (kódy jazyků) a obecné štítky benefitů z pevného seznamu; původní text benefitů se neposílá. Firma, portál, popis, kontakty a odkazy zůstávají chráněné.
- Filtr portálu: jen u otevřených nabídek v doporučených; ve Všech nabídkách není.
- Katalogové filtry jsou v adrese stránky a nezávislé na doporučeních; aktivní rozšířené filtry se po načtení rovnou rozbalí.

## Pravidla „neznámé nevyhovuje“
- Mzda: jen nabídky se známou přepočtenou měsíční mzdou (asi 540 z 87,6 tis.).
- Sezónní / trvalé: neznámá sezónnost neodpovídá ani jednomu (dříve se v doporučených brala jako trvalá).
- Jazyky: nabídka musí mít doložené požadavky a vybrané jazyky je musí celé pokrýt; úroveň katalog neuvádí, proto se nevybírá.
- Benefity: každý vybraný musí být doložený.

## Provedené testy
- Automatické: 150/150 (nově pravidla převodu filtrů, adresa stránky, štítky karet), sestavení bez chyb.
- Server, Free (`src/test/offerFilters_live.py`): 21 filtrů a kombinací – každá vrácená karta podmínku splňuje; profese = textové hledání; kombinace s textem a zemí; stabilní stránky; 23 neplatných požadavků odmítnuto; nepřihlášený odmítnut; vnitřní funkce nedostupné; `filter_job_ids` se shoduje s katalogem; zamčené karty bez chráněných polí; filtrování nic neodemkne.
- Prohlížeč, Free (13 kontrol): doporučené – sezóna, benefit, jazyk, mzda, místo bez výsledku, vymazání; štítky na zamčené kartě; katalog – filtry, kombinace, přežití obnovení stránky, prázdný výsledek, nezávislost režimů, mobil 390 px, žádné AI požadavky.
- Dřívější osmijazyčné hledání (88 dotazů) prošlo beze změny.

## Neprovedeno
- Premium a zaměstnavatel s filtry; filtry Leslie v chatu (AI pozastavená); filtr portálu a rozsahu „Around me / Abroad“ beze změny a bez nového testu; hloubkový bezpečnostní audit nových funkcí (součást povinného auditu před spuštěním).

## Návrat
`docs/rollback/2026-12-27_offer_filters_reverse.sql`.
