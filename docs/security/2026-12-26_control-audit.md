# Kontrolní bezpečnostní audit – 26. 12. 2026

Kontrolní audit nad aktuálním kódem po Fázi 1F a po opravě čtyř následných varování.
Nenahrazuje povinný finální audit před veřejným spuštěním.
Nic nebylo opraveno, ignorováno, změněno ani publikováno. AI zůstala pozastavená.

## Provedené kontroly a výsledky

| Kontrola | Čas (UTC) | Výsledek |
|---|---|---|
| Základní kontrola databáze a přístupových pravidel | 09:19 | 0 nálezů |
| Hloubková kontrola kódu (přihlášení, oprávnění, únik dat, tajné klíče) | 09:24 | 0 nálezů (0 kritických, 0 varování) |
| Kontrola použitých knihoven proti databázi zranitelností (55 knihoven) | 09:19 | 15 zranitelností v 6 knihovnách: 6 vysokých, 9 středních |

## Nové nálezy – použité knihovny (pouze zaznamenáno)

| Knihovna | Verze | Závažnost | Popis zranitelnosti | Opravená verze |
|---|---|---|---|---|
| react-router-dom | 6.30.1 | 2 vysoké, 6 středních | přesměrování na cizí web přes upravený odkaz; zpomalení upravenou adresou | react-router 6.30.4 / @remix-run/router 1.23.3 a vyšší (část oprav až ve verzi 7.18.x) |
| @supabase/supabase-js (ws) | 2.101.1 | 2 vysoké, 1 střední | zahlcení paměti přes živé spojení | ws 8.23.0 |
| zod | 3.25.76 | 1 vysoká | vyčerpání paměti při kontrole nadměrně velkých kolekcí | 4.6.6 (nová hlavní verze) |
| recharts (lodash) | 2.15.4 | 1 vysoká, 1 střední | chyby v pomocné knihovně lodash | lodash > 4.17.23 |
| i18next | 26.0.6 | 1 střední | pád při poškozených datech překladu | 26.3.4 |

Vyhodnocení: závažnost je převzatá z databáze zranitelností. Skutečná zneužitelnost v Leslie nebyla ověřena.
Navržené řešení (čeká na schválení): aktualizace knihoven; u zod a části oprav react-router jde o novou hlavní verzi, po které je nutné znovu otestovat formuláře a přechody mezi stránkami.

Poznámka: uložený výsledek kontroly knihoven v sekci Zabezpečení je z 29. 11. 2026 a je zastaralý; výše uvedené výsledky pocházejí z přímé kontroly aktuálního seznamu knihoven.

## Neověřeno

- Vše závislé na aktivní AI: hledání s Leslie, párování, Archiles, motivační dopisy, limity AI v ostrém provozu.
- Praktické pokusy proti běžící aplikaci (v tomto auditu neprováděny; poslední proběhly ve Fázi 1F a u čtyř následných oprav).
- Platby, skutečné doručení e-mailu firmě, přihláška s životopisem, hromadný sběr.
