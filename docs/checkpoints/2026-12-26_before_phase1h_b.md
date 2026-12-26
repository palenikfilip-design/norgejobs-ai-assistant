# Kontrolní bod před Fází 1H-B (aktualizace knihoven)

- Datum: 26. 12. 2026
- Výchozí commit: `ea14419` (Zaznamenat výsledky kontrolního bezpečnostního auditu)
- Výchozí stav: 105/105 testů, sestavení OK, 15 položek kontroly závislostí (6 balíčků).
- Výchozí verze: i18next 26.0.6, ws 8.20.0, lodash 4.17.21, zod 3.25.76 (web),
  react-router-dom 6.30.1 (react-router 6.30.1, @remix-run/router 1.23.0).

## Schválený rozsah
1. i18next → 26.3.4
2. ws → 8.23.0 (nepřímá, jen lockfile)
3. lodash → 4.18.0 (nepřímá, jen lockfile; recharts zůstává)
4. odstranění nepoužívaného webového `zod`
5. react-router-dom → 7.18.5 (BrowserRouter, adresy a ochrana přístupu beze změny)

Mimo rozsah: Zod v serverových funkcích, databáze, vzhled, ceny, limity, platby, AI, publikace.

## Návrat
Každý krok je samostatný commit, který mění jen `package.json`, `bun.lock`
(a u kroku 5 případně importy navigace). Návrat jednoho kroku:

    git restore --source=<commit před krokem> -- package.json bun.lock
    bun install

Databáze se v této fázi nemění, žádný návrat dat není potřeba. Návrat nikdy
neobnovuje `src/pages/Index.tsx`, `src/index.css`, assety ani překlady.
