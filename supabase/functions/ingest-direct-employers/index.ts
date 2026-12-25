import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { requireSystemOrAdmin } from "../_shared/auth.ts";
import { safeFetch } from "../_shared/safeFetch.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface NormalizedJob {
  external_id: string | null;
  source_portal: string;
  title: string;
  company: string | null;
  description: string | null;
  location: string | null;
  country: string | null;
  url: string;
  job_type: null;
  salary_min: null;
  salary_max: null;
  currency: null;
  posted_at: string | null;
  raw_data: Record<string, unknown>;
  fetched_at: string;
}

interface EmployerRow {
  id: string;
  company_name: string;
  ats_type:
    | "greenhouse"
    | "lever"
    | "smartrecruiters"
    | "workday"
    | "wp_rest"
    | "html_ischgl";
  ats_config: Record<string, unknown>;
  country: string | null;
}

function nowIso() {
  return new Date().toISOString();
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
  const res = await safeFetch(url, {
    ...init,
    headers: {
      "User-Agent":
        "Mozilla/5.0 (compatible; LeslieJobIngest/1.0; +https://lovable.dev)",
      Accept: "text/html,*/*",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return res.text();
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(p|div|li|br|h\d)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n\n")
    .trim();
}

async function adapterGreenhouse(emp: EmployerRow): Promise<NormalizedJob[]> {
  const company = String(emp.ats_config.company ?? "");
  if (!company) throw new Error("greenhouse: missing company");
  const data = await fetchJson(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(company)}/jobs`,
  );
  const items: any[] = Array.isArray(data?.jobs) ? data.jobs : [];
  return items
    .filter((it) => it?.title && it?.absolute_url)
    .map((it) => ({
      external_id: it.id != null ? String(it.id) : null,
      source_portal: `greenhouse:${company}`,
      title: String(it.title),
      company: emp.company_name,
      description: null,
      location: it.location?.name ?? null,
      country: emp.country,
      url: String(it.absolute_url),
      job_type: null,
      salary_min: null,
      salary_max: null,
      currency: null,
      posted_at: it.updated_at ?? null,
      raw_data: {},
      fetched_at: nowIso(),
    }));
}

async function adapterLever(emp: EmployerRow): Promise<NormalizedJob[]> {
  const company = String(emp.ats_config.company ?? "");
  if (!company) throw new Error("lever: missing company");
  const data = await fetchJson(
    `https://api.lever.co/v0/postings/${encodeURIComponent(company)}?mode=json`,
  );
  const items: any[] = Array.isArray(data) ? data : [];
  return items
    .filter((it) => it?.text && it?.hostedUrl)
    .map((it) => ({
      external_id: it.id ? String(it.id) : null,
      source_portal: `lever:${company}`,
      title: String(it.text),
      company: emp.company_name,
      description: it.descriptionPlain ?? null,
      location: it.categories?.location ?? null,
      country: emp.country,
      url: String(it.hostedUrl),
      job_type: null,
      salary_min: null,
      salary_max: null,
      currency: null,
      posted_at: it.createdAt ? new Date(it.createdAt).toISOString() : null,
      raw_data: {},
      fetched_at: nowIso(),
    }));
}

async function adapterSmartRecruiters(emp: EmployerRow): Promise<NormalizedJob[]> {
  const company = String(emp.ats_config.company ?? "");
  if (!company) throw new Error("smartrecruiters: missing company");
  const data = await fetchJson(
    `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company)}/postings`,
  );
  const items: any[] = Array.isArray(data?.content) ? data.content : [];
  return items
    .filter((it) => it?.name && it?.id)
    .map((it) => ({
      external_id: String(it.id),
      source_portal: `smartrecruiters:${company}`,
      title: String(it.name),
      company: emp.company_name,
      description: null,
      location: it.location?.city ?? null,
      country: emp.country ?? it.location?.country ?? null,
      url: `https://jobs.smartrecruiters.com/${company}/${it.id}`,
      job_type: null,
      salary_min: null,
      salary_max: null,
      currency: null,
      posted_at: it.releasedDate ?? null,
      raw_data: {},
      fetched_at: nowIso(),
    }));
}

function parseWorkdayPosted(v: unknown): string | null {
  if (typeof v !== "string" || !v) return null;
  const s = v.toLowerCase();
  const day = 86_400_000;
  if (s.includes("today")) return new Date().toISOString();
  if (s.includes("yesterday")) return new Date(Date.now() - day).toISOString();
  const m = s.match(/(\d+)\+?\s*days?/);
  if (m) return new Date(Date.now() - Number(m[1]) * day).toISOString();
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

async function adapterWorkday(emp: EmployerRow): Promise<NormalizedJob[]> {
  const tenant = String(emp.ats_config.tenant ?? "");
  const wd = Number(emp.ats_config.wd ?? 0);
  const site = String(emp.ats_config.site ?? "");
  if (!tenant || !wd || !site) throw new Error("workday: missing tenant/wd/site");
  const url = `https://${tenant}.wd${wd}.myworkdayjobs.com/wday/cxs/${tenant}/${site}/jobs`;
  const data = await fetchJson(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: 0, searchText: "" }),
  });
  const items: any[] = Array.isArray(data?.jobPostings) ? data.jobPostings : [];
  return items
    .filter((it) => it?.title && it?.externalPath)
    .map((it) => ({
      external_id: it.bulletFields?.[0] ?? it.externalPath ?? null,
      source_portal: `workday:${tenant}`,
      title: String(it.title),
      company: emp.company_name,
      description: null,
      location: it.locationsText ?? null,
      country: emp.country,
      url: `https://${tenant}.wd${wd}.myworkdayjobs.com${it.externalPath}`,
      job_type: null,
      salary_min: null,
      salary_max: null,
      currency: null,
      // Workday returns relative text ("Posted Today", "Posted 4 Days Ago", "Posted 30+ Days Ago")
      posted_at: parseWorkdayPosted(it.postedOn),
      raw_data: {},
      fetched_at: nowIso(),
    }));
}

