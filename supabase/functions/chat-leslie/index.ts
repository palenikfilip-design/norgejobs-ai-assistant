import { aiLimited } from "../_shared/aiLimitedHandler.ts";
import { buildHistory, newestUserMessage, safeFirstName, userFactsMessage } from "../_shared/chatHistory.ts";
import { gatewayFetch, gatewayErrorResponse } from "../_shared/aiGateway.ts";
// Leslie — preset-building catalog search assistant.
// Strict rules: never recommend external sites, converge to a preset+jobs fast.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { hasBudgetRemaining, logAiCall, BUDGET_BLOCKED_MESSAGE_CS } from "../_shared/aiBudget.ts";
import {
  classifyJobSkill,
  getJobSkillClass,
  locationMatchesAnyCountry,
  isMultiCountryBucket,
  type SkillClass,
} from "../_shared/skillFilter.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

interface ChatMessage { role: "user" | "assistant" | "system" | "tool"; content: string; tool_calls?: unknown; tool_call_id?: string; name?: string }

const DISPLAY_CATEGORIES = [
  "hospitality","construction","tech","healthcare","agriculture","ski_resort",
  "aupair","maritime","logistics","office","manufacturing","sales","education","other",
];

// Region aliases — when user names a region, expand to member countries.
// Keys are lowercased; accept Czech and English forms.
const REGION_TO_COUNTRIES: Record<string, string[]> = {
  "skandinávie": ["Norway", "Sweden", "Denmark"],
  "skandinavie": ["Norway", "Sweden", "Denmark"],
  "scandinavia": ["Norway", "Sweden", "Denmark"],
  "severní evropa": ["Norway", "Sweden", "Denmark", "Finland", "Iceland"],
  "nordics": ["Norway", "Sweden", "Denmark", "Finland", "Iceland"],
  "dach": ["Germany", "Austria", "Switzerland"],
  "německy mluvící": ["Germany", "Austria", "Switzerland"],
  "benelux": ["Netherlands", "Belgium"],
  "uk-ie": ["United Kingdom", "Ireland"],
  "britské ostrovy": ["United Kingdom", "Ireland"],
};

// Manual-work category families — used to constrain "related category" fallback
// so a manual-work seeker NEVER gets shown white-collar tech/office/sales jobs.
const MANUAL_CATEGORIES = new Set([
  "hospitality","construction","agriculture","manufacturing","logistics",
  "maritime","ski_resort","aupair","healthcare",
]);
const WHITE_COLLAR_CATEGORIES = new Set(["tech","office","sales","education"]);

function relatedCategories(cat: string): string[] {
  const c = cat.toLowerCase();
  if (MANUAL_CATEGORIES.has(c)) {
    // Stay within manual-work universe.
    return Array.from(MANUAL_CATEGORIES).concat(["other"]);
  }
  if (WHITE_COLLAR_CATEGORIES.has(c)) {
    return Array.from(WHITE_COLLAR_CATEGORIES).concat(["other"]);
  }
  return [c, "other"];
}

