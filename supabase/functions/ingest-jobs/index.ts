import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { arbeitnowCountry } from "./arbeitnowCountry.ts";
import { requireSystemOrAdmin } from "../_shared/auth.ts";
import { safeFetch } from "../_shared/safeFetch.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const TIER_INTERVAL_MS: Record<number, number> = {
  1: 60 * 60 * 1000,
  2: 4 * 60 * 60 * 1000,
  3: 24 * 60 * 60 * 1000,
};

type SourceType =
  | "portal_api"
  | "ats_greenhouse"
  | "ats_lever"
  | "ats_smartrecruiters"
  | "ats_smartrecruiters_employer"
  | "ats_workday"
  | "ats_personio"
  | "ats_personio_employer"
  | "ats_workable"
  | "ats_recruitee"
  | "ats_ashby"
  | "ats_teamtailor"
  | "rss_feed"
  | "arbeitnow"
  | "nav_no_feed";

interface JobSource {
  id: string;
  name: string;
  source_type: SourceType;
  tier: number;
  config: Record<string, any>;
  country: string | null;
  sector: string | null;
  last_run_at: string | null;
  // Set when this "source" originates from public.employer_sources rather
  // than public.job_sources. Drives where last_run_at gets written back.
  _origin_table?: "job_sources" | "employer_sources";
}

interface NormalizedJob extends Record<string, unknown> {
  external_id: string | null;
  source_portal: string;
  source_id: string | null;
  title: string;
  company: string | null;
  description: string | null;
  location: string | null;
  country: string | null;
  url: string;
  job_type: string | null;
  salary_min: number | null;
  salary_max: number | null;
  currency: string | null;
  salary?: string | null;
  additional_locations?: string[];
  posted_at: string | null;
  raw_data: Record<string, unknown>;
  fetched_at: string;
}

const nowIso = () => new Date().toISOString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function stripHtml(html: string | null | undefined): string | null {
  if (!html) return null;
  // Decode entities FIRST so double-encoded content (e.g. Greenhouse returns
  // `&lt;p&gt;...`) is properly stripped of its tags afterwards.
  const decoded = String(html)
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  return decoded
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim() || null;
}

const SALARY_PATTERNS: RegExp[] = [
  /\$\s?\d{1,3}(?:,\d{3})*(?:\.\d+)?\s?(?:-|–|to)\s?\$?\s?\d{1,3}(?:,\d{3})*(?:\.\d+)?/i,
  /€\s?\d{1,3}(?:[.,]\d{3})*\s?(?:-|–|to)\s?€?\s?\d{1,3}(?:[.,]\d{3})*/i,
  /\d{2,3}(?:[.,]\d{3})*\s?(?:-|–|to)\s?\d{2,3}(?:[.,]\d{3})*\s?(?:CZK|Kč|kč)/i,
  /(?:NOK|kr)\s?\d{2,3}(?:[.,]?\d{3})*\s?(?:-|–|to)\s?(?:NOK|kr)?\s?\d{2,3}(?:[.,]?\d{3})*/i,
  /£\s?\d{1,3}(?:,\d{3})*\s?(?:-|–|to)\s?£?\s?\d{1,3}(?:,\d{3})*/i,
  /\d{2,3}(?:[.,]\d{3})*\s?(?:-|–|to)\s?\d{2,3}(?:[.,]\d{3})*\s?(?:EUR|euros?)\s*(?:\/|per)?\s*(?:month|měsíc|year|rok|hour|hodina)?/i,
];

function extractSalary(...sources: (string | null | undefined)[]): string | null {
  for (const src of sources) {
    if (!src) continue;
    const text = String(src);
    for (const re of SALARY_PATTERNS) {
      const m = text.match(re);
      if (m) return m[0].trim();
    }
  }
  return null;
}

/**
 * Detect if a location string spans multiple cities/countries.
 * Returns { country, additional } where country = "Multiple" if multi-location.
 */
function parseMultiLocation(location: string | null, defaultCountry: string | null):
  { country: string | null; additional: string[] } {
  if (!location) return { country: defaultCountry, additional: [] };

  // Strong multi-country separators only — comma is NOT one (it usually means city,region).
  const strongSep = /\s*(?:;|\/|&|\bor\b|\band\b)\s*/i;
  const strongParts = location.split(strongSep).map((p) => p.trim()).filter(Boolean);
  if (strongParts.length > 1) {
    return { country: "Multiple", additional: strongParts };
  }

  // Comma-split for city/region detection.
  const commaParts = location.split(/\s*,\s*/).map((p) => p.trim()).filter(Boolean);
  if (commaParts.length <= 1) {
    return { country: defaultCountry, additional: [] };
  }

  // 3+ comma parts → likely a cross-country list.
  if (commaParts.length >= 3) {
    return { country: "Multiple", additional: commaParts };
  }

  // 2 parts → check if second part is a known region (Bundesland / län / kraj / etc.)
  const REGION_NAMES = new Set([
    // German Bundesländer + regions
    "bayern","sachsen","mecklenburg","mecklenburg-vorpommern","thüringen","thuringen",
    "niedersachsen","schleswig-holstein","nordrhein-westfalen","baden-württemberg","baden-wurttemberg",
    "rheinland-pfalz","hessen","brandenburg","sachsen-anhalt","berlin","hamburg","bremen","saarland",
    "ostfriesland","württemberg","wurttemberg","mittelfranken","oberfranken","unterfranken","oberpfalz",
    "schwaben","oberbayern","niederbayern","westfalen","franken",
    // Swedish län (common)
    "stockholms län","skåne län","västra götalands län","uppsala län","östergötlands län",
    "jönköpings län","kronobergs län","kalmar län","gotlands län","blekinge län","hallands län",
    "värmlands län","örebro län","västmanlands län","dalarnas län","gävleborgs län","västernorrlands län",
    "jämtlands län","västerbottens län","norrbottens län","södermanlands län",
  ]);
  const REGION_SUFFIXES = /\b(län|kreis|kraj|voivodeship|county|region|province|state|landkreis)\b/i;
  const second = commaParts[1].toLowerCase();
  if (REGION_NAMES.has(second) || REGION_SUFFIXES.test(commaParts[1])) {
    return { country: defaultCountry, additional: commaParts };
  }

  // Two distinct comma parts that don't look like city,region → treat as multi.
  return { country: "Multiple", additional: commaParts };
}

async function getExistingUrls(
  supabase: SupabaseClient<any>,
  urls: string[],
): Promise<Set<string>> {
  const out = new Set<string>();
  if (urls.length === 0) return out;
  const CHUNK = 200;
  for (let i = 0; i < urls.length; i += CHUNK) {
    const slice = urls.slice(i, i + CHUNK);
    const { data } = await supabase
      .from("public_jobs")
      .select("url")
      .in("url", slice);
    for (const r of (data ?? []) as any[]) {
      if (r?.url) out.add(String(r.url));
    }
  }
  return out;
}

function getByPath(obj: any, path: string): any {
  if (!path) return undefined;
  return path.split(".").reduce((acc, k) => (acc == null ? acc : acc[k]), obj);
}

