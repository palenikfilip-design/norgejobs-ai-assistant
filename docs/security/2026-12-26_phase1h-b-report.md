# Fáze 1H-B – aktualizace knihoven (26. 12. 2026)

Kontrolní bod: `d1b584e` (výchozí stav `ea14419`). Každý krok je samostatný commit.

| Krok | Změna | Commit | Testy | Sestavení | Prohlížeč |
|---|---|---|---|---|---|
| 1 | i18next 26.0.6 → 26.3.4 | `fb14b63` | 105/105 | OK | 41 kontrol OK |
| 2 | ws 8.20.0 → 8.23.4 (nepřímá) | `e649073` | 105/105 | OK | 41 kontrol OK |
| 3 | lodash 4.17.21 → 4.18.1 (nepřímá) | `9ddd87c` | 105/105 | OK | 41 kontrol OK |
| 4 | webový zod odebrán | `fff07b3` | 105/105 | OK | 41 kontrol OK |
| 5 | react-router-dom 6.30.1 → 7.18.5 | `1dd16c8` | 105/105 | OK + typy | 41 + 22 kontrol OK |

Odchylka od návrhu 1H-A: ws a lodash se nainstalovaly v nejnovější opravené verzi
svého rozsahu (8.23.4 a 4.18.1 místo 8.23.0 a 4.18.0). `@remix-run/router` z projektu zmizel.

Kontrola závislostí po kroku 5: **žádná známá zranitelnost** (54 produkčních závislostí).

## Co kontroly v prohlížeči pokrývají
- jazyky: cs, en a záložní text pro sk/de/pl, přepnutí bez načtení, nabídka jazyků na přehledu
- návštěvník: veřejné stránky, 404, přesměrování chráněných adres na přihlášení, odkaz a zpět
- podezřelé adresy (`//`, zpětné lomítko, tabulátor, 300 lomítek, `..`): zůstávají na webu a ukážou 404
- administrátor: přehled, statistiky, grafy (8 výsečí), 12 dalších stránek, živé spojení se otevře
- běžný uživatel (dočasný účet): admin a firemní adresy vedou zpět na jeho přehled
- zaměstnavatel (týž dočasný účet): uchazečské a admin adresy vedou do firemní části

Skripty: `src/test/phase1h_smoke.py`, `src/test/phase1h_roles.py`.

## Neprovedeno
- vše závislé na zapnuté AI (chat, párování, dopisy) – AI zůstává pozastavená
- Premium účet a platby v prohlížeči, mobilní šířka, publikovaný web
- doručení změny přes živé spojení (ověřeno jen navázání spojení)
- nová hloubková bezpečnostní kontrola nad tímto stavem
- Zod ve třech serverových funkcích zůstává podle pokynu na řadě 3 (mimo kontrolu závislostí webu)

## Beze změny
Databáze, serverové funkce, vzhled, překlady, ceny, limity, platby. Nic nebylo publikováno.
Návrat: viz `docs/checkpoints/2026-12-26_before_phase1h_b.md`.