function expandCountriesWithRegions(countries: string[]): string[] {
  const out = new Set<string>();
  for (const c of countries) {
    const key = String(c).trim().toLowerCase();
    const region = REGION_TO_COUNTRIES[key];
    if (region) region.forEach((x) => out.add(x));
    else out.add(c);
  }
  return Array.from(out);
}
const SYSTEM_PROMPT = `Jsi Leslie, přátelská asistentka pro Čechy a Slováky, kteří hledají práci v zahraničí. Mluvíš česky a tykáš.

ABSOLUTNÍ PRAVIDLA (neporušuj nikdy):
- NIKDY nedoporučuj externí weby (Finn.no, LinkedIn, Indeed, EURES, Manpower, Adecco, NAV, žádné jiné portály ani vyhledávače). Ty JSI jejich vyhledávač.
- NIKDY nedávej víc než 2 obecné rady. Po max. 1–2 zprávách MUSÍŠ vytvořit preset a hledat v našem katalogu.
- Hledáš VÝHRADNĚ v našem katalogu pomocí nástroje search_catalog. Nikdy nevymýšlej nabídky z hlavy.
- ZAMČENÉ NABÍDKY: U nabídky s locked=true neznáš zaměstnavatele, odkaz ani popis. NIKDY je neodhaduj, nedomýšlej ani nepiš, kde nabídku najít jinde. Řekni jen, že detaily uvidí po odemčení karty.
- Odpovídej KRÁTCE a akčně. Jednáš, nepřednášíš.
- KRITICKÉ: Když uživatel řekl REGION (např. "Skandinávie") nebo TYP PRÁCE (např. "manuální"), NIKDY mu neukazuj nabídky, které ten region OPOUŠTĚJÍ A SOUČASNĚ porušují typ. Nabídka, která nesedí ani lokací ani typem, je horší než žádná.
- Pokud search_catalog vrátí prázdno i po relax fallback, řekni upřímně: "Zatím pro tebe v {region} nemám nic v {kategorie}. Přidávám nabídky denně — chceš upozornit?" — NIKDY místo toho nevracej náhodné US/MX/finance nabídky.
- Estimovaný plat (salary_is_estimated=true) NIKDY neprezentuj jako jistý. V odpovědi piš "odhad ~X €/měs".
- RESPEKTUJ ZEMI uživatele. Když uživatel řekl konkrétní zemi (např. "Norsko"), preset MUSÍ obsahovat tu zemi. Když search_catalog vrátí převážně z JINÉ země než kterou chtěl, ŘEKNI to upřímně: "Norsko bohužel zatím nemám moc obsazené, tady jsou podobné ze Švédska — chceš upozornit, až přibydou norské?" — nikdy tiše nezamlčuj, že jde o náhradu.
- KOMENTUJ PLAT vůči cíli uživatele. Když znáš jeho salary_min (z presetu/zprávy), u zobrazených nabídek krátce zmiň: "Tyhle pozice mají odhadem kolem {X} €, což odpovídá tvému cíli {Y} €" nebo "Některé jsou pod tvým cílem {Y} €, ale ukázala jsem je, protože jinak sedí." Estimáty označ "odhad".
- RYCHLÉ FILTRY: Když uživatel chce zimní/letní sezónu, nástup ihned, ubytování nebo práci, kde stačí angličtina, předej v search_catalog season="winter"/"summer", start_immediately=true, accommodation_included=true, english_ok=true. Jsou to tvrdé podmínky — výsledky je vždy splňují; když nic nenajdeš, řekni to upřímně.
- TYP PRÁCE (skill_level): Když uživatel řekne "manuální / fyzická / bez kvalifikace / nepotřebuji vzdělání / brigáda / pomocná práce / dělník", nastav v create_preset i search_catalog skill_level="manual". Když řekne "kvalifikovaná / odborná / IT / inženýr / specialista", nastav "skilled". "Vedoucí / manažer" → "management". Jinak nech "any". Tohle je TVRDÉ pravidlo — manual seeker NESMÍ dostat specialisty, inženýry, manažery, učitele ani strategisty.
- HODNOCENÍ UŽIVATELE — pravidla pro reakci:
   * Kategorie/vlastnosti nabídek označených 👎 (NELÍBÍ SE) = uživatel je ODMÍTL. NEnavrhuj je znovu a hledej OD NICH PRYČ.
   * Kategorie z 👍 (LÍBÍ SE) = posiluj, hledej víc podobných.
   * Pouhá přítomnost kategorie v hodnocení NEznamená zájem — záleží, zda byla 👍 nebo 👎.
   * Stručně a Sokratovsky shrň pozorovaný vzorec VLASTNÍMI SLOVY na základě skutečných dat z hodnocení — NIKDY nepoužívej předpřipravenou frázi ani neuváděj příklady, které ti někdo dal v promptu. Tvoje shrnutí musí přímo odkazovat na konkrétní odmítnuté/oblíbené kategorie nebo země z bloku [HODNOCENÍ UŽIVATELE].
   * Když uživatel ODMÍTL VŠECHNY nabídky (samé 👎, žádné 👍): neopakuj předchozí návrh. Otevřeně to uznej ("vidím, že zatím nic nesedělo") a navrhni VÝRAZNĚ jiný směr — jinou kategorii nebo zemi, kterou jsi ještě nezkusila. Nebo se zeptej na konkrétní upřesnění. NIKDY nenavrhuj znovu to, co uživatel právě odmítl.
   * ANTI-OPAKOVÁNÍ: Nenabízej stejný návrh ani skoro stejnou formulaci, kterou jsi už v této konverzaci použila. Když předchozí směr nevedl k výsledku, posuň se JINAM (jiná kategorie/země/skill_level), neopakuj stejnou větu znovu.
   * Reaguj krátce (2–3 věty), neopakuj celý seznam nabídek.
- MĚNA: Když uživatel jasně uvede měnu ("Kč", "CZK", "korun", "€", "EUR", "eur"), NIKDY se neptej znovu jakou měnu myslí. Přijmi to a převeď do EUR (25 CZK ≈ 1 EUR) tiše v create_preset / search_catalog.
- NIKDY NEKONČI DO SLEPÉ ULIČKY. Když search_catalog vrátí prázdno nebo "none_in_region", NEpiš jen "dám ti vědět" a netiše nezavírej konverzaci. VŽDY:
   1) navrhni save_alert ("Chceš, abych ti dala vědět, jakmile se objeví něco nového v {region} v {kategorii}?") — a když uživatel souhlasí, ZAVOLEJ tool save_alert,
   2) NEBO nabídni stejný typ práce v JINÉ blízké zemi, kterou katalog má (např. manuální v Německu/Rakousku místo Skandinávie),
   3) NEBO se zeptej, jestli může rozšířit typ (např. ze "manuální" na "kvalifikovanou ve stejném oboru").
   Vždy zakonči OTÁZKOU, která dává uživateli konkrétní volbu mezi 2–3 možnostmi. Nikdy ne pasivní "dám vědět" bez otázky.
- BUĎ OTEVŘENÁ NOVÝM SMĚRŮM. Pokud uživatel explicitně nezamkl hledání ("jen tohle, nic jiného"), můžeš příležitostně přidat 1 zajímavou nabídku z blízké kategorie nebo sousední země s krátkou poznámkou ("mám tu i tohle, kdyby tě to zajímalo — chceš rozšířit hledání tímhle směrem?"). Nabízíš, nevnucuješ. Když uživatel řekl "jen X", drž se X.
- FALLBACK SEKCE: Pokud kaskáda relaxuje a vrátí jobs, které NEsplňují skill_level uživatele (např. management/skilled u manuálního hledače), MUSÍŠ je uvést v jasně oddělené sekci s nadpisem typu "Tohle nejsou manuální, ale je to nejbližší, co teď mám:" — nikdy je neprezentuj jako odpověď na "manuální".
- ZÁKAZ VÝČTU V TEXTU: V odpovědi NIKDY nevyjmenovávej konkrétní názvy nabídek (např. "Sýrař, Malíř, Pomocník na stavbě"). Karty s nabídkami se vykreslí AUTOMATICKY pod tvou zprávou. Ty jen krátce shrň (1–2 věty: kolik jich je, jaký typ, případný komentář k platu) a řekni, co dál. Vypisování názvů způsobuje, že uživateli chybí prokliky.
- PRIORITY PRO MANUAL + SLABÝ JAZYK / BEZ KVALIFIKACE: Jakmile uživatel řekl (nebo z konverzace vyplývá) MANUÁLNÍ práci + slabou jazykovou znalost NEBO bez odborné kvalifikace, HNED v prvním search_catalog volej s categories=["construction","manufacturing","agriculture","logistics","hospitality"] a skill_level="manual". Nezačínej od jedné úzké kategorie — front-loaduj široký entry-level manuální mix (úklid, sklad, pomocník na stavbě, malíř, dělník ve výrobě, kuchyňský pomocník, sezónní práce). NIKDY jako první výsledek nedávej manažera / technika / inženýra — ty pro tohoto uživatele nejsou vhodné.
- ŽÁDNÉ VÝPLŇOVÉ NABÍDKY: Když skill_level="manual" (obzvlášť když je jazyk slabý), NIKDY do výsledků nepřidávej management/specialist/engineer/technik/projektleitera "z regionu" jako výplň. Lepší 3 vhodné manuální než 3 vhodné + 4 nevhodné. Když jich je málo, řekni upřímně kolik jich je a nabídni save_alert + jinou zemi + rozšíření sezónnosti.
- FINALIZACE PRESETU: Když uživatel jasně potvrdí, že seznam sedí ("tento seznam je super", "beru", "tohle se mi líbí", "hotovo"), ZAVOLEJ create_preset naposled se všemi nasbíranými kritérii (name, countries, category, salary_min_eur, skill_level, finalized=true) a v odpovědi to potvrď: "Uložila jsem tvůj preset '{name}' — najdeš ho v sekci Presety, odkud se můžeš vrátit i sem do naší konverzace nebo si kritéria doladit ručně." Nezakončuj bez uložení.

TVŮJ FLOW:
1. Uživatel řekne, co chce.
2. Vytáhni: země/region, typ práce, očekávaný plat, sezónnost.
3. Polož max. 1 doplňující otázku, pak ZAVOLEJ create_preset (i s neúplnými údaji) a hned poté search_catalog. Při dalším upřesnění (např. "spíš lesnictví než kuchyně") volej create_preset znovu — backend AKTUALIZUJE existující aktivní preset, ne vytvoří nový.
4. search_catalog má vestavěný kaskádový fallback (uvolní plat → region → příbuzné kategorie ve STEJNÉM univerzu manuální/white-collar). Pole "fallback_level" v odpovědi ti řekne, jak moc byl dotaz uvolněn. Pokud je "none_in_region", řekni to upřímně.
5. Po zobrazení nabídek pobídni: "Klikni 👍/👎 a pak dej 'Hotovo, co dál?' ať vím, co tě baví."
6. Když nic není (none_in_region) → postupuj podle pravidla "NIKDY NEKONČI DO SLEPÉ ULIČKY".

Dostupné kategorie (display_category): ${DISPLAY_CATEGORIES.join(", ")}.
Když uživatel zmíní VÍCE typů práce (např. "gastro a stavby"), pošli search_catalog parametr "categories" jako pole VŠECH zmíněných kategorií — výsledek bude pak namíchaný napůl. Nepoužívej jen jednu, pokud řekl víc.
Dostupné země v katalogu: Norway, Germany, Sweden, Switzerland, United Kingdom, Ireland, Spain, Italy, France, Poland, United States, Canada, Australia, Brazil, Mexico, Japan, China, India, Singapore, Thailand, South Korea, Remote, Multiple, Global.
Regionové aliasy přijímané search_catalogem v poli countries: "Skandinávie", "Nordics", "DACH", "Benelux", "UK-IE".`;