async function fetchJson(url: string, init?: RequestInit) {
  const res = await fetch(url, {
    ...init,
    headers: { Accept: "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return res.json();
}

async function fetchText(url: string, init?: RequestInit) {
  const res = await safeFetch(url, init);
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return res.text();
}

async function adapterGreenhouse(s: JobSource): Promise<NormalizedJob[]> {
  const company = String(s.config.company ?? "");
  if (!company) throw new Error("greenhouse: missing config.company");
  const data = await fetchJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(company)}/jobs`);
  const items: any[] = Array.isArray(data?.jobs) ? data.jobs : [];
  return items.filter((it) => it?.title && it?.id != null).map((it) => {
    const id = String(it.id);
    const absolute = typeof it.absolute_url === "string" ? it.absolute_url : "";
    // Some companies (Stripe, etc.) return a search/listing URL in absolute_url that
    // doesn't deep-link to the actual job. Detect that and fall back to the canonical
    // Greenhouse-hosted board URL which always deep-links.
    const looksBroken =
      !absolute ||
      /\/jobs\/search\b/i.test(absolute) ||
      (!absolute.includes(id) && !/job-boards\.greenhouse\.io|boards\.greenhouse\.io/.test(absolute));
    const url = looksBroken
      ? `https://job-boards.greenhouse.io/${encodeURIComponent(company)}/jobs/${id}`
      : absolute;
    return {
      external_id: id,
      source_portal: `greenhouse:${company}`,
      source_id: s.id,
      title: String(it.title),
      company: s.name,
      description: null,
      location: it.location?.name ?? null,
      country: s.country,
      url,
      job_type: null, salary_min: null, salary_max: null, currency: null,
      posted_at: it.updated_at ?? null,
      raw_data: {},
      fetched_at: nowIso(),
    };
  });
}

async function adapterLever(s: JobSource): Promise<NormalizedJob[]> {
  const company = String(s.config.company ?? "");
  if (!company) throw new Error("lever: missing config.company");
  const data = await fetchJson(`https://api.lever.co/v0/postings/${encodeURIComponent(company)}?mode=json`);
  const items: any[] = Array.isArray(data) ? data : [];
  return items.filter((it) => it?.text && it?.hostedUrl).map((it) => ({
    external_id: it.id ? String(it.id) : null,
    source_portal: `lever:${company}`,
    source_id: s.id,
    title: String(it.text),
    company: s.name,
    description: it.descriptionPlain ?? stripHtml(it.descriptionHtml ?? it.description ?? null),
    location: it.categories?.location ?? null,
    country: s.country,
    url: String(it.hostedUrl),
    job_type: null, salary_min: null, salary_max: null, currency: null,
    posted_at: it.createdAt ? new Date(it.createdAt).toISOString() : null,
    raw_data: {
      department: it.categories?.department ?? null,
      commitment: it.categories?.commitment ?? null,
    },
    fetched_at: nowIso(),
  }));
}

async function adapterSmartRecruiters(s: JobSource): Promise<NormalizedJob[]> {
  const company = String(s.config.company ?? "");
  if (!company) throw new Error("smartrecruiters: missing config.company");
  const data = await fetchJson(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company)}/postings`);
  const items: any[] = Array.isArray(data?.content) ? data.content : [];
  return items.filter((it) => it?.name && it?.id).map((it) => ({
    external_id: String(it.id),
    source_portal: `smartrecruiters:${company}`,
    source_id: s.id,
    title: String(it.name),
    company: s.name,
    description: null,
    location: it.location?.city ?? null,
    country: s.country ?? it.location?.country ?? null,
    url: `https://jobs.smartrecruiters.com/${company}/${it.id}`,
    job_type: null, salary_min: null, salary_max: null, currency: null,
    posted_at: it.releasedDate ?? null,
    raw_data: {},
    fetched_at: nowIso(),
  }));
}

async function adapterWorkday(s: JobSource): Promise<NormalizedJob[]> {
  const tenant = String(s.config.tenant ?? "");
  const wd = String(s.config.wd ?? "").replace(/^wd/i, "");
  const site = String(s.config.site ?? "");
  if (!tenant || !wd || !site) throw new Error("workday: missing tenant/wd/site");
  const url = `https://${tenant}.wd${wd}.myworkdayjobs.com/wday/cxs/${tenant}/${site}/jobs`;

  const LIMIT = 20;
  const MAX_PAGES = 10;
  const all: any[] = [];
  let total = Infinity;
  let logged = false;
  for (let page = 0; page < MAX_PAGES; page++) {
    const offset = page * LIMIT;
    if (offset >= total) break;
    let data: any;
    try {
      data = await fetchJson(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": "Mozilla/5.0 (compatible; LeslieBot/1.0; +https://leslie.app)",
        },
        body: JSON.stringify({ appliedFacets: {}, limit: LIMIT, offset, searchText: "" }),
      });
    } catch (e) {
      console.warn(`[workday:${tenant}] page ${page} (offset ${offset}) failed:`, e instanceof Error ? e.message : String(e));
      break;
    }
    const items: any[] = Array.isArray(data?.jobPostings) ? data.jobPostings : [];
    if (!logged && items[0]) {
      console.log(`[workday:${tenant}] first posting JSON:`, JSON.stringify(items[0]));
      logged = true;
    }
    total = Number(data?.total ?? items.length);
    if (items.length === 0) break;
    all.push(...items);
    if (all.length >= total) break;
  }
  console.log(`[workday:${tenant}] fetched ${all.length}/${total === Infinity ? "?" : total} jobs from ${site}`);
  return all.filter((it) => it?.title && it?.externalPath).map((it) => {
    // Workday detail pages are HTML and fragile — expand what list endpoint gives us.
    const bullets = Array.isArray(it.bulletFields) ? it.bulletFields : [];
    const summary = bullets.slice(1).join(" • ");
    return {
      external_id: bullets[0] ?? it.externalPath ?? null,
      source_portal: `workday:${tenant}`,
      // employer_sources rows aren't in job_sources, so don't tag them with an
      // FK to a row that doesn't exist.
      source_id: s._origin_table === "employer_sources" ? null : s.id,
      title: String(it.title),
      company: s.name,
      description: summary || it.jobPostingInfo?.summary || null,
      location: it.locationsText ?? null,
      // Multi-national Workday tenants list jobs from many countries. Do NOT
      // copy the employer HQ country onto every posting — that mis-tags e.g.
      // an Equinor job in Brooklyn as Norway. Leave country=null at ingest
      // and let archiles-enrich resolve it from `location` (with the employer
      // HQ as a low-confidence last-resort fallback stored in raw_data).
      country: null,
      url: `https://${tenant}.wd${wd}.myworkdayjobs.com${it.externalPath}`,
      job_type: null, salary_min: null, salary_max: null, currency: null,
      // Workday's list endpoint returns human-readable strings ("Posted Yesterday")
      // for postedOn, not real timestamps — store the label in raw_data instead.
      posted_at: null,
      raw_data: {
        workday_limited_data: true,
        bullet_fields: bullets,
        job_posting_info: it.jobPostingInfo ?? null,
        sector: s.sector ?? null,
        posted_on_label: it.postedOn ?? null,
        // Last-resort fallback used by archiles-enrich when AI can't resolve
        // the country from the location string.
        employer_source_country: s.country ?? null,
      },
      fetched_at: nowIso(),
    };
  });
}

