# Další kroky k veřejnému spuštění Leslie

Stav k 25. 12. 2026. Aplikace není publikovaná. AI je pozastavená (vyčerpaný měsíční limit). Poslední hloubková kontrola: 0 kritických, 4 varování – všechna opravena (commit ea97496); nad opraveným kódem zatím nová kontrola neběžela.

Pravidlo pořadí: povinný komplexní audit musí proběhnout nad hotovým webem. Cokoli, co se po auditu změní v účtech, oprávněních, platbách, AI nebo osobních údajích, znamená audit dané části zopakovat. Proto je seznam rozdělen na to, co musí být hotové před auditem, audit samotný a kroky po něm.

## A. Dokončit před auditem (aby audit pokryl konečný stav)

Čeká na majitele:
- [ ] Nový měsíční limit AI kreditů (nyní 120/120) – bez něj nelze AI zapnout ani otestovat.
- [ ] Schválit limity AI na uživatele a limity přihlášek (návrh: 15/den, 5/firma/den, 2 pokusy/nabídka, 200 e-mailů/den).
- [ ] Texty Obchodních podmínek, Ochrany osobních údajů a Cookies + údaje provozovatele.
- [ ] Odesílací doména pro e-maily (nyní zkušební odesílatel doručí jen vlastníkovi účtu).
- [ ] Měna a ceny Premium.
- [ ] Rozhodnutí o vlastní doméně.

Práce v aplikaci (každá položka až po tvém pokynu):
- [ ] Obnova zapomenutého hesla (odkaz na přihlášení, stránka pro nové heslo) – dnes neexistuje.
- [ ] Právní stránky s odkazy v patičce a u registrace; souhlas s cookies, pokud zůstane měření návštěvnosti.
- [ ] Zapnutí AI a „Fáze 2“: Leslie hledání a ukládání shod, Archiles, motivační dopisy (nahradit neplatný model), přihláška z neověřeného e-mailu.
- [ ] Ukázková data nahradit skutečnými nebo skrýt (Uložené nabídky, části Přehledu).
- [ ] Stránka Premium: čeština/angličtina, ceny z platební služby; ověřit zrušení a obnovení předplatného v testovacím režimu.
- [ ] Ověřit přihlášení přes Google/Apple; nenastavené skrýt.
- [ ] Oprava přihlášení (tlačítko „Povolit“) – otevřený úkol.
- [ ] Mobilní kontrola podstránek (390 px).

## B. Povinný komplexní bezpečnostní audit (brána ke spuštění)

Rozsah: databáze, uživatelské účty, oprávnění, katalog, AI agenti, automatizace, externí služby, platby, předplatné, ochrana osobních údajů, provozní náklady.

- [ ] Základní + hloubková kontrola nad konečným kódem a aktuální kontrola závislostí.
- [ ] Praktické testy proti nasazenému serveru pro návštěvníka, Free, Premium, zaměstnavatele a administrátora (existující sady: `src/test/phase1f_live.py`, `src/test/catalogActivity_live.py`, Deno testy sběračů).
- [ ] Testy dosud neprovedené: skutečné doručení e-mailu firmě, přihláška s životopisem, AI párování a limity se zapnutou AI, platební tok, Premium v prohlížeči, hromadný sběr.
- [ ] Kontrola nákladů: denní rozpočet AI 3 USD, plánované úlohy, jistič AI.
- [ ] Podmínka průchodu: 0 kritických nálezů; každé varování opravené, nebo tebou písemně přijaté. Nic se neignoruje bez tvého souhlasu.

## C. Po úspěšném auditu

1. [ ] Opravit nálezy auditu a zopakovat kontrolu dotčených částí.
2. [ ] Kontrolní bod a postup návratu pro spuštění (jako u fází 1E/1F).
3. [ ] Generální zkouška na skutečných účtech: registrace → onboarding → hledání → odemčení → přihláška; firma: registrace → schválení → nabídka → přihláška → upozornění.
4. [ ] Tvoje výslovné schválení publikace.
5. [ ] Publikace; případně připojení vlastní domény a kontrola odkazů v e-mailech.
6. [ ] Dokončit ověření u platební služby a přepnout na ostré platby; jedna skutečná testovací platba a zrušení.
7. [ ] Kontrola po spuštění: přihlášení, platby, e-maily, plánované úlohy, AI náklady – první den a po prvním týdnu.
8. [ ] Základní kontrola pro vyhledávače (titulky, popisy, mapa stránek).

## Mimo spuštění (jen na výslovné zadání)

Autopilot, e-mailové a push notifikace, správa uživatelů v administraci, noví průvodci (Max, Erik, Nora), doplnění minimálních mezd a nových zdrojů nabídek.