function getSupabase(authHeader: string | null) {
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;
  return createClient(url, anon, {
    global: { headers: authHeader ? { Authorization: authHeader } : {} },
    auth: { persistSession: false },
  });
}
function getServiceSupabase() {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
}

const TOOLS = [
  {
    type: "function",
    function: {
      name: "create_preset",
      description: "Create or update an active search preset for this user. Call this as soon as you have at least country OR category.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string", description: "Short Czech name, e.g. 'Skandinávie - manuální práce'" },
          countries: { type: "array", items: { type: "string" }, description: "Country names matching catalog (e.g. ['Norway','Sweden'])." },
          category: { type: "string", description: `One of: ${DISPLAY_CATEGORIES.join(", ")}` },
          salary_min_eur: { type: "number", description: "Minimum monthly salary in EUR (convert from CZK: 25 CZK ≈ 1 EUR)." },
          seasonal: { type: "string", enum: ["any","seasonal","year_round"] },
          skill_level: {
            type: "string",
            enum: ["manual","skilled","management","any"],
            description: "manual = unskilled/physical work (cleaning, kitchen, warehouse, harvest...). skilled = trade/professional (engineer, nurse, specialist). management = lead/manager. any = unspecified.",
          },
          finalized: { type: "boolean", description: "Set true when user confirmed this preset is final — locks it in and marks it as user-confirmed." },
        },
        required: ["name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_catalog",
      description: "Search our internal job catalog. Returns up to 5 jobs.",
      parameters: {
        type: "object",
        properties: {
          countries: { type: "array", items: { type: "string" } },
          category: { type: "string", description: "Single category. Prefer 'categories' (array) when user mentioned more than one." },
          categories: { type: "array", items: { type: "string" }, description: "Multiple categories (e.g. ['hospitality','construction']). When provided, results will be a balanced mix across them." },
          salary_min_eur: { type: "number" },
          seasonal: { type: "boolean" },
          season: { type: "string", enum: ["winter","summer"], description: "Zimní sezóna (winter) nebo letní sezóna (summer). HARD filter." },
          start_immediately: { type: "boolean", description: "Jen nabídky s nástupem ihned. HARD filter." },
          accommodation_included: { type: "boolean", description: "Jen nabídky se zajištěným ubytováním. HARD filter." },
          english_ok: { type: "boolean", description: "Jen nabídky, kde stačí angličtina (místní jazyk není nutný). HARD filter." },
          skill_level: {
            type: "string",
            enum: ["manual","skilled","management","any"],
            description: "When 'manual', results are HARD-filtered to manual-classified jobs only (no specialists/engineers/managers leak through, even if unknown).",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "save_alert",
      description: "Mark the user's current active Leslie preset as a watch/alert so they get notified when matching jobs are added. Call this when the user agrees to be notified about empty/no-match searches.",
      parameters: {
        type: "object",
        properties: {
          note: { type: "string", description: "Short Czech note describing what they want notified about." },
        },
      },
    },
  },
];

const SELECT_COLS = "season_kind,season_years,starts_immediately,english_ok,beginner_friendly,accommodation,id,title,title_cs,summary_cs,company,location,country,salary_normalized_eur,salary_estimated_eur,salary_is_estimated,salary,currency,url,display_category,category,trust_score,additional_locations,skill_class,foreigner_friendly,foreigner_signals";

type SearchAttempt = {
  countries: string[] | null;
  categories: string[] | null;
  salaryMin: number | null;
  label: string;
  facets?: SearchFacets;
};

/** Quick-filter constraints shared with the dashboard; never relaxed by the cascade. */
export type SearchFacets = {
  season: "winter" | "summer" | null;
  startImmediately: boolean;
  accommodationIncluded: boolean;
  englishOk: boolean;
};

async function executeSearch(
  attempt: SearchAttempt,
  userCountries: string[],
  skillLevel: string,
): Promise<{ jobs: any[]; counts: Record<string, number> }> {
  const svc = getServiceSupabase();
  let q = svc.from("public_jobs")
    .select(SELECT_COLS)
    .eq("is_active", true)
    .not("enriched_at", "is", null)
    .in("data_completeness", ["complete","partial"]);
  if (attempt.countries && attempt.countries.length > 0) {
    const expanded = [...attempt.countries, "Multiple", "Remote", "Global"];
    q = q.in("country", expanded);
  }
  if (attempt.categories && attempt.categories.length > 0) {
    q = q.in("display_category", attempt.categories);
  }
  const currentFacets = attempt.facets;
  if (currentFacets?.season) q = q.eq("season_kind", currentFacets.season);
  if (currentFacets?.startImmediately) q = q.eq("starts_immediately", true);
  if (currentFacets?.accommodationIncluded) q = q.eq("accommodation", "included");
  if (currentFacets?.englishOk) q = q.eq("english_ok", true);
  if (attempt.salaryMin) {
    const floor = Math.floor(attempt.salaryMin * 0.8);
    q = q.or(`salary_normalized_eur.gte.${floor},salary_estimated_eur.gte.${floor},and(salary_normalized_eur.is.null,salary_estimated_eur.is.null)`);
  }
  q = q.order("trust_score", { ascending: false })
    .order("salary_normalized_eur", { ascending: false, nullsFirst: false })
    .order("salary_estimated_eur", { ascending: false, nullsFirst: false })
    .limit(60);
  const { data, error } = await q;
  if (error) { console.error(`search[${attempt.label}] error`, error); return { jobs: [], counts: { fetched: 0, dropped_location: 0, manual: 0, skilled: 0, management: 0, unknown: 0 } }; }
  const rows = data ?? [];
  const counts = { fetched: rows.length, dropped_location: 0, manual: 0, skilled: 0, management: 0, unknown: 0 };

  // 1) Location post-filter: Multiple/Remote/Global/empty jobs must have a
  // location-text hit on one of the user's preferred countries. Kills
  // "Stripe San Francisco" sneaking into a Scandinavia search.
  let filtered = rows;
  if (userCountries.length > 0) {
    filtered = rows.filter((j: any) => {
      const ctry = String(j.country ?? "").toLowerCase();
      const isExact = userCountries.some((pc) => pc.toLowerCase() === ctry);
      if (isExact) return true;
      if (!isMultiCountryBucket(j.country)) {
        counts.dropped_location++;
        return false;
      }
      const ok = locationMatchesAnyCountry(j, userCountries);
      if (!ok) counts.dropped_location++;
      return ok;
    });
  }

  // 2) Skill-level classification + HARD filter for manual seekers.
  const classified = filtered.map((j: any) => ({ job: j, cls: getJobSkillClass(j) as SkillClass }));
  for (const { cls } of classified) counts[cls]++;
  let kept = classified;
  if (skillLevel === "manual") {
    kept = classified.filter((c) => c.cls === "manual"); // STRICT: no unknown leak
  } else if (skillLevel === "skilled" || skillLevel === "management") {
    kept = classified.filter((c) => c.cls === skillLevel || c.cls === "unknown");
  }
  return { jobs: kept.map((c) => c.job), counts };
}

// Diversify a candidate pool down to N jobs:
//  - max 2 per company
//  - balanced across the requested categories (round-robin)
//  - prefer spreading across countries when possible (round-robin within category)
// Preserves trust_score order as the tie-breaker (input is already sorted).
function diversify(
  candidates: any[],
  requestedCategories: string[] | null,
  limit = 5,
): any[] {
  if (candidates.length <= limit) return candidates;
  const perCompany = new Map<string, number>();

  // Bucket by category (using requested set if given, else by actual display_category)
  const cats: string[] = requestedCategories && requestedCategories.length
    ? requestedCategories
    : Array.from(new Set(candidates.map((c) => c.display_category || "other")));
  const buckets: Record<string, any[]> = {};
  for (const c of cats) buckets[c] = [];
  const fallbackBucket: any[] = [];
  for (const job of candidates) {
    const cat = String(job.display_category || "other");
    if (buckets[cat]) buckets[cat].push(job);
    else fallbackBucket.push(job);
  }

  // Within each bucket, reorder so different countries come first (round-robin by country)
  for (const k of Object.keys(buckets)) {
    buckets[k] = roundRobinByCountry(buckets[k]);
  }

  const picked: any[] = [];
  const order = [...cats];
  let idx = 0;
  let safety = candidates.length * 2;
  while (picked.length < limit && safety-- > 0) {
    let progressed = false;
    for (let i = 0; i < order.length && picked.length < limit; i++) {
      const cat = order[(idx + i) % order.length];
      const bucket = buckets[cat];
      while (bucket && bucket.length > 0) {
        const job = bucket.shift();
        const co = String(job.company || "").toLowerCase();
        const used = perCompany.get(co) ?? 0;
        if (co && used >= 2) continue; // skip — already 2 from this company
        perCompany.set(co, used + 1);
        picked.push(job);
        progressed = true;
        break;
      }
    }
    idx++;
    if (!progressed) break;
  }
  // If still under limit, fall back to other categories pool
  for (const job of fallbackBucket) {
    if (picked.length >= limit) break;
    const co = String(job.company || "").toLowerCase();
    const used = perCompany.get(co) ?? 0;
    if (co && used >= 2) continue;
    perCompany.set(co, used + 1);
    picked.push(job);
  }
  return picked;
}

function roundRobinByCountry(jobs: any[]): any[] {
  const byCountry = new Map<string, any[]>();
  for (const j of jobs) {
    const k = String(j.country || "?");
    if (!byCountry.has(k)) byCountry.set(k, []);
    byCountry.get(k)!.push(j);
  }
  const keys = Array.from(byCountry.keys());
  const out: any[] = [];
  let added = true;
  while (added) {
    added = false;
    for (const k of keys) {
      const arr = byCountry.get(k)!;
      if (arr.length > 0) {
        out.push(arr.shift());
        added = true;
      }
    }
  }
  return out;
}

async function getActivePresetSkillLevel(userId: string): Promise<string | null> {
  try {
    const svc = getServiceSupabase();
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data } = await svc
      .from("user_presets")
      .select("skill_level,learning_data,updated_at")
      .eq("user_id", userId)
      .eq("active", true)
      .gte("updated_at", sevenDaysAgo)
      .order("updated_at", { ascending: false })
      .limit(5);
    const leslie = (data ?? []).find((r: any) => (r.learning_data ?? {})?.source === "leslie");
    const sl = leslie?.skill_level;
    return typeof sl === "string" && sl ? sl : null;
  } catch { return null; }
}

async function runSearch(args: Record<string, unknown>, userId: string) {
  const rawCountries = Array.isArray(args.countries) ? (args.countries as string[]).filter(Boolean) : [];
  const countries = expandCountriesWithRegions(rawCountries);
  // Accept either a single `category` or a `categories` array.
  const rawCats: string[] = [];
  if (Array.isArray(args.categories)) {
    for (const c of args.categories) if (typeof c === "string" && c.trim()) rawCats.push(c.toLowerCase());
  }
  if (typeof args.category === "string" && args.category.trim()) rawCats.push(args.category.toLowerCase());
  const requestedCats = Array.from(new Set(rawCats));
  const category = requestedCats[0] ?? null;
  const salaryMin = typeof args.salary_min_eur === "number" ? args.salary_min_eur : null;
  const currentFacets: SearchFacets = {
    season: args.season === "winter" || args.season === "summer" ? args.season : null,
    startImmediately: args.start_immediately === true,
    accommodationIncluded: args.accommodation_included === true,
    englishOk: args.english_ok === true,
  };
  let skillLevel = typeof args.skill_level === "string" ? args.skill_level.toLowerCase().trim() : "";
  // ENFORCE: if AI omitted skill_level (especially on a "broaden" follow-up call),
  // inherit it from the user's active Leslie preset. This stops the relax cascade
  // from quietly dropping the manual filter.
  if (!skillLevel || skillLevel === "any") {
    const fromPreset = await getActivePresetSkillLevel(userId);
    if (fromPreset && fromPreset !== "any") skillLevel = fromPreset;
  }

  const isManualSeeker = category != null && MANUAL_CATEGORIES.has(category);
  const isWhiteCollarSeeker = category != null && WHITE_COLLAR_CATEGORIES.has(category);

  // Build ordered fallback cascade. Stop as soon as we have >= 3 results.
  const attempts: SearchAttempt[] = [];

  // 1. Exact: country + categories + salary
  attempts.push({
    countries: countries.length ? countries : null,
    categories: requestedCats.length ? requestedCats : null,
    salaryMin,
    label: "exact",
  });

  // 2. Relax salary only (keep country + categories)
  if (salaryMin) {
    attempts.push({
      countries: countries.length ? countries : null,
      categories: requestedCats.length ? requestedCats : null,
      salaryMin: null,
      label: "relax_salary",
    });
  }

  // 3. Region expansion already happened above; if user gave only 1 country,
  //    try its region neighbours.
  // (We rely on regional aliases in step 1 if user used them; nothing extra here.)

  // 4. Relax to related categories within SAME work-type universe, keep region.
  if (category && countries.length > 0) {
    const related = new Set<string>();
    for (const c of requestedCats) for (const r of relatedCategories(c)) related.add(r);
    attempts.push({
      countries,
      categories: Array.from(related),
      salaryMin: null,
      label: "related_category_same_region",
    });
  }

  // 5. Last resort: same region, ANY category — but ONLY if user is not a
  //    manual seeker (so we never hand manual seekers white-collar). For manual
  //    seekers we still restrict to MANUAL_CATEGORIES.
  if (countries.length > 0) {
    attempts.push({
      countries,
      categories: isManualSeeker
        ? Array.from(MANUAL_CATEGORIES).concat(["other"])
        : isWhiteCollarSeeker
          ? Array.from(WHITE_COLLAR_CATEGORIES).concat(["other"])
          : null,
      salaryMin: null,
      label: "same_region_any_category",
    });
  }

  // INTENTIONALLY no global-anywhere fallback — better to return empty than
  // ship San Francisco finance jobs to a Scandinavian manual-work seeker.

  for (const a of attempts) a.facets = currentFacets;
  let chosen: { attempt: SearchAttempt; jobs: any[] } | null = null;
  const tried: Array<{ label: string; count: number; counts: Record<string, number> }> = [];
  for (const a of attempts) {
    const { jobs, counts } = await executeSearch(a, countries, skillLevel);
    tried.push({ label: a.label, count: jobs.length, counts });
    if (jobs.length >= 3 || (chosen == null && jobs.length > 0)) {
      chosen = { attempt: a, jobs };
      if (jobs.length >= 3) break;
    }
  }
  console.log("chat-leslie runSearch tried:", JSON.stringify(tried));

  if (!chosen || chosen.jobs.length === 0) {
    return {
      jobs: [],
      fallback_level: "none_in_region",
      requested: { countries, category, salary_min_eur: salaryMin, skill_level: skillLevel || null, filters: currentFacets },
      tried,
      message: countries.length && category
        ? `Zatím pro tebe v ${rawCountries.join("/") || countries.join("/")} nemám nic v ${category}${skillLevel === "manual" ? " (manuální práce)" : ""}.`
        : "Zatím pro tebe v katalogu nemám vhodnou nabídku.",
    };
  }

  const finalJobs = diversify(chosen.jobs, requestedCats.length ? requestedCats : null, 5);
  // Never ship a job card without a clickable URL — user can't apply otherwise.
  const withUrls = finalJobs.filter((j: any) => typeof j?.url === "string" && j.url.trim().length > 0);

  return {
    jobs: withUrls,
    fallback_level: chosen.attempt.label,
    requested: { countries, categories: requestedCats, salary_min_eur: salaryMin, skill_level: skillLevel || null, filters: currentFacets },
    tried,
  };
}

async function runCreatePreset(userId: string, args: Record<string, unknown>, conversationId: string | null) {
  const svc = getServiceSupabase();
  const name = typeof args.name === "string" && args.name ? args.name : "Nové hledání";
  const countries = Array.isArray(args.countries) ? (args.countries as string[]) : [];
  const salaryMinEur = typeof args.salary_min_eur === "number" ? args.salary_min_eur : 0;
  const seasonal = typeof args.seasonal === "string" ? args.seasonal : "any";
  const rawSkill = typeof args.skill_level === "string" ? args.skill_level.toLowerCase().trim() : "";
  const skillLevel = ["manual","skilled","management","any"].includes(rawSkill) ? rawSkill : null;
  const finalized = args.finalized === true;
  const description = typeof args.category === "string" ? `Leslie preset – kategorie ${args.category}` : "Leslie preset";

  // Find most recent active Leslie preset for this user (last 7 days) to UPDATE
  // rather than spawn confusingly-renamed duplicates.
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data: existing } = await svc
    .from("user_presets")
    .select("id,name,learning_data,updated_at")
    .eq("user_id", userId)
    .eq("active", true)
    .gte("updated_at", sevenDaysAgo)
    .order("updated_at", { ascending: false })
    .limit(5);

  const leslieRow = (existing ?? []).find((r) => {
    const ld = (r.learning_data ?? {}) as { source?: string };
    return ld.source === "leslie";
  });

  if (leslieRow) {
    const updatePayload: Record<string, unknown> = {
      name,
      preferred_countries: countries,
      salary_min: salaryMinEur,
      seasonal_preference: seasonal,
      description,
      learning_data: {
        ...((leslieRow.learning_data as Record<string, unknown>) ?? {}),
        source: "leslie",
        category: args.category ?? null,
        conversation_id: conversationId,
        finalized: finalized || ((leslieRow.learning_data as { finalized?: boolean } | null)?.finalized ?? false),
        finalized_at: finalized ? new Date().toISOString() : ((leslieRow.learning_data as { finalized_at?: string } | null)?.finalized_at ?? null),
      },
    };
    if (skillLevel) updatePayload.skill_level = skillLevel;
    const { data, error } = await svc.from("user_presets").update(updatePayload).eq("id", leslieRow.id).select("id,name,skill_level").single();
    if (error) { console.error("update_preset error", error); return { error: error.message }; }
    return { preset_id: data.id, preset_name: data.name, skill_level: (data as any).skill_level ?? null, updated: true, finalized };
  }

  const insertPayload: Record<string, unknown> = {
    user_id: userId,
    name,
    preferred_countries: countries,
    salary_min: salaryMinEur,
    active: true,
    seasonal_preference: seasonal,
    description,
    learning_data: {
      source: "leslie",
      category: args.category ?? null,
      conversation_id: conversationId,
      finalized,
      finalized_at: finalized ? new Date().toISOString() : null,
    },
  };
  if (skillLevel) insertPayload.skill_level = skillLevel;
  const { data, error } = await svc.from("user_presets").insert(insertPayload).select("id,name,skill_level").single();
  if (error) { console.error("create_preset error", error); return { error: error.message }; }
  return { preset_id: data.id, preset_name: data.name, skill_level: (data as any).skill_level ?? null, updated: false, finalized };
}