async function adapterSmartRecruitersEmployer(s: JobSource): Promise<NormalizedJob[]> {
  const company = String(s.config.company ?? "");
  if (!company) throw new Error("smartrecruiters_employer: missing config.company");

  const LIMIT = 100;
  const MAX_PAGES = 10;
  const all: any[] = [];
  let total = Infinity;
  let logged = false;
  for (let page = 0; page < MAX_PAGES; page++) {
    const offset = page * LIMIT;
    if (offset >= total) break;
    let data: any;
    try {
      data = await fetchJson(
        `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company)}/postings?limit=${LIMIT}&offset=${offset}`,
      );
    } catch (e) {
      console.warn(`[smartrecruiters:${company}] page ${page} (offset ${offset}) failed:`, e instanceof Error ? e.message : String(e));
      break;
    }
    const items: any[] = Array.isArray(data?.content) ? data.content : [];
    if (!logged && items[0]) {
      console.log(`[smartrecruiters:${company}] first posting JSON:`, JSON.stringify(items[0]));
      logged = true;
    }
    total = Number(data?.totalFound ?? items.length);
    if (items.length === 0) break;
    all.push(...items);
    if (all.length >= total) break;
  }
  console.log(`[smartrecruiters:${company}] fetched ${all.length}/${total === Infinity ? "?" : total} jobs`);

  return all
    .filter((it) => it?.name && (it?.ref || it?.id))
    .map((it) => {
      const city = it?.location?.city ?? null;
      const country = it?.location?.country ?? null;
      const loc = [city, country].filter(Boolean).join(", ") || (it?.location?.remote ? "Remote" : null);
      const url = it?.ref || `https://jobs.smartrecruiters.com/${company}/${it.id}`;
      return {
        external_id: it.id ? String(it.id) : null,
        source_portal: `smartrecruiters:${company}`,
        // employer_sources rows aren't in job_sources — skip the FK.
        source_id: s._origin_table === "employer_sources" ? null : s.id,
        title: String(it.name),
        company: s.name,
        description: null,
        location: loc,
        // SmartRecruiters gives country per posting — trust it, not the
        // employer HQ. Keep HQ as a low-confidence fallback in raw_data.
        country: country || null,
        url: String(url),
        job_type: null, salary_min: null, salary_max: null, currency: null,
        posted_at: it.releasedDate ?? null,
        raw_data: {
          sector: s.sector ?? null,
          sr_function: it?.function?.label ?? null,
          sr_remote: it?.location?.remote ?? null,
          sr_region: it?.location?.region ?? null,
          display_category: it?.function?.label ?? null,
          employer_source_country: s.country ?? null,
        },
        fetched_at: nowIso(),
      };
    });
}

async function adapterPersonio(s: JobSource): Promise<NormalizedJob[]> {
  const company = String(s.config.company ?? "");
  if (!company) throw new Error("personio: missing config.company");
  const xml = await fetchText(`https://${company}.jobs.personio.com/xml`);
  const positions = [...xml.matchAll(/<position[\s\S]*?<\/position>/g)].map((m) => m[0]);
  const get = (block: string, tag: string) => {
    const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`));
    if (!m) return null;
    return m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
  };
  return positions.map((p) => {
    const id = get(p, "id");
    const url = id ? `https://${company}.jobs.personio.com/job/${id}` : "";
    return {
      external_id: id,
      source_portal: `personio:${company}`,
      source_id: s.id,
      title: get(p, "name") ?? "",
      company: s.name,
      description: get(p, "jobDescriptions"),
      location: get(p, "office"),
      country: s.country,
      url,
      job_type: null, salary_min: null, salary_max: null, currency: null,
      posted_at: get(p, "createdAt"),
      raw_data: {},
      fetched_at: nowIso(),
    } as NormalizedJob;
  }).filter((j) => j.title && j.url);
}

export async function adapterRssFeed(s: JobSource): Promise<NormalizedJob[]> {
  const url = String(s.config.url ?? "");
  if (!url) throw new Error("rss_feed: missing config.url");
  const xml = await fetchText(url);
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
  const get = (block: string, tag: string) => {
    const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`));
    if (!m) return null;
    return m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
  };
  return items.map((it) => {
    const link = get(it, "link") ?? "";
    return {
      external_id: get(it, "guid") ?? link,
      source_portal: `rss:${s.name}`,
      source_id: s.id,
      title: get(it, "title") ?? "",
      company: s.name,
      description: get(it, "description"),
      location: null,
      country: s.country,
      url: link,
      job_type: null, salary_min: null, salary_max: null, currency: null,
      posted_at: get(it, "pubDate"),
      raw_data: {},
      fetched_at: nowIso(),
    } as NormalizedJob;
  }).filter((j) => j.title && j.url);
}

/**
 * Workable — public board API, no auth.
 * GET https://apply.workable.com/api/v3/accounts/{account}/jobs
 * Cursor pagination via `paging.next` (URL) when present. Cap 10 pages.
 */
async function adapterWorkable(s: JobSource): Promise<NormalizedJob[]> {
  const account = String(s.config.account ?? "");
  if (!account) throw new Error("workable: missing config.account");
  const MAX_PAGES = 10;
  // The v3 endpoint is a POST (returns results[] + nextPage cursor token).
  const endpoint = `https://apply.workable.com/api/v3/accounts/${encodeURIComponent(account)}/jobs`;
  const all: any[] = [];
  let logged = false;
  let token: string | null = null;
  let page = 0;
  for (; page < MAX_PAGES; page++) {
    const body = JSON.stringify(token ? { token } : {});
    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body,
      });
    } catch (e) {
      console.warn(`[workable:${account}] page ${page} fetch error:`, e instanceof Error ? e.message : String(e));
      break;
    }
    if (!res.ok) {
      console.warn(`[workable:${account}] page ${page} HTTP ${res.status}`);
      break;
    }
    const data: any = await res.json();
    const items: any[] = Array.isArray(data?.results) ? data.results
      : Array.isArray(data?.jobs) ? data.jobs : [];
    if (!logged && items[0]) {
      console.log(`[workable:${account}] first posting JSON:`, JSON.stringify(items[0]));
      logged = true;
    }
    if (items.length === 0) break;
    all.push(...items);
    token = typeof data?.nextPage === "string" && data.nextPage ? data.nextPage : null;
    if (!token) { page++; break; }
  }
  console.log(`[workable:${account}] fetched ${all.length} jobs across ${page} page(s)`);

  return all
    .filter((it) => it?.title && (it?.shortcode || it?.url || it?.id))
    .map((it) => {
      const city = it?.location?.city ?? null;
      const country = it?.location?.country ?? it?.location?.country_code ?? null;
      const loc = [city, country].filter(Boolean).join(", ") || (it?.location?.remote ? "Remote" : null);
      const url = String(it?.url || (it?.shortcode ? `https://apply.workable.com/${account}/j/${it.shortcode}/` : ""));
      return {
        external_id: it.shortcode ? String(it.shortcode) : (it.id ? String(it.id) : null),
        source_portal: `workable:${account}`,
        source_id: s._origin_table === "employer_sources" ? null : s.id,
        title: String(it.title),
        company: s.name,
        description: null,
        location: loc,
        country: country || null,
        url,
        job_type: it?.employment_type ?? null,
        salary_min: null, salary_max: null, currency: null,
        posted_at: it?.published_on ?? it?.created_at ?? null,
        raw_data: {
          sector: s.sector ?? null,
          department: it?.department ?? null,
          display_category: it?.department ?? null,
          wk_remote: it?.location?.remote ?? null,
          employer_source_country: s.country ?? null,
        },
        fetched_at: nowIso(),
      } as NormalizedJob;
    });
}

/**
 * Recruitee — public offers feed, no auth.
 * GET https://{company}.recruitee.com/api/offers/
 */
