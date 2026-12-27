# Filtry – ověření Premium, zaměstnavatele, chatu Leslie a upozornění na neznámé údaje (27. 12. 2026)

Výchozí commit c7bc1de. AI pozastavená (261 246 volání beze změny), nic nepublikováno. Testy na dočasném testovacím účtu; testovací firma, nabídka, předplatné a záznamy po testu smazány.

## Nalezené a opravené problémy
1. **Firemní nabídka – jazyky**: firma zapisuje jazyk názvem a úrovní („Němčina B1“); katalog to bral jako neznámý požadavek, karta jazyk neukázala a filtr jazyků nabídku nenašel. Nově se název převádí na kód (cs/sk/en/de názvy 16 jazyků); když některý jazyk nejde rozpoznat, je celý požadavek neznámý a filtr jazyků nabídku neukáže.
2. **Firemní nabídka – strava a doprava**: zaškrtnuté přepínače se ukládaly jako „food“/„transport“, které pevný seznam štítků neznal. Nově dávají štítky Stravování a Doprava.
3. **Firemní nabídka – nástup ihned**: přepínač „Ihned“ se do filtru nepromítl (četl se jen text). Nově filtr „Nástup ihned“ nabídku najde.
4. **Firemní nabídka – stačí angličtina**: platí jen když je angličtina jediný uvedený jazyk.
5. **Leslie – minimální mzda**: hledání v chatu považovalo nabídku s neznámou mzdou (i odhadem) za splněnou – podmínku „aspoň 1 600 €“ splnilo 11 042 z 11 043 nabídek. Nově ji splní jen doložená mzda (542); bez výsledku Leslie přejde na krok „bez mzdy“, který v odpovědi přiznává.
6. **Upozornění**: u rychlých filtrů (sezónní/trvalé, zima, léto, nástup ihned, ubytování, angličtina) chybělo upozornění, že neznámý údaj nevyhovuje. Doplněno v obou režimech, v cs/en/sk/de/pl.
7. **Otevřená karta** opakovala zemi („Ischgl, Austria, Austria“). Opraveno.
8. Vlastní chyba během práce: první verze převodu jazyků zpomalila filtr jazyků nad limit (časový limit serveru); přepsáno, filtr běží 1,6 s (dříve 2,5 s).

## Provedené testy
- **Premium, server** (`EXPECT_PLAN=premium src/test/offerFilters_live.py`): 21 filtrů a kombinací, profese, stránky, 23 neplatných požadavků, shoda doporučených s katalogem; denní strop 400 otevřených nabídek dodržen přesně, nad stropem jsou karty zamčené bez chráněných polí.
- **Premium, prohlížeč** (8 kontrol): otevřená karta se štítky a firmou, bez počitadla Free, zima/nástup ihned/angličtina/sezónní/trvalé, upozornění u mzdy, jazyků, benefitů a rychlých filtrů v obou režimech, žádný AI požadavek.
- **Zaměstnavatel, server** (`src/test/employerOfferFilters_live.py`): 13 filtrů podle doložených údajů nabídku najde, 13 podle neznámých či odporujících ne; zamčená karta bez firmy, odkazu, popisu a původního textu benefitu („Skipas“); nerozpoznaný jazyk = neznámý; jen angličtina = „Stačí angličtina“; filtrování nic neodemkne. Ověřeno pro roli uchazeče i zaměstnavatele.
- **Zaměstnavatel, prohlížeč**: /dashboard, /dashboard?mode=catalog a /chat vedou na firemní přehled s nabídkou.
- **Free, server**: celý `offerFilters_live.py` po opravách beze změny výsledků.
- **Leslie**: 4 testy pravidel hledání (`supabase/functions/chat-leslie/searchFilters_test.ts`), funkce nasazena; v prohlížeči chat při pozastavené AI vrátí 403 s důvodem, ponechá rozepsanou zprávu, neukáže nabídky ani vymyšlenou odpověď.
- Automatické testy 151/151, sestavení bez chyb.

## Neověřeno
- Skutečná odpověď Leslie a její volba filtrů z textu uživatele (vyžaduje zapnutou AI).
- Hloubkový bezpečnostní audit nových úprav (součást povinného auditu před spuštěním).

## Zbývající poznámky (neopraveno)
- Hláška chatu při pozastavené AI je anglicky („Workspace credit limit reached…“).
- Odemčená firemní nabídka ukazuje stravu a dopravu v seznamu benefitů jako „food“/„transport“.
- Jazyk mimo 16 rozpoznaných názvů zůstane neznámý, dokud se nepřidá do seznamu.

## Návrat
`docs/rollback/2026-12-27_employer_facts_reverse.sql` + `git restore --source=c7bc1de` pro `supabase/functions/chat-leslie/index.ts`.
