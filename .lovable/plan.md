# Plán finálních úprav před spuštěním

Vychází z auditu z 22. 12. 2026. Stávající design, navigace a fungující části zůstávají beze změny. Kroky jsou seřazené podle priority; každá fáze končí ověřením a krátkou zprávou.

## Fáze 1 – Bezpečnost (nutné před zveřejněním)

1. **Premium jen ze serveru.** Uživatel si dnes může sám přepsat `user_access.is_premium` a limity. Chráněné sloupce (`is_premium`, `daily_view_limit`, `free_unlocks_*`, `premium_since`, měsíční počítadlo dopisů) bude měnit jen server; počítání zobrazení a odemčení přesunout do databázových funkcí. Jediný zdroj pravdy o Premium: aktivní řádek v `subscriptions`.
2. **Ověření volajícího u funkcí katalogu.** `ingest-jobs`, `ingest-direct-employers`, `archiles-enrich`, `categorize-jobs`, `backfill-cs-translations`, `backfill-skill-class`, `match-jobs-all-users`, `check-dead-links` přijmou jen plánovač (tajný klíč z trezoru) nebo administrátora. `match-jobs` jen přihlášeného uživatele a jen pro jeho vlastní profil. `detect-ats` jen administrátora a s omezením na veřejné adresy.
3. **Plánované úlohy.** Tři úlohy s tokenem přímo v definici (`archiles-enrich-catchup`, `ingest-master`, `match-jobs-hourly`) přepsat na klíč z trezoru.
4. **Odebrat `dev-grant`** (funkce i její volání v aplikaci).
5. **Interní databázové funkce.** Odebrat veřejné spouštění u funkcí, které má volat jen server nebo spouštěč (např. `ai_budget_increment`, spouštěčové funkce). Ponechat jen ty, které aplikace volá: `register_job_view`, `get_employer_job_contact_email`, `has_role`, `owns_company`.
6. **Interní tabulky.** Čtení `employer_sources`, `job_sources`, `ingest_logs`, `job_portals_catalog` jen pro administrátory. Nejdřív ověřit, zda je nečte stránka `/sources` pro uchazeče; pokud ano, dát jí bezpečný výřez bez interních údajů.
7. **Admin stránky.** Jednotná kontrola role administrátora pro všechny `/admin/*` v `AccountRouteGuard`.
8. Spustit bezpečnostní kontrolu znovu a zbylé nálezy vyřešit nebo zdůvodnit (`public_companies`, statistické pohledy jsou záměrně veřejné).

## Fáze 2 – Obnovení AI

1. Majitel zvýší měsíční AI limit pracovního prostoru (hodnota viz Otevřené otázky).
2. Zrušit pozastavení v `ai_gateway_state` a ověřit chat s Leslie, párování a obohacení.
3. Ověřit model pro motivační dopisy a případně nahradit platným podle dokumentace AI Gateway.
4. Nechat doběhnout kategorizaci, překlady a obohacení v rámci denního rozpočtu 3 USD; sledovat podíl kategorie „other" (dnes 85 %).

## Fáze 3 – Skutečná data místo ukázkových

1. `SavedJobs.tsx`: dohledávat uložené nabídky v katalogu a ve snímcích `job_snapshots`, ne v `mockJobs`.
2. `DailyInsights.tsx` a `PatternInsightsPanel.tsx`: počítat z uživatelových shod a katalogu.
3. Prvky bez reálných dat dočasně skrýt: Market Heat Index, Unknown Engine, jazykový test ve Skill Boosteru. Kód zůstane, jen se nezobrazí.
4. `RealValueInsight`: ponechat jen tam, kde existují ověřená čísla; jinak skrýt.

## Fáze 4 – Katalog a zdroje

1. Zjistit, proč NAV Norway hlásí úspěch a nepřidává nabídky, a opravit.
2. Opravit nebo vypnout The Muse a WeWorkRemotely.
3. Navrhnout zdroje pro NO, AT, CZ, SK (pod 300 aktivních nabídek každá). Přidání každého zdroje až po schválení a kontrole podmínek použití.
4. Minimální mzdy pro SE, CH, AT, DK, FI, IT, ES, US, CA doplnit jen z ověřených údajů od majitele.

## Fáze 5 – Účet a právní náležitosti

1. Obnova zapomenutého hesla (odkaz na přihlášení, stránka pro nové heslo).
2. Ověřit přihlášení přes Google a Apple; co nebude nastavené, skrýt.
3. Stránky Obchodní podmínky, Ochrana osobních údajů a Cookies s odkazy v patičce a u registrace. Texty dodá majitel; do té doby jen struktura bez smyšleného obsahu.
4. Souhlas s cookies, pokud zůstane zapnuté měření návštěvnosti.

## Fáze 6 – Platby a e-maily

1. Stránku Premium přeložit do češtiny a angličtiny, zobrazit zvolenou měnu a ceny načítat z Paddle.
2. Ověřit zrušení a obnovení předplatného v testovacím režimu.
3. Majitel dokončí ověření u Paddle po zveřejnění.
4. Ověřit odesílací doménu pro e-maily a projít celý firemní tok se skutečnou firmou: registrace, schválení, nabídka, přihláška, upozornění.

## Fáze 7 – Jednotnost a výkon

1. Sjednotit název (Norgejobs jako značka, Leslie jako asistentka) v titulcích, e-mailech a textech.
2. Doplnit překlady na stránkách, které míchají češtinu a angličtinu (hlavně `Premium.tsx`, `NotificationsPopover.tsx`).
3. Výkon databáze: úprava pravidel přístupu vyhodnocovaných po řádcích, sloučení zdvojených pravidel, 6 chybějících indexů.
4. Kontrola hlavních stránek na mobilu (390 px) a desktopu.

## Mimo rozsah (nové funkce, jen na výslovné zadání)

- Autopilot
- E-mailové a push notifikace
- Správa uživatelů v administraci

## Otevřené otázky pro majitele

- Nový měsíční AI limit
- Měna a výše cen Premium
- Texty právních stránek a údaje provozovatele
- Odesílací doména pro e-maily
- Které trhy mají při doplňování zdrojů přednost

## Technické detaily

- Fáze 1 je převážně migrace databáze (pravidla přístupu, oprávnění funkcí, spouštěč na `user_access`, nové funkce pro počítání zobrazení) a úprava `useUserAccess.ts`, aby volal server.
- Ověření plánovače použije existující `verify_ingest_cron_secret` a hlavičku `x-cron-secret`, stejně jako `check-job-liveness`.
- Pravidla, která aplikace počítá nebo povoluje (Premium, limity), dostanou testy vedle stávajících v `src/lib` a `src/test`.
- Každá fáze: kontrola sestavení, testy, průchod v běžící aplikaci jako dotčený uživatel, poté samostatné uložení.
- Fáze 1 a 2 na sebe nenavazují a lze je dělat souběžně; fáze 3 potřebuje fázi 2 jen pro ověření párování.