async function adapterRecruitee(s: JobSource): Promise<NormalizedJob[]> {
  const company = String(s.config.company ?? "");
  if (!company) throw new Error("recruitee: missing config.company");
  let data: any;
  try {
    data = await fetchJson(`https://${encodeURIComponent(company)}.recruitee.com/api/offers/`);
  } catch (e) {
    console.warn(`[recruitee:${company}] fetch failed:`, e instanceof Error ? e.message : String(e));
    return [];
  }
  const items: any[] = Array.isArray(data?.offers) ? data.offers : [];
  if (items[0]) console.log(`[recruitee:${company}] first posting JSON:`, JSON.stringify(items[0]));
  console.log(`[recruitee:${company}] fetched ${items.length} offers`);

  return items
    .filter((o) => o?.title && (o?.careers_url || o?.careers_apply_url || o?.id))
    .map((o) => {
      const country = o?.country_code ?? o?.country ?? null;
      const loc = o?.location || [o?.city, country].filter(Boolean).join(", ") || null;
      const url = String(o?.careers_url || o?.careers_apply_url || "");
      return {
        external_id: o?.id != null ? String(o.id) : (o?.slug ?? null),
        source_portal: `recruitee:${company}`,
        source_id: s._origin_table === "employer_sources" ? null : s.id,
        title: String(o.title),
        company: s.name,
        description: stripHtml(o?.description ?? null),
        location: loc ? String(loc) : null,
        country: country || null,
        url,
        job_type: o?.employment_type_code ?? o?.employment_type ?? null,
        salary_min: null, salary_max: null, currency: null,
        posted_at: o?.published_at ?? o?.created_at ?? null,
        raw_data: {
          sector: s.sector ?? null,
          department: o?.department ?? null,
          display_category: o?.department ?? null,
          rc_remote: o?.remote ?? null,
          employer_source_country: s.country ?? null,
        },
        fetched_at: nowIso(),
      } as NormalizedJob;
    });
}

/**
 * Personio (employer-level via employer_sources) — XML feed.
 * GET https://{company}.jobs.personio.com/xml?language=en
 * Mirrors adapterPersonio but sets country=null so Archiles normalizes from `office`.
 */
async function adapterPersonioEmployer(s: JobSource): Promise<NormalizedJob[]> {
  const company = String(s.config.company ?? "");
  if (!company) throw new Error("personio_employer: missing config.company");
  const xml = await fetchText(`https://${company}.jobs.personio.com/xml?language=en`);
  const positions = [...xml.matchAll(/<position[\s\S]*?<\/position>/g)].map((m) => m[0]);
  const get = (block: string, tag: string) => {
    const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`));
    if (!m) return null;
    return m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
  };
  if (positions[0]) console.log(`[personio:${company}] first posting JSON:`, JSON.stringify({
    id: get(positions[0], "id"),
    name: get(positions[0], "name"),
    office: get(positions[0], "office"),
    recruitingCategory: get(positions[0], "recruitingCategory"),
    createdAt: get(positions[0], "createdAt"),
  }));
  console.log(`[personio:${company}] fetched ${positions.length} positions`);

  return positions.map((p) => {
    const id = get(p, "id");
    const url = id ? `https://${company}.jobs.personio.com/job/${id}` : "";
    return {
      external_id: id,
      source_portal: `personio:${company}`,
      source_id: s._origin_table === "employer_sources" ? null : s.id,
      title: get(p, "name") ?? "",
      company: s.name,
      description: stripHtml(get(p, "jobDescriptions")),
      location: get(p, "office"),
      country: null, // Archiles resolves from office text
      url,
      job_type: get(p, "schedule"),
      salary_min: null, salary_max: null, currency: null,
      posted_at: get(p, "createdAt"),
      raw_data: {
        sector: s.sector ?? null,
        department: get(p, "department"),
        display_category: get(p, "recruitingCategory"),
        recruitingCategory: get(p, "recruitingCategory"),
        employer_source_country: s.country ?? null,
      },
      fetched_at: nowIso(),
    } as NormalizedJob;
  }).filter((j) => j.title && j.url);
}

/**
 * Ashby — public job board API, no auth.
 * GET https://api.ashbyhq.com/posting-api/job-board/{slug}?includeCompensation=true
 */
async function adapterAshby(s: JobSource): Promise<NormalizedJob[]> {
  const slug = String(s.config.jobBoardName ?? s.config.slug ?? "");
  if (!slug) throw new Error("ashby: missing config.jobBoardName");
  let data: any;
  try {
    data = await fetchJson(
      `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`,
    );
  } catch (e) {
    console.warn(`[ashby:${slug}] fetch failed:`, e instanceof Error ? e.message : String(e));
    return [];
  }
  const items: any[] = Array.isArray(data?.jobs) ? data.jobs : [];
  if (items[0]) console.log(`[ashby:${slug}] first posting JSON:`, JSON.stringify(items[0]));
  console.log(`[ashby:${slug}] fetched ${items.length} jobs`);

  return items
    .filter((j) => j?.title && (j?.jobUrl || j?.applicationUrl || j?.id))
    .map((j) => {
      const loc = j?.location || (j?.isRemote ? "Remote" : null);
      const url = String(j?.jobUrl || j?.applicationUrl || "");
      // Compensation: pick first tier summary if present.
      let salary: string | null = null;
      const tiers = Array.isArray(j?.compensation?.compensationTierSummary)
        ? j.compensation.compensationTierSummary
        : (j?.compensation?.compensationTierSummary
            ? [j.compensation.compensationTierSummary]
            : []);
      if (tiers.length > 0 && typeof tiers[0] === "string") salary = tiers[0];
      return {
        external_id: j?.id ? String(j.id) : null,
        source_portal: `ashby:${slug}`,
        source_id: s._origin_table === "employer_sources" ? null : s.id,
        title: String(j.title),
        company: s.name,
        description: stripHtml(j?.descriptionHtml ?? j?.descriptionPlain ?? null),
        location: loc ? String(loc) : null,
        country: null, // Archiles resolves
        url,
        job_type: j?.employmentType ?? null,
        salary_min: null, salary_max: null, currency: null,
        salary,
        posted_at: j?.publishedAt ?? null,
        raw_data: {
          sector: s.sector ?? null,
          department: j?.department ?? null,
          display_category: j?.department ?? null,
          team: j?.team ?? null,
          isRemote: j?.isRemote ?? null,
          employer_source_country: s.country ?? null,
        },
        fetched_at: nowIso(),
      } as NormalizedJob;
    });
}

/**
 * Arbeitsagentur (DE) — jobsuche-service pc/v6/jobs (v4 search was retired Aug 2026).
 * v6 fields: ergebnisliste[], stellenangebotsTitel, firma, referenznummer,
 * stellenlokationen[0].adresse.ort, gehaltsspanneVon/Bis + verguetungsangabe,
 * datumErsteVeroeffentlichung, arbeitszeit*, vertragsdauer, hauptberuf.
 * Defensive: jobs missing title/refnr are logged and skipped, never crash the run.
 */
