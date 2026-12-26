# Kontrolní bod před Fází 2B.2

Výchozí commit: 1607240 (schválený návrh `.lovable/reviews/phase2b2-architecture.md`).

Rozsah: textový dotaz ve stávajícím hledání „Všechny nabídky“, společný osmijazyčný slovník zemí, profesí a pomocných slov, normalizace diakritiky a index názvů. Doporučení, předvolby, odemykání, limity, vzhled, platby a pauza AI zůstávají beze změny.

Návrat: obnovit `src/components/CatalogSearch.tsx`, `src/lib/catalogSearch.ts` a překlady z tohoto commitu; na serveru vrátit funkci hledání do podoby z `drizzle/migrations/0030_manual_catalog_country_search.sql`. Slovník a index lze ponechat – bez nové funkce se nepoužívají.