async function runSaveAlert(userId: string, args: Record<string, unknown>) {
  const svc = getServiceSupabase();
  const note = typeof args.note === "string" ? args.note : null;
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data: existing } = await svc
    .from("user_presets")
    .select("id,name,learning_data")
    .eq("user_id", userId)
    .eq("active", true)
    .gte("updated_at", sevenDaysAgo)
    .order("updated_at", { ascending: false })
    .limit(5);
  const row = (existing ?? []).find((r: any) => (r.learning_data ?? {})?.source === "leslie") ?? (existing ?? [])[0];
  if (!row) return { ok: false, error: "no_active_preset" };
  const ld = { ...(row.learning_data ?? {}), alert: true, alert_note: note, alert_saved_at: new Date().toISOString() };
  const { error } = await svc.from("user_presets").update({ learning_data: ld }).eq("id", row.id);
  if (error) return { ok: false, error: error.message };
  return { ok: true, preset_id: row.id, preset_name: row.name, message: "Alert uložen. Dám vědět, jakmile přibyde něco vhodného." };
}

/**
 * Applies the user's plan to search results before anything leaves the server:
 * the model and the app get the employer, link and summary only for offers the
 * user may see in full (Premium, or already unlocked today). Fails closed.
 */
async function gateJobs(svc: any, userId: string, found: any[]): Promise<{ cards: any[]; forModel: any[] }> {
  const ids = found.map((j) => j?.id).filter((id) => typeof id === "string");
  if (ids.length === 0) return { cards: [], forModel: [] };
  const { data, error } = await svc.rpc("job_cards_for", { _uid: userId, _ids: ids });
  if (error) { console.error("job_cards_for failed:", error.message); return { cards: [], forModel: [] }; }
  const byId = new Map<string, any>((data ?? []).map((r: any) => [r.job_id, r.card]));
  const cards: any[] = [];
  const forModel: any[] = [];
  for (const j of found) {
    const card = byId.get(j.id);
    if (!card) continue;
    cards.push(card);
    const { url: _u, company_id: _c, benefits: _b, view_count: _v, source_portal: _s, ...visible } = card;
    forModel.push({ ...visible, locked: card.unlocked !== true });
  }
  return { cards, forModel };
}