// WordPress REST API adapter — reads a custom post type (default: "job-opening")
// Reusable for any WP site that exposes its job CPT publicly.
async function adapterWpRest(emp: EmployerRow): Promise<NormalizedJob[]> {
  const cfg = emp.ats_config as Record<string, unknown>;
  const base = String(cfg.base ?? "").replace(/\/+$/, "");
  const postType = String(cfg.post_type ?? "job-opening");
  const sourcePortal = String(cfg.source_portal ?? `wp:${base.replace(/^https?:\/\//, "")}`);
  if (!base) throw new Error("wp_rest: missing base");
  const url = `${base}/wp-json/wp/v2/${encodeURIComponent(postType)}?per_page=100&_embed=0`;
  const data = await fetchJson(url);
  const items: any[] = Array.isArray(data) ? data : [];
  const isSeasonal = cfg.is_seasonal === true;
  const seasonalType = cfg.seasonal_type ?? null;
  const category = cfg.category ?? null;
  const displayCategory = cfg.display_category ?? null;
  return items
    .filter((it) => it?.link && (it?.title?.rendered || it?.slug))
    .map((it) => ({
      external_id: it.id != null ? String(it.id) : String(it.slug ?? it.link),
      source_portal: sourcePortal,
      title: stripHtml(String(it.title?.rendered ?? it.slug ?? "")).slice(0, 240),
      company: emp.company_name,
      description: stripHtml(String(it.content?.rendered ?? it.excerpt?.rendered ?? "")).slice(0, 8000) || null,
      location: null,
      country: emp.country,
      url: String(it.link),
      job_type: null,
      salary_min: null,
      salary_max: null,
      currency: null,
      posted_at: it.date ? new Date(it.date).toISOString() : null,
      raw_data: {
        wp_id: it.id,
        is_seasonal: isSeasonal,
        seasonal_type: seasonalType,
        category,
        display_category: displayCategory,
      },
      fetched_at: nowIso(),
    }));
}