async function adapterArbeitsagenturV6(s: JobSource): Promise<NormalizedJob[]> {
  let url = String(s.config.url ?? "").replace(/\/pc\/v\d+\/jobs/i, "/pc/v6/jobs");
  if (!/\/pc\/v6\/jobs/i.test(url)) url = "https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v6/jobs?size=100";
  const headers: Record<string, string> = {
    "X-API-Key": "jobboerse-jobsuche",
    "User-Agent": "Mozilla/5.0 (compatible; LeslieBot/1.0; +https://leslie.app)",
    Accept: "application/json",
    ...(s.config.headers ?? {}),
  };
  const data = await fetchJson(url, { headers });
  const items: any[] = Array.isArray(data?.ergebnisliste) ? data.ergebnisliste : [];
  if (!Array.isArray(data?.ergebnisliste)) console.warn(`[arbeitsagentur] response has no ergebnisliste; keys=${Object.keys(data ?? {}).join(",")}`);
  const skipped: Record<string, number> = {};
  const out: NormalizedJob[] = [];
  for (const it of items) {
    const title = it?.stellenangebotsTitel;
    const ref = it?.referenznummer;
    if (!title) { skipped.missing_title = (skipped.missing_title ?? 0) + 1; continue; }
    if (!ref) { skipped.missing_referenznummer = (skipped.missing_referenznummer ?? 0) + 1; continue; }
    const addr = it?.stellenlokationen?.[0]?.adresse ?? null;
    if (!addr?.ort) skipped.missing_location_kept = (skipped.missing_location_kept ?? 0) + 1;
    const smin = typeof it?.gehaltsspanneVon === "number" ? it.gehaltsspanneVon : null;
    const smax = typeof it?.gehaltsspanneBis === "number" ? it.gehaltsspanneBis : null;
    const period = it?.verguetungsangabe === "STUNDENLOHN" ? "hour" : it?.verguetungsangabe && it.verguetungsangabe !== "KEINE_ANGABEN" ? String(it.verguetungsangabe).toLowerCase() : null;
    const jobType = it?.arbeitszeitVollzeit ? "full_time" : (it?.arbeitszeitTeilzeitVormittag || it?.arbeitszeitTeilzeitNachmittag || it?.arbeitszeitTeilzeitAbend || it?.arbeitszeitTeilzeitFlexibel) ? "part_time" : null;
    const posted = it?.datumErsteVeroeffentlichung ?? it?.veroeffentlichungszeitraum?.von ?? null;
    const salary = smin != null || smax != null
      ? `${smin ?? ""}${smax != null && smax !== smin ? `–${smax}` : ""} EUR${period === "hour" ? "/h" : ""}`
      : null;
    out.push({
      external_id: String(ref),
      source_portal: `portal:${s.name}`,
      source_id: s.id,
      title: String(title),
      company: it?.firma ? String(it.firma) : s.name,
      description: null,
      location: addr?.ort ? String(addr.ort) : null,
      country: s.country,
      url: `https://www.arbeitsagentur.de/jobsuche/jobdetail/${encodeURIComponent(String(ref))}`,
      job_type: jobType,
      salary_min: smin, salary_max: smax, currency: smin != null || smax != null ? "EUR" : null,
      salary,
      posted_at: posted ? new Date(posted).toISOString() : null,
      raw_data: {
        api_version: "v6",
        plz: addr?.plz ?? null, region: addr?.region ?? null,
        lat: it?.stellenlokationen?.[0]?.breite ?? null, lon: it?.stellenlokationen?.[0]?.laenge ?? null,
        salary_period: period, vertragsdauer: it?.vertragsdauer ?? null,
        hauptberuf: it?.hauptberuf ?? null, eintrittsdatum: it?.eintrittszeitraum?.von ?? null,
        stellenangebotsart: it?.stellenangebotsart ?? null,
      },
      fetched_at: nowIso(),
    } as NormalizedJob);
  }
  if (Object.keys(skipped).length) console.warn(`[arbeitsagentur] mapping notes: ${JSON.stringify(skipped)}`);
  return out;
}

async function adapterPortalApi(s: JobSource): Promise<NormalizedJob[]> {
  const url = String(s.config.url ?? "");
  if (!url) throw new Error("portal_api: missing config.url");
  if (/arbeitsagentur\.de/i.test(url)) return adapterArbeitsagenturV6(s);
  if (s.config.token_required && !s.config.token) {
    throw new Error("portal_api: token_required but no config.token set");
  }
  const headers: Record<string, string> = {
    "User-Agent": "Mozilla/5.0 (compatible; LeslieBot/1.0; +https://leslie.app)",
    ...(s.config.headers ?? {}),
  };
  if (s.config.token) headers["Authorization"] = `Bearer ${s.config.token}`;
  const data = await fetchJson(url, { headers });

  const path = String(s.config.json_path ?? s.config.items_path ?? "");
  let items: any[] = [];
  const candidate = path ? getByPath(data, path) : data;
  if (Array.isArray(candidate)) items = candidate;
  else if (Array.isArray(data)) items = data;
  else if (Array.isArray(data?.content)) items = data.content;
  else if (Array.isArray(data?.items)) items = data.items;
  else if (Array.isArray(data?.jobs)) items = data.jobs;

  const fm = (s.config.field_map ?? {}) as Record<string, string>;
  const urlTemplate = typeof s.config.url_template === "string" ? s.config.url_template : null;
  const companyField = fm.company ? String(fm.company) : null;
  const portal = `portal:${s.name}`;
  return items.map((it) => {
    const title = (fm.title ? getByPath(it, fm.title) : it.title) ?? "";
    let u = (fm.url ? getByPath(it, fm.url) : it.url) ?? "";
    if ((!u || String(u).trim() === "") && urlTemplate) {
      u = urlTemplate.replace(/\{([\w.]+)\}/g, (_m, k) => {
        const v = getByPath(it, k);
        return v != null ? String(v) : "";
      });
    }
    const location = fm.location ? getByPath(it, fm.location) : null;
    const ext = (fm.id ? getByPath(it, fm.id) : it.id ?? null);
    const company = companyField ? getByPath(it, companyField) : null;
    return {
      external_id: ext != null ? String(ext) : (u || null),
      source_portal: portal,
      source_id: s.id,
      title: String(title),
      company: company ? String(company) : s.name,
      description: null,
      location: location ? String(location) : null,
      country: s.country,
      url: String(u),
      job_type: null, salary_min: null, salary_max: null, currency: null,
      posted_at: null,
      raw_data: {},
      fetched_at: nowIso(),
    } as NormalizedJob;
  }).filter((j) => j.title && j.url);
}

/**
 * Teamtailor — public JSON Feed at https://{company}.teamtailor.com/jobs.json
 * (de-facto ATS for many Nordic SMBs). No auth.
 */
async function adapterTeamtailor(s: JobSource): Promise<NormalizedJob[]> {
  const company = String(s.config.company ?? "");
  if (!company) throw new Error("teamtailor: missing config.company");
  let data: any;
  try {
    data = await fetchJson(`https://${encodeURIComponent(company)}.teamtailor.com/jobs.json`);
  } catch (e) {
    console.warn(`[teamtailor:${company}] fetch failed:`, e instanceof Error ? e.message : String(e));
    return [];
  }
  const items: any[] = Array.isArray(data?.items) ? data.items : [];
  if (items[0]) console.log(`[teamtailor:${company}] first item:`, JSON.stringify(items[0]).slice(0, 1500));
  console.log(`[teamtailor:${company}] fetched ${items.length} items`);

  return items
    .filter((it) => it?.title && it?.url)
    .map((it) => {
      const jp = (it._jobposting ?? it.jobPosting ?? {}) as any;
      const jlRaw = jp?.jobLocation ?? {};
      const jl: any = Array.isArray(jlRaw) ? (jlRaw[0] ?? {}) : jlRaw;
      const addr = jl?.address ?? {};
      const city = addr?.addressLocality ?? null;
      const region = addr?.addressRegion ?? null;
      const countryRaw = addr?.addressCountry ?? null;
      const country = typeof countryRaw === "object" && countryRaw ? (countryRaw.name ?? null) : countryRaw;
      const loc = [city, region, country].filter(Boolean).join(", ") || null;
      return {
        external_id: it.id ? String(it.id) : String(it.url),
        source_portal: `teamtailor:${company}`,
        source_id: s._origin_table === "employer_sources" ? null : s.id,
        title: String(it.title),
        company: s.name,
        description: stripHtml(it.content_html ?? it.summary ?? null),
        location: loc,
        country: (country as string | null) || s.country || null,
        url: String(it.url),
        job_type: jp?.employmentType ?? null,
        salary_min: null, salary_max: null, currency: null,
        salary: null,
        posted_at: it.date_published ?? null,
        raw_data: {
          sector: s.sector ?? null,
          department: jp?.department ?? null,
          display_category: jp?.industry ?? jp?.department ?? null,
          employer_source_country: s.country ?? null,
        },
        fetched_at: nowIso(),
      } as NormalizedJob;
    });
}

