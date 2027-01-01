# Návrh budoucího uložení — NEAPLIKOVÁNO

Foundation nevyžaduje migraci. Případné SQL níže je pouze návrh; není v migračním journalu a nesmí se spustit bez samostatného schválení.

```sql
ALTER TABLE public.public_jobs
  ADD COLUMN quality_status text,
  ADD COLUMN quality_reasons jsonb,
  ADD COLUMN quality_methodology_version text,
  ADD COLUMN quality_checked_at timestamptz;
```

Nullable hodnoty bez backfillu, defaultu, triggeru a bez změny is_active/viditelnosti. Status by byl omezen na šest hodnot validačním mechanismem. Před aplikací nutno ověřit aktuální column grants: nové sloupce nesmí dát klientům zápis ani přímé čtení; existující ochrana tabulky/RLS a přístup přes chráněné RPC musí zůstat. Zápis pouze autorizovanou interní cestou po samostatném návrhu. Stavy ani důvody se nesmí automaticky dostat do job_preview (mohly by prozradit chráněné údaje).

Historie hodnocení a ukládání obsahových důkazů jsou samostatný budoucí návrh. Schválení Foundation není schválením migrace, automatizace ani filtrace viditelnosti.
