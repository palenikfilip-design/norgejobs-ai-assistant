# Fáze 1H-C – Zod ve třech serverových funkcích (26. 12. 2026)

Výchozí commit `4416bd9`, kontrolní bod `docs/checkpoints/2026-12-26_before_phase1h_c.md` (commit `19767f8`).

## Ověření verze 4.6.6 před změnou
- Dostupnost: `zod@4.6.6` v registru npm, není označená jako zastaralá.
- Bezpečnost: advisories API npm pro 4.6.6 nevrací žádné oznámení; dosavadní `npm:zod@3`
  (rozlišilo se na 3.25.76) je zasažené GHSA-mrhx-c7xc-m3w5 (`<4.6.6`, vysoká).
- Kompatibilita: 141 vstupů porovnáno mezi 3.25.76 a 4.6.6. `z.string().uuid()` je v řadě 4
  přísnější (9 rozdílů), `z.guid()` se chová stejně jako dřív (0 rozdílů) → použito `z.guid()`.
  Délky, regex, enum, e-mail: 0 rozdílů. Mění se jen anglické texty chyb v odpovědi 400 (aplikace je nečte).

## Kroky
| Krok | Funkce | Commit | Deno testy | Živé odpovědi před/po |
|---|---|---|---|---|
| 1 | `public-company-logo` | `d597bd9` | 3/3 | 17/17 shodných |
| 2 | `notify-new-application` | `333b720` | 5/5 | 18/18 shodných |
| 3 | `notify-employer-review` | `7bd0e45` | 3/3 | 18/18 shodných |

V každé funkci: schéma přesunuto beze změny pravidel do `schema.ts` (kvůli testovatelnosti),
import připnut přesně na `npm:zod@4.6.6`, přidán `schema_test.ts`. Po každém kroku `deno check`,
nasazení a porovnání se záznamem `docs/security/phase1h-c/live-before.txt`; celkový záznam po
změně je `live-after.txt` (53 řádků, shodný). Žádný krok neselhal.

## Co živé odpovědi pokrývají
- návštěvník: 401 u obou upozornění; logo jen podle adresy firmy, cizí pole (`path`) se ignoruje;
- běžný účet: 403 u upozornění určeného administrátorovi (i s vadným tělem), 404 u cizí/neexistující přihlášky,
  pole `to`, `subject`, `html`, `message` v požadavku nic nezmění;
- administrátor: stejná pole chyb u 10 vadných těl, 404 u neexistující firmy;
- rozbitý JSON: stejné odpovědi jako dřív.

## Závěrečné kontroly
- Kontrola závislostí webu (bun.lock): 0 zranitelností v 54 knihovnách.
- Serverové importy: `npm:zod@4.6.6`, `npm:@supabase/supabase-js@2` (dnes 2.121.0),
  `npm:@paddle/paddle-node-sdk` (dnes 3.13.0) → `npm audit` 0 nálezů.
- Základní bezpečnostní kontrola: 0 nálezů.
- 105/105 běžných testů, sestavení OK. Stav dat beze změny (1 administrátor, 0 firem,
  0 přihlášek, 261 246 AI volání, AI pozastavená).

## Nový nález (zaznamenán, neopraven)
- 21 serverových funkcí načítá `https://esm.sh/@supabase/supabase-js@2.45.0`. Tato verze závisí na
  `@supabase/auth-js <=2.69.1` → GHSA-8r88-6cj9-9fh5, **nízká závažnost** (nesprávné sestavení cesty
  při neověřeném vstupu do funkcí účtu). Zneužitelnost v Leslie neověřena. Návrh: samostatný schválený
  krok – sjednotit import na `npm:@supabase/supabase-js@2` jako ve zbylých funkcích.
- `https://deno.land/std@0.168.0` (4 funkce) a neuvedené verze u dvou `npm:` importů nejsou připnuté/
  kontrolovatelné stejným způsobem; kontrola přes npm je nepokrývá.

## Neověřeno
- skutečné odeslání e-mailu (úspěšná cesta obou upozornění) a vydání odkazu na logo schválené firmy
  (v databázi není žádná firma; testy záměrně neposílaly e-maily a nevytvářely data);
- vše závislé na AI; hloubková bezpečnostní kontrola nad tímto stavem neběžela;
- testy `schema_test.ts` nejdou spustit nástrojem platformy bez `DENO_NO_PACKAGE_JSON=1`
  (web už Zod neobsahuje); spouštěny ručně.

## Návrat
`git restore --source=<commit před krokem> -- supabase/functions/<funkce>` a znovu nasadit funkci.
Databáze se neměnila.
