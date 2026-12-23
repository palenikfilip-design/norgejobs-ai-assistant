# Kontrolní bod před Fází V1 (vizuální úprava hlavní stránky)

Stav před úpravou: commit `3181b8c`. Obnovení hlavní stránky do tohoto stavu:
`git restore --source=3181b8c src/pages/Index.tsx src/index.css src/i18n/locales/cs.json src/i18n/locales/en.json`
(nebo návrat na tuto verzi v historii projektu). Fáze V1 nemění databázi ani serverové funkce.

## Hlavní stránka před úpravou (sekce a propojení)
1. Horní lišta: odkaz „Pro firmy" → /for-employers, přepínač CS / EN.
2. Úvod s krajinou (střídání scén, na mobilu fotografie), postava Leslie (počítač) / kulatý portrét (mobil), odznak, nadpis, úvodní text.
3. Statistiky ze serveru (get-leslie-stats, se záložní kopií): aktivní nabídky, plně zpracované, nové za 24 h (jen když jsou), zaměstnavatelé, země, čas aktualizace.
4. Tlačítka „Vyzkoušet zdarma" → /signup, „Už mám účet" → /login.
5. „Jak to funguje" – 3 kroky (počty portálů a firem ze statistik).
6. Reference uživatelů – připraveno, vypnuto přepínačem SHOW_TESTIMONIALS (čeká na skutečné reference).
7. Výhody – 4 karty.
8. Výzva „Připraven/a…" → /signup.
9. Sekce pro firmy → /for-employers.
10. Patička.
- Přihlášený uživatel s dokončeným profilem je přesměrován na /dashboard.
- Připravené, nezobrazené texty: srovnání „Proč Leslie a ne Indeed" (landing.compare*), positionsLabel.

## Ostatní stránky (beze změny ve V1)
Uchazeč: /login, /signup, /auth/callback, /onboarding, /dashboard, /chat, /profile/edit, /preset/new, /preset/edit/:id, /presets, /sources, /premium, /applications, /saved, /cv, /cv/:id, /cover-letters, /insights.
Firma: /for-employers, /employer/company, /employer/dashboard, /employer/jobs/new, /employer/jobs/:id/edit, /company/:slug.
Administrace: /admin, /admin/stats, /admin/portals, /admin/sources, /admin/employer-jobs, /admin/archiles (+ review, sources, sources-queue, chat, autonomy, statistics).
Dočasně pozastaveno: všechny AI funkce (vyčerpaný limit; Leslie, párování, Archiles, motivační dopisy).