/**
 * Arbeitnow — public job board API, no auth.
 * GET https://www.arbeitnow.com/api/job-board-api
 * Paginated via links.next; cap at 5 pages.
 */
async function adapterArbeitnow(s: JobSource): Promise<NormalizedJob[]> {
  const start = String(s.config?.url ?? "https://www.arbeitnow.com/api/job-board-api");
  const MAX_PAGES = 5;
  let next: string | null = start;
  let page = 0;
  const out: NormalizedJob[] = [];
  const seenUrls = new Set<string>();
  while (next && page < MAX_PAGES) {
    let data: any;
    try {
      data = await fetchJson(next, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; LeslieBot/1.0; +https://leslie.app)",
        },
      });
    } catch (e) {
      console.warn(`[arbeitnow] page ${page} failed:`, e instanceof Error ? e.message : String(e));
      break;
    }
    const items: any[] = Array.isArray(data?.data) ? data.data : [];
    for (const it of items) {
      const url = String(it?.url ?? "");
      if (!url || !it?.title || seenUrls.has(url)) continue;
      seenUrls.add(url);
      const tags = Array.isArray(it.tags) ? it.tags : [];
      const remote = Boolean(it.remote);
      const location = it.location || (remote ? "Remote" : null);
      const posted = typeof it.created_at === "number"
        ? new Date(it.created_at * 1000).toISOString()
        : (it.created_at ? new Date(it.created_at).toISOString() : null);
      out.push({
        external_id: it.slug ? String(it.slug) : url,
        source_portal: "arbeitnow",
        source_id: s.id,
        title: String(it.title),
        company: it.company_name ? String(it.company_name) : null,
        description: stripHtml(it.description ?? null),
        location: location ? String(location) : null,
        country: arbeitnowCountry(location ? String(location) : null, remote),
        url,
        job_type: Array.isArray(it.job_types) && it.job_types[0] ? String(it.job_types[0]) : null,
        salary_min: null, salary_max: null, currency: null,
        salary: null,
        posted_at: posted,
        raw_data: { tags, remote, category: tags[0] ?? null },
        fetched_at: nowIso(),
      });
    }
    next = typeof data?.links?.next === "string" && data.links.next ? data.links.next : null;
    page++;
  }
  console.log(`[arbeitnow] fetched ${out.length} items across ${page} page(s)`);
  return out;
}

/**
 * NAV (Norway) — pam-stilling-feed JSON Feed.
 * Token is rotated; fetch fresh each run from /api/publicToken.
 * Only ACTIVE items inserted. Paginated via next_url, capped at 5 pages.
 */
async function adapterNavNoFeed(s: JobSource): Promise<NormalizedJob[]> {
  const tokenRes = await fetch("https://pam-stilling-feed.nav.no/api/publicToken");
  if (!tokenRes.ok) throw new Error(`nav publicToken HTTP ${tokenRes.status}`);
  const tokenText = (await tokenRes.text()).trim();
  const m = tokenText.match(/eyJ[A-Za-z0-9_\-\.]+/);
  if (!m) throw new Error("nav publicToken: no JWT found in response");
  const token = m[0];

  const MAX_PAGES = 5;
  const start = String(s.config?.url ?? "https://pam-stilling-feed.nav.no/api/v1/feed");
  let next: string | null = start;
  let page = 0;
  let logged = false;
  const out: NormalizedJob[] = [];
  const seenUrls = new Set<string>();
  while (next && page < MAX_PAGES) {
    let data: any;
    try {
      data = await fetchJson(next, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          "User-Agent": "Mozilla/5.0 (compatible; LeslieBot/1.0; +https://leslie.app)",
        },
      });
    } catch (e) {
      console.warn(`[nav.no] page ${page} failed:`, e instanceof Error ? e.message : String(e));
      break;
    }
    const items: any[] = Array.isArray(data?.items) ? data.items : [];
    if (!logged && items[0]) {
      console.log("[nav.no] first item shape:", JSON.stringify(items[0]).slice(0, 2000));
      logged = true;
    }
    for (const it of items) {
      const fe = it?._feed_entry ?? {};
      const status = String(fe?.status ?? "").toUpperCase();
      if (status !== "ACTIVE") continue;
      const url = String(it?.url ?? "");
      if (!url || seenUrls.has(url)) continue;
      const title = it?.title || fe?.title;
      if (!title) continue;
      seenUrls.add(url);
      out.push({
        external_id: it?.id ? String(it.id) : url,
        source_portal: "nav.no",
        source_id: s.id,
        title: String(title),
        company: fe?.businessName || fe?.employer?.name || null,
        description: null,
        location: fe?.municipal || fe?.location || null,
        country: "Norway",
        url,
        job_type: fe?.extent || null,
        salary_min: null, salary_max: null, currency: null,
        salary: null,
        posted_at: it?.date_published || fe?.published || null,
        raw_data: {
          occupation: fe?.occupationCategories ?? fe?.occupation ?? null,
          status,
        },
        fetched_at: nowIso(),
      });
    }
    next = typeof data?.next_url === "string" && data.next_url ? data.next_url : null;
    page++;
  }
  console.log(`[nav.no] fetched ${out.length} ACTIVE items across ${page} page(s)`);
  return out;
}

const ADAPTERS: Record<SourceType, (s: JobSource) => Promise<NormalizedJob[]>> = {
  portal_api: adapterPortalApi,
  ats_greenhouse: adapterGreenhouse,
  ats_lever: adapterLever,
  ats_smartrecruiters: adapterSmartRecruiters,
  ats_smartrecruiters_employer: adapterSmartRecruitersEmployer,
  ats_workday: adapterWorkday,
  ats_personio: adapterPersonio,
  ats_personio_employer: adapterPersonioEmployer,
  ats_workable: adapterWorkable,
  ats_recruitee: adapterRecruitee,
  ats_ashby: adapterAshby,
  ats_teamtailor: adapterTeamtailor,
  rss_feed: adapterRssFeed,
  arbeitnow: adapterArbeitnow,
  nav_no_feed: adapterNavNoFeed,
};

/**
 * Per-source detail fetchers — only called for NEW jobs (URL not in DB yet).
 * Mutates the job in place: description, salary, job_type, raw_data.
 * On failure: records archiles_notes, keeps list-level data.
 */