// Ischgl HTML adapter. Since mid-2026 www.ischgl.com/en/jobs redirects to
// www.paznaun-ischgl.com/en/crew/jobs/jobs?regions[]=ischgl (paginated, ?page=N).
// Detail URLs: /en/crew/jobs/jobs/<slug>_job_<id>; "_job_business_<id>" are
// employer profiles, not jobs, and are skipped.
export async function adapterHtmlIschgl(emp: EmployerRow): Promise<NormalizedJob[]> {
  const cfg = emp.ats_config as Record<string, unknown>;
  const listingUrl = String(cfg.listing_url ?? "https://www.paznaun-ischgl.com/en/crew/jobs/jobs?regions%5B0%5D=ischgl");
  const sourcePortal = String(cfg.source_portal ?? "html:ischgl");
  const isSeasonal = cfg.is_seasonal === true;
  const seasonalType = cfg.seasonal_type ?? null;
  const category = cfg.category ?? null;
  const displayCategory = cfg.display_category ?? null;

  // Resolve redirects once to learn the real origin + listing path.
  let finalListing: URL;
  try {
    const res = await safeFetch(listingUrl, { headers: { "User-Agent": "Mozilla/5.0 (compatible; LeslieJobIngest/1.0)", Accept: "text/html" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await res.body?.cancel().catch(() => {});
    finalListing = new URL(res.url || listingUrl);
  } catch (err) {
    console.error("[html_ischgl] listing fetch failed", err);
    return [];
  }
  const base = finalListing.origin;

  const linkRe = /href=["']((?:https?:\/\/[^"'/]+)?\/[a-z]{2}\/(?:crew\/jobs\/)?jobs\/(?:jobs\/)?[a-z0-9][^"'\s]*?_job_(\d+))["']/gi;
  const seen = new Map<string, string>();
  for (let page = 1; page <= 20; page++) {
    const u = new URL(finalListing.toString());
    u.searchParams.set("page", String(page));
    let html: string;
    try { html = await fetchText(u.toString()); } catch (err) { console.warn("[html_ischgl] page", page, err); break; }
    const before = seen.size;
    let m: RegExpExecArray | null;
    while ((m = linkRe.exec(html)) !== null) {
      if (!seen.has(m[2])) seen.set(m[2], m[1]);
    }
    if (seen.size === before) break; // no new jobs → past last page
  }
  console.log(`[html_ischgl] found ${seen.size} job links`);

  const jobs: NormalizedJob[] = [];
  const entries = [...seen];
  let idx = 0;
  await Promise.all(Array.from({ length: 5 }, async () => {
  while (idx < entries.length) {
    const [id, path] = entries[idx++];
    const url = path.startsWith("http") ? path : `${base}${path}`;
    try {
      const html = await fetchText(url);
      // <title>Job title | Ischgl</title>
      const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
      let title = titleMatch ? stripHtml(titleMatch[1]).replace(/\s*\|.*$/, "").replace(/\s*[\-–·]\s*Ischgl.*$/i, "").trim() : "";
      if (!title) {
        const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
        title = h1 ? stripHtml(h1[1]) : `Ischgl job ${id}`;
      }
      // Compose description from Ischgl's job-specific containers, not page chrome.
      const parts: string[] = [];
      const heroDesc = html.match(/class="job-hero__description"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i);
      if (heroDesc) {
        const t = stripHtml(heroDesc[1]);
        if (t) parts.push(t);
      }
      const infoBoxRe = /class="info-box__body[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
      let ib: RegExpExecArray | null;
      while ((ib = infoBoxRe.exec(html)) !== null) {
        const t = stripHtml(ib[1]);
        if (t && t.length > 20) parts.push(t);
      }
      let description: string | null = parts.join("\n\n").trim() || null;
      if (!description) {
        // Fallback: <main>/<article>/whole body — guarded so we never crash.
        const fallback = html.match(/<main[\s\S]*?<\/main>/i)?.[0]
          ?? html.match(/<article[\s\S]*?<\/article>/i)?.[0]
          ?? "";
        description = stripHtml(fallback).slice(0, 4000) || null;
      } else {
        description = description.slice(0, 8000);
      }

      jobs.push({
        external_id: id,
        source_portal: sourcePortal,
        title: title.slice(0, 240),
        company: emp.company_name,
        description,
        location: "Ischgl",
        country: emp.country,
        url,
        job_type: null,
        salary_min: null,
        salary_max: null,
        currency: null,
        posted_at: null,
        raw_data: {
          is_seasonal: isSeasonal,
          seasonal_type: seasonalType,
          category,
          display_category: displayCategory,
        },
        fetched_at: nowIso(),
      });
    } catch (err) {
      console.warn(`[html_ischgl] detail ${id} skipped:`, err instanceof Error ? err.message : err);
    }
  }
  }));
  return jobs;
}

const ADAPTERS: Record<EmployerRow["ats_type"], (e: EmployerRow) => Promise<NormalizedJob[]>> = {
  greenhouse: adapterGreenhouse,
  lever: adapterLever,
  smartrecruiters: adapterSmartRecruiters,
  workday: adapterWorkday,
  wp_rest: adapterWpRest,
  html_ischgl: adapterHtmlIschgl,
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = await requireSystemOrAdmin(req, corsHeaders);
  if (denied) return denied;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const { data: employers, error } = await supabase
    .from("employer_sources")
    .select("id, company_name, ats_type, ats_config, country")
    .eq("is_active", true);

  if (error) {
    return new Response(JSON.stringify({ ok: false, error: error.message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }

  const results: any[] = [];
  const errors: { company: string; error: string }[] = [];

  for (const emp of (employers ?? []) as EmployerRow[]) {
    const started = Date.now();
    const source = `${emp.ats_type}:${String((emp.ats_config as any)?.company ?? (emp.ats_config as any)?.tenant ?? emp.company_name)}`;
    try {
      const adapter = ADAPTERS[emp.ats_type];
      if (!adapter) throw new Error(`unknown ats_type: ${emp.ats_type}`);
      const rows = await adapter(emp);

      let added = 0;
      const CHUNK = 500;
      for (let i = 0; i < rows.length; i += CHUNK) {
        const chunk = rows.slice(i, i + CHUNK);
        const { error: upErr, count } = await supabase
          .from("public_jobs")
          .upsert(chunk, {
            onConflict: "source_portal,external_id",
            ignoreDuplicates: false,
            count: "exact",
          });
        if (upErr) throw upErr;
        added += count ?? chunk.length;
      }

      await supabase
        .from("employer_sources")
        .update({ last_run_at: nowIso() })
        .eq("id", emp.id);

      const duration = Date.now() - started;
      await supabase.from("ingest_logs").insert({
        source,
        status: "success",
        jobs_added: added,
        jobs_skipped: rows.length - added,
        duration_ms: duration,
      });

      results.push({ company: emp.company_name, source, total: rows.length, added, duration_ms: duration });
    } catch (err) {
      const msg = err instanceof Error
        ? err.message
        : (err && typeof err === "object" ? JSON.stringify(err) : String(err));
      console.error(`[ingest-direct-employers] ${emp.company_name} failed`, msg);
      errors.push({ company: emp.company_name, error: msg });
      await supabase.from("ingest_logs").insert({
        source,
        status: "error",
        error_message: msg,
      });
    }
  }

  const ok = errors.length === 0;
  return new Response(JSON.stringify({ ok, results, errors }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
    status: ok ? 200 : 207,
  });
});