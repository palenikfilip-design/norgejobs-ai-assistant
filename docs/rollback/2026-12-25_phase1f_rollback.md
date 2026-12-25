# Návrat bezpečnostních změn Fáze 1F

## Obnovitelný výchozí stav

Kontrolní bod `32e3de3` zaznamenává čistý stav aplikace v `e32f80d5747f8032aab75975827cac40d3d5a0ad`. Tento stav již obsahuje všechny následné vizuální úpravy V1. Nikdy neobnovovat celý projekt ani commit před V1.

## Preferovaný postup při problému

Nejdříve identifikovat konkrétní nefunkční cestu a opravit jen ji. Nevracet ostatní úspěšné bezpečnostní opravy. AI zůstává pozastavena. Nikdy neměnit tarify, předplatné, limitní hodnoty ani uživatelská data kvůli návratu.

## Úplný selektivní návrat 1F (jen se schválením)

1. Zkontrolovat aktuální stav pracovního stromu a nové změny od 1F; uložit nový kontrolní bod.
2. Použít `docs/rollback/2026-12-25_phase1f_reverse.sql` jako **novou kompenzační migraci** v Lovable Cloud. Nikdy nemazat ani nepřepisovat migrační historii. Tento návrat znovu otevírá osm známých rizik a není doporučen pro veřejný provoz. Tabulka rezervací i sloupec aktivní rezervace se zachovají; žádná historická ani uživatelská data se neodstraňují. Nové pomocné funkce mohou zůstat, stará aplikace je nepoužívá.
3. Potom obnovit pouze tyto soubory z `e32f80d`:

```text
git restore --source=e32f80d -- src/components/employer/OfferApplications.tsx supabase/functions/_shared/aiUserLimit.ts supabase/functions/_shared/safeFetch.ts supabase/functions/_shared/auth.ts supabase/functions/ingest-jobs/index.ts supabase/functions/ingest-direct-employers/index.ts src/test/catalogAccess.test.ts src/test/safeFetch.test.ts
```

4. Znovu nasadit ingest-jobs, ingest-direct-employers, detect-ats a všech šest uživatelských funkcí používajících obal limitů: chat-leslie, match-jobs, generate-cover-letter, polish-cv-text, extract-preferences, interpret-correction. Nepublikovat aplikaci.
5. Nové testy 1F archivovat nebo upravit podle schválené cílové ochrany; netvrdit jejich úspěch proti obnoveným zranitelným pravidlům. Typy databáze ponechat generovat platformou, neobnovovat je ručně.
6. Ověřit administrátorský přístup, stávající předplatné, zachovanou pauzu AI, existující historii, počty kontaktů a přihlášky. Znovu evidovat osm rizik a zachovat povinný audit před spuštěním.

**Nikdy neobnovovat:** Index.tsx, index.css, fotografie a assety, avatary, logo, public/, index.html, překlady, platební soubory, celý projekt nebo celý adresář src. Výchozí dokument i postup byly připraveny; návrat nebyl proveden ani prakticky otestován, aby se neotevíraly opravené zranitelnosti.