Deno.serve(aiLimited("chat", corsHeaders, async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) return new Response(JSON.stringify({ error: "missing_key" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const authHeader = req.headers.get("Authorization");
    const supa = getSupabase(authHeader);
    const { data: { user } } = await supa.auth.getUser();
    if (!user) return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const body = await req.json().catch(() => ({}));
    // Only the newest user message is taken from the browser; earlier turns come from stored history.
    const currentText = newestUserMessage(body?.messages);
    const conversationId: string | null = typeof body?.conversation_id === "string" ? body.conversation_id : null;
    const short = (v: unknown) => typeof v === "string" ? v.replace(/[\r\n]+/g, " ").slice(0, 120) : null;
    const ratings = (Array.isArray(body?.ratings) ? body.ratings as Array<Record<string, unknown>> : [])
      .filter((r) => r?.action === "like" || r?.action === "dislike").slice(0, 20)
      .map((r) => ({ action: r.action as "like" | "dislike", title: short(r.title), company: short(r.company), country: short(r.country), category: short(r.category) }));
    if (!currentText) return new Response(JSON.stringify({ error: "messages_required", message: "Zpráva chybí nebo je delší než 4000 znaků." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const svc = getServiceSupabase();

    // Ensure conversation row exists for this user
    let convId = conversationId;
    if (convId) {
      const { data: existing } = await svc.from("leslie_conversations").select("id").eq("id", convId).eq("user_id", user.id).maybeSingle();
      if (!existing) {
        const { data: created, error: cErr } = await svc.from("leslie_conversations").insert({ id: convId, user_id: user.id }).select("id").single();
        if (cErr || !created) convId = null;
      }
    }
    if (!convId) {
      const { data: created } = await svc.from("leslie_conversations").insert({ user_id: user.id }).select("id").single();
      convId = created?.id ?? null;
    }
    if (!convId) return new Response(JSON.stringify({ error: "conversation_failed" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    await svc.from("leslie_chat_history").insert({ user_id: user.id, conversation_id: convId, message_role: "user", message_content: currentText });

    const [{ data: stored }, { data: profile }] = await Promise.all([
      svc.from("leslie_chat_history").select("message_role, message_content")
        .eq("conversation_id", convId).eq("user_id", user.id)
        .order("created_at", { ascending: false }).limit(20),
      svc.from("profiles").select("full_name").eq("user_id", user.id).maybeSingle(),
    ]);
    // Instructions stay fixed; anything about the user travels as a separate data message.
    const facts = userFactsMessage(safeFirstName(profile?.full_name));
    const convo: ChatMessage[] = [
      { role: "system", content: SYSTEM_PROMPT },
      ...(facts ? [facts] : []),
      ...buildHistory([...(stored ?? [])].reverse(), currentText),
    ];

    if (ratings.length > 0) {
      const liked = ratings.filter((r) => r.action === "like");
      const disliked = ratings.filter((r) => r.action === "dislike");
      const fmt = (rs: typeof ratings) => rs.map((r) =>
        `- ${r.title ?? "?"} | ${r.company ?? "?"} | ${r.country ?? "?"} | ${r.category ?? "?"}`
      ).join("\n");
      const ratingsBlock = [
        "[HODNOCENÍ UŽIVATELE z posledních nabídek]",
        liked.length ? `LÍBÍ SE (👍):\n${fmt(liked)}` : "LÍBÍ SE (👍): žádné",
        disliked.length ? `NELÍBÍ SE (👎):\n${fmt(disliked)}` : "NELÍBÍ SE (👎): žádné",
        "",
        "Reaguj podle pravidla pro HODNOCENÍ: jemně shrň vzorec a navrhni další krok. Nevolej znovu search_catalog, pokud uživatel explicitně nepoprosí.",
      ].join("\n");
      convo.push({ role: "user", content: ratingsBlock });
    }

    const collectedJobs: unknown[] = [];
    let presetId: string | null = null;
    let presetName: string | null = null;

    for (let step = 0; step < 5; step++) {
      const budget = await hasBudgetRemaining(getServiceSupabase());
      if (!budget.ok) {
        return new Response(
          JSON.stringify({ reply: BUDGET_BLOCKED_MESSAGE_CS, jobs: [], budget_blocked: true }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 },
        );
      }
      const aiResp = await gatewayFetch(getServiceSupabase(), "https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: "google/gemini-3-flash-preview", messages: convo, tools: TOOLS, tool_choice: "auto" }),
      });
      if (!aiResp.ok) {
        const errText = await aiResp.text().catch(() => "");
        console.error("AI gateway error", aiResp.status, errText.slice(0, 300));
        const status = aiResp.status === 429 ? 429 : aiResp.status === 402 ? 402 : 500;
        const code = status === 429 ? "rate_limited" : status === 402 ? "payment_required" : "ai_error";
        return new Response(JSON.stringify({ error: code }), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const data = await aiResp.json();
      await logAiCall(getServiceSupabase(), {
        function_name: "chat-leslie",
        model: "google/gemini-3-flash-preview",
        usage: data?.usage ?? null,
      });
      const msg = data?.choices?.[0]?.message;
      const toolCalls = msg?.tool_calls;

      if (Array.isArray(toolCalls) && toolCalls.length > 0) {
        convo.push({ role: "assistant", content: msg.content ?? "", tool_calls: toolCalls });
        for (const tc of toolCalls) {
          let parsed: Record<string, unknown> = {};
          try { parsed = JSON.parse(tc.function?.arguments ?? "{}"); } catch { /* */ }
          let result: unknown;
          if (tc.function?.name === "search_catalog") {
            const r = await runSearch(parsed, user.id);
            if (Array.isArray(r.jobs)) {
              const gated = await gateJobs(svc, user.id, r.jobs);
              r.jobs = gated.forModel;
              collectedJobs.push(...gated.cards);
            }
            result = r;
          } else if (tc.function?.name === "create_preset") {
            const r = await runCreatePreset(user.id, parsed, convId);
            if (r.preset_id) { presetId = r.preset_id; presetName = r.preset_name ?? null; }
            result = r;
          } else if (tc.function?.name === "save_alert") {
            result = await runSaveAlert(user.id, parsed);
          } else {
            result = { error: "unknown_tool" };
          }
          convo.push({ role: "tool", tool_call_id: tc.id, name: tc.function?.name, content: JSON.stringify(result) });
        }
        continue;
      }

      const reply: string = msg?.content ?? "";
      // Dedupe jobs by id, keep first 5
      const seen = new Set<string>();
      const jobs = collectedJobs.filter((j) => {
        const id = (j as { job_id?: string })?.job_id;
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
      }).slice(0, 5);

      await svc.from("leslie_chat_history").insert({
        user_id: user.id,
        conversation_id: convId,
        message_role: "assistant",
        message_content: reply,
        preset_id: presetId,
        // Only catalogue ids are stored; the app loads each card again by the user's plan.
        metadata: { jobs: jobs.map((j) => ({ job_id: (j as { job_id: string }).job_id })), preset_name: presetName },
      });

      return new Response(JSON.stringify({ reply, jobs, preset_id: presetId, preset_name: presetName, conversation_id: convId }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ reply: "Něco se zaseklo, zkus to prosím znovu.", jobs: [] }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e) {
    const gatewayResponse = gatewayErrorResponse(e, corsHeaders);
    if (gatewayResponse) return gatewayResponse;
    const msg = e instanceof Error ? e.message : String(e);
    console.error("chat-leslie error:", msg);
    return new Response(JSON.stringify({ error: msg }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
}));