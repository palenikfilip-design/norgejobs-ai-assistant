# Kontrolní bod před Fází 1H-C (Zod ve třech serverových funkcích)

- Datum: 26. 12. 2026
- Výchozí commit: `4416bd9` (Zaznamenat výsledky aktualizace knihoven, Fáze 1H-B)
- Výchozí stav: 105/105 testů, sestavení OK, kontrola závislostí webu bez nálezu.
- Výchozí import ve funkcích `public-company-logo`, `notify-new-application`,
  `notify-employer-review`: `npm:zod@3` (řada 3, zasažená GHSA-mrhx-c7xc-m3w5, `<4.6.6`).
- Cíl: přesně připnutý `npm:zod@4.6.6` (ověřeno v registru npm; advisories API pro 4.6.6 nevrací žádné oznámení).

## Ověřená kompatibilita před změnou
Stejná schémata v Zod 3.25.76 a 4.6.6 porovnána na 141 vstupech (adresa firmy,
ID přihlášky, tělo upozornění administrátora, e-mail příjemce):
- `z.string().uuid()` je v řadě 4 přísnější (9 vstupů, které řada 3 přijímala, by odmítla),
- `z.guid()` v řadě 4 přijímá a odmítá přesně totéž co `z.string().uuid()` v řadě 3 (0 rozdílů),
  proto se použije `z.guid()`; ostatní pravidla (délky, regex, enum, e-mail) 0 rozdílů.
- Mění se pouze anglické texty chybových hlášek uvnitř odpovědi 400; aplikace je nikde nečte.

## Výchozí chování nasazených funkcí
`docs/security/phase1h-c/live-before.txt` — 53 požadavků (návštěvník, běžný účet, administrátor),
jen takové, které nemohou odeslat e-mail. Skript: `src/test/phase1hc_live.py`.

## Postup a návrat
Každá funkce je samostatný krok a samostatný commit (import, `schema.ts`, `schema_test.ts`).
Návrat jednoho kroku:

    git restore --source=<commit před krokem> -- supabase/functions/<funkce>
    # a funkci znovu nasadit

Databáze, web, vzhled, ceny, limity, platby ani AI se nemění; návrat dat není potřeba.
Návrat nikdy neobnovuje `src/pages/Index.tsx`, `src/index.css`, assety ani překlady.