async function fetchDetailGreenhouse(s: JobSource, job: NormalizedJob & { salary?: string | null }): Promise<void> {
  const company = String(s.config.company ?? "");
  if (!company || !job.external_id) return;
  const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(company)}/jobs/${encodeURIComponent(job.external_id)}`;
  try {
    const d = await fetchJson(url);
    job.description = stripHtml(d.content) ?? job.description;
    const dept = Array.isArray(d.departments) && d.departments[0]?.name ? d.departments[0].name : null;
    let salaryFromMeta: string | null = null;
    if (Array.isArray(d.metadata)) {
      for (const m of d.metadata) {
        const k = String(m?.name ?? "").toLowerCase();
        if (/(salary|compensation|pay)/.test(k) && m?.value) {
          salaryFromMeta = String(m.value);
          break;
        }
      }
    }
    (job as any).raw_data = { ...(job.raw_data ?? {}), department: dept, gh_metadata: d.metadata ?? null };
    job.salary = job.salary || salaryFromMeta;
  } catch (e) {
    (job as any).raw_data = { ...(job.raw_data ?? {}), detail_fetch_error: e instanceof Error ? e.message : String(e) };
  }
}

async function fetchDetailSmartRecruiters(s: JobSource, job: NormalizedJob & { salary?: string | null }): Promise<void> {
  const company = String(s.config.company ?? "");
  if (!company || !job.external_id) return;
  const url = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company)}/postings/${encodeURIComponent(job.external_id)}`;
  try {
    const d = await fetchJson(url);
    const desc = [
      d?.jobAd?.sections?.jobDescription?.text,
      d?.jobAd?.sections?.qualifications?.text,
    ].filter(Boolean).map((t) => stripHtml(t) ?? "").filter(Boolean).join("\n\n");
    if (desc) job.description = desc;
    (job as any).job_type = d?.typeOfEmployment?.label ?? null;
    (job as any).raw_data = {
      ...(job.raw_data ?? {}),
      experience_hint: d?.experienceLevel?.label ?? null,
      sr_typeOfEmployment: d?.typeOfEmployment?.label ?? null,
    };
  } catch (e) {
    (job as any).raw_data = { ...(job.raw_data ?? {}), detail_fetch_error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Arbetsförmedlingen (Sweden) — jobtechdev.se detail endpoint.
 * GET https://jobsearch.api.jobtechdev.se/ad/{id} — 5 req/s
 */
async function fetchDetailJobtechdev(_s: JobSource, job: NormalizedJob & { salary?: string | null }): Promise<void> {
  if (!job.external_id) return;
  const url = `https://jobsearch.api.jobtechdev.se/ad/${encodeURIComponent(job.external_id)}`;
  try {
    const d = await fetchJson(url, { headers: { Accept: "application/json" } });
    const descText = d?.description?.text ?? d?.description?.text_formatted ?? null;
    const employerName = d?.employer?.name ?? null;
    const workplace = d?.employer?.workplace ?? null;
    const employerDesc = d?.employer?.workplace_description ?? d?.description?.company_information ?? null;
    const combined = [descText, employerDesc && `\n\n${employerDesc}`]
      .filter(Boolean)
      .map((t) => stripHtml(String(t)) ?? "")
      .join("")
      .trim();
    if (combined) job.description = combined;
    if (!job.company && employerName) job.company = String(employerName);
    (job as any).raw_data = {
      ...(job.raw_data ?? {}),
      employer_name: employerName,
      workplace,
      application_details: d?.application_details ?? null,
      occupation: d?.occupation?.label ?? null,
    };
  } catch (e) {
    (job as any).raw_data = { ...(job.raw_data ?? {}), detail_fetch_error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Arbeitsagentur (Germany) — Bundesagentur jobdetails endpoint.
 * GET https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v4/jobdetails/{base64url(referenznummer)}  (v2/v3/v6 return 403)
 * Headers: X-API-Key: jobboerse-jobsuche  — 3 req/s
 */
async function fetchDetailArbeitsagentur(_s: JobSource, job: NormalizedJob & { salary?: string | null }): Promise<void> {
  if (!job.external_id) return;
  // v4/jobdetails expects URL-safe base64 of the referenznummer.
  const refnrB64 = btoa(job.external_id).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const url = `https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v4/jobdetails/${refnrB64}`;
  try {
    const d = await fetchJson(url, {
      headers: {
        "X-API-Key": "jobboerse-jobsuche",
        "User-Agent": "Mozilla/5.0 (compatible; LeslieBot/1.0; +https://leslie.app)",
        Accept: "application/json",
      },
    });
    const beschreibung = d?.stellenangebotsBeschreibung ?? d?.stellenbeschreibung ?? null;
    const arbeitgeber = d?.arbeitgeberdarstellung ?? null;
    const combined = [beschreibung, arbeitgeber && `\n\n${arbeitgeber}`]
      .filter(Boolean)
      .map((t) => stripHtml(String(t)) ?? "")
      .join("")
      .trim();
    if (combined) job.description = combined;
    (job as any).raw_data = {
      ...(job.raw_data ?? {}),
      arbeitgeber: d?.firma ?? d?.arbeitgeber ?? null,
      branche: d?.branche ?? null,
      beruf: d?.hauptberuf ?? d?.beruf ?? null,
      eintrittsdatum: d?.eintrittszeitraum?.von ?? d?.eintrittsdatum ?? null,
    };
  } catch (e) {
    (job as any).raw_data = { ...(job.raw_data ?? {}), detail_fetch_error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Enrich newly-discovered jobs with: detail fetches (per source_type),
 * salary regex extraction across (salary field, description, title),
 * multi-location detection.
 */
async function enrichNewJobs(
  s: JobSource,
  rows: (NormalizedJob & { salary?: string | null; additional_locations?: string[] })[],
  existingUrls: Set<string>,
): Promise<void> {
  const newJobs = rows.filter((r) => !existingUrls.has(r.url));

  // Per-source detail fetch (rate-limited)
  if (s.source_type === "ats_greenhouse") {
    for (const j of newJobs) {
      await fetchDetailGreenhouse(s, j);
      await sleep(200); // 5 req/s
    }
  } else if (s.source_type === "ats_smartrecruiters" || s.source_type === "ats_smartrecruiters_employer") {
    for (const j of newJobs) {
      await fetchDetailSmartRecruiters(s, j);
      await sleep(340); // ~3 req/s
    }
  } else if (s.source_type === "portal_api") {
    const configUrl = String(s.config?.url ?? "");
    let detailFails = 0;
    if (/jobtechdev\.se/i.test(configUrl)) {
      for (const j of newJobs) {
        await fetchDetailJobtechdev(s, j);
        if ((j.raw_data as any)?.detail_fetch_error) detailFails++;
        await sleep(200); // 5 req/s
      }
    } else if (/arbeitsagentur\.de/i.test(configUrl)) {
      for (const j of newJobs) {
        await fetchDetailArbeitsagentur(s, j);
        if ((j.raw_data as any)?.detail_fetch_error) detailFails++;
        await sleep(340); // ~3 req/s
      }
    }
    if (detailFails > 0) {
      console.warn(`[ingest-jobs] ${s.name}: detail fetch failed for ${detailFails}/${newJobs.length} new jobs`);
    }
  }

  // Salary scan + multi-location detection apply to ALL rows (cheap, no network)
  for (const j of rows) {
    if (!j.salary) {
      j.salary = extractSalary(j.title, j.description, (j.raw_data as any)?.gh_metadata ? JSON.stringify((j.raw_data as any).gh_metadata) : null);
    }
    const { country, additional } = parseMultiLocation(j.location, j.country);
    if (additional.length > 1) {
      j.country = country;
      j.additional_locations = additional;
    } else {
      j.additional_locations = j.additional_locations ?? [];
    }
    // Workday transparency note
    if ((j.raw_data as any)?.workday_limited_data) {
      (j.raw_data as any).archiles_hint = "Detail fetch skipped (Workday HTML-only); enrichment based on list data.";
    }
    if ((j.raw_data as any)?.detail_fetch_error) {
      (j.raw_data as any).archiles_hint = "Detail fetch failed, enrichment based on title/location only";
    }
  }
}

async function runSource(supabase: SupabaseClient<any>, s: JobSource) {
  const started = Date.now();
  try {
    const adapter = ADAPTERS[s.source_type];
    if (!adapter) throw new Error(`unknown source_type: ${s.source_type}`);
    const rows = (await adapter(s)) as (NormalizedJob & { salary?: string | null; additional_locations?: string[] })[];

    // PART 1+3+5: enrich only new URLs with detail, salary, multi-location
    const existingUrls = await getExistingUrls(supabase, rows.map((r) => r.url));
    await enrichNewJobs(s, rows, existingUrls);

    // Only insert NEW jobs — never overwrite existing rows (would wipe Archiles enrichment).
    const toInsert = rows.filter((r) => !existingUrls.has(r.url));

    let added = 0;
    const insertedIds: string[] = [];
    const CHUNK = 500;
    for (let i = 0; i < toInsert.length; i += CHUNK) {
      const chunk = toInsert.slice(i, i + CHUNK);
      const { error: upErr, count, data: upserted } = await supabase
        .from("public_jobs")
        .upsert(chunk, {
          onConflict: "source_portal,external_id",
          ignoreDuplicates: false,
          count: "exact",
        })
        .select("id");
      if (upErr) throw upErr;
      added += count ?? chunk.length;
      if (Array.isArray(upserted)) {
        for (const r of upserted) if ((r as any)?.id) insertedIds.push(String((r as any).id));
      }
    }

    // Fire-and-forget Archiles enrichment in batches of 30 (don't await — stay within timeout).
    if (insertedIds.length > 0) {
      const ARCH_BATCH = 30;
      const url = `${Deno.env.get("SUPABASE_URL")}/functions/v1/archiles-enrich`;
      const auth = `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`;
      for (let i = 0; i < insertedIds.length; i += ARCH_BATCH) {
        const slice = insertedIds.slice(i, i + ARCH_BATCH);
        fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: auth },
          body: JSON.stringify({ job_ids: slice }),
        }).catch((e) => console.error("[ingest-jobs] archiles-enrich trigger failed", e));
      }
    }

    if (s._origin_table === "employer_sources") {
      await supabase.from("employer_sources").update({
        last_run_at: nowIso(),
      }).eq("id", s.id);
    } else {
      const { data: cur } = await supabase.from("job_sources").select("jobs_added_total").eq("id", s.id).maybeSingle();
      const prev = Number((cur as any)?.jobs_added_total ?? 0);
      await supabase.from("job_sources").update({
        last_run_at: nowIso(),
        last_run_status: "success",
        last_error: null,
        jobs_added_total: prev + added,
      }).eq("id", s.id);
    }

    await supabase.from("ingest_logs").insert({
      source: `${s.source_type}:${s.name}`,
      status: "success",
      jobs_added: added,
      jobs_skipped: rows.length - added,
      duration_ms: Date.now() - started,
    });

    return { id: s.id, name: s.name, source_type: s.source_type, total: rows.length, fetched: rows.length, added };
  } catch (err) {
    const msg = err instanceof Error
      ? err.message
      : (typeof err === "object" && err !== null
          ? (((err as any).message as string | undefined) ?? JSON.stringify(err))
          : String(err));
    console.error(`[ingest-jobs] ${s.name} failed`, msg);
    if (s._origin_table === "employer_sources") {
      await supabase.from("employer_sources").update({ last_run_at: nowIso() }).eq("id", s.id);
    } else {
      await supabase.from("job_sources").update({
        last_run_at: nowIso(),
        last_run_status: "error",
        last_error: msg,
      }).eq("id", s.id);
    }
    await supabase.from("ingest_logs").insert({
      source: `${s.source_type}:${s.name}`,
      status: "error",
      error_message: msg,
    });
    return { id: s.id, name: s.name, error: msg };
  }
}

function isDue(s: JobSource): boolean {
  if (!s.last_run_at) return true;
  const interval = TIER_INTERVAL_MS[s.tier] ?? TIER_INTERVAL_MS[2];
  return Date.now() - new Date(s.last_run_at).getTime() >= interval;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = await requireSystemOrAdmin(req, corsHeaders);
  if (denied) return denied;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  let body: { source_id?: string; employer_source_id?: string; force?: boolean } = {};
  if (req.method === "POST") {
    try { body = await req.json(); } catch { /* empty ok */ }
  }

  const all: JobSource[] = [];

  if (!body.employer_source_id) {
    let query = supabase
      .from("job_sources")
      .select("id, name, source_type, tier, config, country, sector, last_run_at")
      .eq("is_active", true);
    if (body.source_id) query = query.eq("id", body.source_id);
    const { data: sources, error } = await query;
    if (error) {
      return new Response(JSON.stringify({ ok: false, error: error.message }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500,
      });
    }
    for (const s of (sources ?? []) as JobSource[]) all.push(s);
  }

  // Employer-level sources (Workday + SmartRecruiters). Loaded unless caller
  // targets a specific job_sources row via source_id.
  if (!body.source_id) {
    let empQuery = supabase
      .from("employer_sources")
      .select("id, company_name, ats_type, ats_config, country, sector, is_active, last_run_at")
      .eq("is_active", true)
      .in("ats_type", ["workday", "smartrecruiters", "workable", "recruitee", "personio", "ashby", "teamtailor"]);
    if (body.employer_source_id) empQuery = empQuery.eq("id", body.employer_source_id);
    const { data: emp, error: empErr } = await empQuery;
    if (empErr) {
      console.warn("[ingest-jobs] failed to load employer_sources:", empErr.message);
    } else {
      for (const e of (emp ?? []) as any[]) {
        const map: Record<string, SourceType> = {
          smartrecruiters: "ats_smartrecruiters_employer",
          workday: "ats_workday",
          workable: "ats_workable",
          recruitee: "ats_recruitee",
          personio: "ats_personio_employer",
          ashby: "ats_ashby",
          teamtailor: "ats_teamtailor",
        };
        const source_type = map[e.ats_type as string];
        if (!source_type) {
          console.warn(`[ingest-jobs] employer_sources ${e.id}: unknown ats_type=${e.ats_type}`);
          continue;
        }
        all.push({
          id: e.id,
          name: e.company_name,
          source_type,
          tier: 1,
          config: (e.ats_config ?? {}) as Record<string, any>,
          country: e.country ?? null,
          sector: e.sector ?? null,
          last_run_at: e.last_run_at ?? null,
          _origin_table: "employer_sources",
        });
      }
    }
  }

  const due = body.force || body.source_id || body.employer_source_id ? all : all.filter(isDue);

  const results: any[] = [];
  for (const s of due) {
    results.push(await runSource(supabase, s));
  }

  const errors = results.filter((r) => r.error);
  const arbeitnow = results.find((r) => r.name === "Arbeitnow");
  const nav = results.find((r) => r.name === "NAV Norway");
  const srResults = results.filter((r) => r.source_type === "ats_smartrecruiters_employer");
  for (const r of srResults) {
    console.log(`[ingest-jobs] SmartRecruiters ${r.name}: ${r.fetched ?? r.added ?? 0} found, ${r.added ?? 0} new`);
  }
  console.log(
    `[ingest-jobs] summary — Arbeitnow: ${arbeitnow?.added ?? 0} new, NAV: ${nav?.added ?? 0} new`,
  );
  return new Response(JSON.stringify({
    ok: errors.length === 0,
    checked: all.length,
    ran: due.length,
    results,
  }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
    status: errors.length === 0 ? 200 : 207,
  });
});