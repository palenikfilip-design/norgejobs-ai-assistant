# Gold Standard v1.0 — mapování na současná data

Schéma bylo ověřeno read-only dotazem 1. 1. 2027. Existence sloupce není dostupnost jeho hodnoty ani důkaz pravdivosti. Žádné nové tabulky, migrace, profilové údaje nebo veřejné endpointy.

| Požadavek standardu | Nynější pole / zdroj | Stav Foundation |
|---|---|---|
| Původní ID, odkaz, zdroj | public_jobs.external_id, url, source_portal, source_id | Čte metadata; neoznačuje obsah 200 za platný |
| Titul, zaměstnavatel | public_jobs.title, company; companies.name | Katalogová hodnota, původ a rozpor odděleně; typ přímý/agentura není univerzální sloupec |
| Země, město/region, remote | public_jobs.country, location, region, additional_locations | Deterministická výslovná konzistence; ne city-to-country odhad |
| Popis | public_jobs.description; title_cs, summary_cs | Pracovní hranice 100; ne úplné ověřování překladu |
| Aplikační postup | employer_jobs.contact_options, contact_email; externí odkaz | Schéma existuje pro přímé nabídky; skutečná funkčnost vyžaduje důkaz. E-mail zůstává chráněný. Bez automatického klikání na přihlášku |
| Aktuálnost, čas importu a ověření | posted_at, fetched_at, created_at, last_liveness_check | Čas importu != zveřejnění; last_liveness_check != úspěšné obsahové ověření |
| Logo, web | companies.logo_url, website_url | Existuje pro firmy, ne univerzálně pro všechny externí inzeráty; Foundation nepřidává veřejný přístup |
| Obor/kategorie/počet míst | category, display_category, skill_class, positions_available | Sloupce existují; nejsou důkazem správné klasifikace |
| Částka, měna, jednotka | public_jobs.salary_min/max, currency, salary; raw_data.salary_period; employer_jobs.salary_amount/currency/period | Doložené versus odhadované odděleně. Reference Gold umí týden, UI filtry zůstávají beze změny |
| Hrubá/čistá | raw_data dle zdroje / stávající job_pay_facts | Není univerzální samostatný sloupec; neodhadovat |
| Garantovaná základní mzda, bonusy, příplatky, 13./14. plat | Někdy raw_data, benefits nebo originál | Bez jednotného ověřeného kontraktu; GoldFact podporuje samostatný důkaz, ne nové produkční pole |
| Garantované hodiny, směny | employer_jobs.working_hours; některé raw_data | Nepřepočítává jednotky mzdy bez dokladů |
| Srážky, náborové poplatky, kolektivní smlouva | Bez univerzálních sloupců | Neověřené / budoucí strukturování; žádný právní závěr |
| Úvazek a sezóna | job_type, is_seasonal, season_kind/years; employer_jobs.job_type | Existence hodnoty != doložení. Žádné nové filtry |
| Nástup, konec, uzávěrka | employer_jobs.start_date, start_immediately, duration, expiry_date; public_jobs.starts_immediately | Jednotlivé údaje existují, nejde o plný jednotný model smlouvy |
| Dovolená, prodloužení, fyzická náročnost, přesčasy, home office | Originál / některé raw_data | Není univerzální struktura. Foundation nevytváří nové tabulky |
| Praxe, vzdělání, dovednosti, licence | employer_jobs.experience; public_jobs.skill_level/skill_class; raw_data / popis | Neprovádí neověřenou extrakci. Strukturované GoldEvidence je připravené pro budoucí Smart Match/CV/Career Passport |
| Jazyky a úroveň | public_jobs.language_requirements; employer_jobs.languages | Název/kód není automaticky doložená úroveň; neznámá nepovažována za splněnou |
| Začátečník, školení | beginner_friendly; některé benefits/raw_data | Existující odvozený příznak není automaticky nový důkaz původu |
| Povinné versus výhodou | Není jednotný sloupec | Struktura důkazu a referenční kritérium; budoucí doplnění |
| Ubytování a cena | public_jobs.accommodation; employer_jobs.accommodation_provided/cost | Připravené hodnocení dostupnosti; není automatická garance |
| Kauce, energie, typ pokoje, vzdálenost, pár | Bez jednotných sloupců | Budoucí doložená data, nepovinná absence neodmítá inzerát |
| Doprava, strava, vybavení, pojištění | employer_jobs.food_provided/transport_provided, benefits; raw_data | Počítat jen dostupnost explicitních údajů; nepovažovat chybějící benefit za dostupný |
| Destination / Country kontext | country_context.country_name/code, region, continent, avg_salary_eur, cost_of_living_index, languages_spoken, expat_friendliness, work_visa_difficulty, updated_at | Samostatný kontext, ne tvrzení firmy ani městské ceny. Nezvyšuje LGS originálu. Bez nové AI |
| Kurzy / minimum | exchange_rates, minimum_wages | Existuje; minimum nenahrazuje nabízenou mzdu. Bez změn finančních filtrů |
| Justitia | GoldFact provenance (source/reference/time/method/reason), původní originální podklad | Pouze kompatibilita důkazů. Nejde o právního agenta, visa kontrolu nebo nový profil |
| Salary Reality / Financial Opportunity | Není součást tohoto modulu | Budoucí personalizovaný výpočet; žádné čisté mzdy, úspory nebo falešná přesnost |
| Individuální Smart Match Score | Stávající matching/cached_matches | Zcela oddělený od kvality. AI a matching nezapnuty |

## Bez AI nyní

Šest stavů, explicitní důvody, čtyři ukazatele, bezpečná omezená HTTP diagnostika, strukturované porovnání s originálem, pracovní LGS, tvrdé shadow brány, syntetické vzory a nezápisové agregace. Evidence sedmi druhů (včetně odhadu a odůvodněné nepoužitelnosti) má zdroj, referenci, čas, metodu a vazbu na nabídku.

## Budoucí rozšíření, nyní neimplementováno

Marco ingest ze schválených zdrojů; Archiles extrakce/obohacení/překlady; Justitia legislativa a individuální oprávnění; sdílený podrobný městský kontext; Salary Reality a finanční scénáře; rozšíření profesí/dovedností a Career Passport. Schválení standardu není schválení těchto agentů, nové architektury, cen nebo Standard tarifu.

## Pokrytí hodnot

Skutečné počty dostupných/chybějících/konfliktních/neověřených hodnot jsou v finálním shadow JSON po zdrojích a zemích. Počty relevantních kritérií LGS nejsou počet ověřených hodnot. Původní audit JQS se nesrovnává číselně s novým LGS.
