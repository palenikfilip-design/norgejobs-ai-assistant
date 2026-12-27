import { aiLimited } from "../_shared/aiLimitedHandler.ts";
import { gatewayFetch, gatewayErrorResponse } from "../_shared/aiGateway.ts";
// Catalog-based job matching: reads from public_jobs (Archiles catalog),
// pre-filters by preset hard criteria, then AI-scores against avatar + preset.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { hasBudgetRemaining, logAiCall, BUDGET_BLOCKED_MESSAGE_CS } from "../_shared/aiBudget.ts";
import { requireUserOrSystem, getSignedInUser, isSystemCaller } from "../_shared/auth.ts";
import { countryListUnusable, safeCountryList } from "../_shared/countries.ts";
import {
  classifyJobSkill,
  getJobSkillClass,
  locationMatchesAnyCountry,
  MANUAL_CATEGORIES,
  type SkillClass,
} from "../_shared/skillFilter.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface CandidateJob {
  id: string;
  source_portal: string;
  external_id: string | null;
  title: string;
  company: string | null;
  location: string | null;
  country: string | null;
  region: string | null;
  salary_min: number | null;
  salary_max: number | null;
  currency: string | null;
  salary_normalized_eur: number | null;
  salary_display: string | null;
  url: string;
  job_type: string | null;
  category: string | null;
  is_seasonal: boolean | null;
  description: string | null;
  trust_score: number;
  data_completeness: string;
  skill_class?: string | null;
  foreigner_friendly?: boolean | null;
  foreigner_signals?: unknown;
}

function rowToCandidate(j: any): CandidateJob {
  const minN = j.salary_min != null ? Number(j.salary_min) : null;
  const maxN = j.salary_max != null ? Number(j.salary_max) : null;
  let salaryDisplay: string | null = j.salary ?? null;
  if (!salaryDisplay && (minN || maxN)) {
    const cur = j.currency ?? "";
    salaryDisplay = minN && maxN ? `${minN}–${maxN} ${cur}`.trim()
      : minN ? `Od ${minN} ${cur}`.trim()
      : `Do ${maxN} ${cur}`.trim();
  }
  return {
    id: j.id,
    source_portal: j.source_portal,
    external_id: j.external_id ?? null,
    title: j.title,
    company: j.company ?? null,
    location: j.location ?? null,
    country: j.country ?? null,
    region: j.region ?? null,
    salary_min: minN,
    salary_max: maxN,
    currency: j.currency ?? null,
    salary_normalized_eur: j.salary_normalized_eur ?? null,
    salary_display: salaryDisplay,
    url: j.url,
    job_type: j.job_type ?? null,
    category: j.category ?? null,
    is_seasonal: j.is_seasonal ?? null,
    description: j.description ?? null,
    trust_score: j.trust_score ?? 50,
    data_completeness: j.data_completeness ?? "unknown",
    // stored classification from Archiles (nullable — falls back to regex in getJobSkillClass)
    skill_class: j.skill_class ?? null,
    foreigner_friendly: j.foreigner_friendly ?? null,
    foreigner_signals: j.foreigner_signals ?? null,
  };
}

async function fetchCandidates(
  supabase: any,
  preset: any,
  opts: { includeSparse: boolean; limit: number },
): Promise<CandidateJob[]> {
  let q = supabase
    .from("public_jobs")
    .select(
      "id,source_portal,external_id,title,company,location,country,region,salary,salary_min,salary_max,currency,salary_normalized_eur,url,job_type,category,is_seasonal,description,trust_score,data_completeness,additional_locations,skill_class,foreigner_friendly,foreigner_signals",
    )
    .eq("is_active", true)
    .not("enriched_at", "is", null)
    .order("trust_score", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(opts.limit);

  if (opts.includeSparse) {
    q = q.in("data_completeness", ["complete", "partial", "sparse"]);
  } else {
    q = q.in("data_completeness", ["complete", "partial"]);
  }

  // Only validated plain names reach the filter text (see _shared/countries.ts).
  const countries: string[] = safeCountryList(preset?.preferred_countries);
  if (countries.length > 0) {
    // Allow exact country match OR "Multiple" / "Remote" buckets
    const orParts = [
      `country.in.(${countries.map((c) => `"${c}"`).join(",")})`,
      `country.eq.Multiple`,
      `country.ilike.%Remote%`,
    ];
    q = q.or(orParts.join(","));
  }

  const salaryMin = Number(preset?.salary_min ?? 0);
  if (salaryMin > 0) {
    // Don't exclude unknown salary (NULL) — include with 80% tolerance threshold
    q = q.or(`salary_normalized_eur.is.null,salary_normalized_eur.gte.${Math.round(salaryMin * 0.8)}`);
  }

  const { data, error } = await q;
  if (error) {
    console.error("fetchCandidates error:", error.message);
    return [];
  }
  return (data ?? []).map((row: any) => {
    const c = rowToCandidate(row);
    (c as any).additional_locations = Array.isArray(row.additional_locations) ? row.additional_locations : [];
    return c;
  });
}

async function scoreJobWithAI(
  job: CandidateJob,
  avatar: unknown,
  preset: unknown,
  apiKey: string,
  supabase: any,
): Promise<{
  score: number;
  dimensions: Record<string, number>;
  reasons: string[];
  warnings: string[];
  company_signal: string;
}> {
  const salaryStr =
    job.salary_min || job.salary_max
      ? `${job.salary_min ?? "?"}–${job.salary_max ?? "?"} ${job.currency ?? ""}`.trim()
      : "unknown";
  const descSnippet = job.description ? job.description.slice(0, 600) : "(no description)";
  const prompt = `You are Leslie's job matching engine. Score this job across 5 dimensions (0-100 each) considering BOTH the user's avatar (stable identity) AND their current search preset (what they search for RIGHT NOW).

1. role_match: Does job role match user's job_categories?
2. location_match: Does location match user's target_countries? Bonus for exact city match.
3. seasonality_match: If user wants seasonal AND job is seasonal (or vice versa) = high. Mismatch = low.
4. language_match: Are user's languages_spoken sufficient for this job/country?
5. salary_match: Is salary at or above user's min_salary? Unknown salary = 50.

Calculate "overall" as weighted average: role 35%, location 25%, seasonality 15%, language 15%, salary 10%.

Provide 1-3 "reasons" (positive points, Czech, max 4 words each) and 0-2 "warnings" (concerns, Czech).

Add "company_signal": "established" | "growing" | "unknown" | "warning".

AVATAR: ${JSON.stringify(avatar)}
PRESET: ${JSON.stringify(preset ?? {})}
JOB: ${job.title} @ ${job.company ?? job.source_portal} in ${job.location ?? "?"}, ${job.country ?? "?"}. Salary: ${salaryStr}. Category: ${job.category ?? "?"}. Description: ${descSnippet}

Return ONLY valid JSON:
{"overall":<n>,"dimensions":{"role_match":<n>,"location_match":<n>,"seasonality_match":<n>,"language_match":<n>,"salary_match":<n>},"reasons":[<strings>],"warnings":[<strings>],"company_signal":"established|growing|unknown|warning"}`;

  try {
    const resp = await gatewayFetch(supabase, "https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-3.1-flash-lite",
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!resp.ok) {
      const t = await resp.text();
      console.error("AI error:", resp.status, t.slice(0, 200));
      if (resp.status === 429) throw new Error("rate_limited");
      if (resp.status === 402) throw new Error("payment_required");
      return { score: 50, dimensions: {}, reasons: [], warnings: [], company_signal: "unknown" };
    }
    const data = await resp.json();
    await logAiCall(supabase, {
      function_name: "match-jobs",
      model: "google/gemini-3.1-flash-lite",
      usage: data?.usage ?? null,
    });
    const text: string = data?.choices?.[0]?.message?.content ?? "";
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return { score: 50, dimensions: {}, reasons: [], warnings: [], company_signal: "unknown" };
    const parsed = JSON.parse(m[0]);
    const clamp = (n: unknown) => Math.round(Math.max(0, Math.min(100, Number(n) || 0)));
    const dimensions = {
      role_match: clamp(parsed.dimensions?.role_match),
      location_match: clamp(parsed.dimensions?.location_match),
      seasonality_match: clamp(parsed.dimensions?.seasonality_match),
      language_match: clamp(parsed.dimensions?.language_match),
      salary_match: clamp(parsed.dimensions?.salary_match),
    };
    let overall = clamp(parsed.overall);
    if (!overall) {
      overall = Math.round(
        dimensions.role_match * 0.35 +
          dimensions.location_match * 0.25 +
          dimensions.seasonality_match * 0.15 +
          dimensions.language_match * 0.15 +
          dimensions.salary_match * 0.1,
      );
    }
    const reasons = Array.isArray(parsed.reasons) ? parsed.reasons.slice(0, 3).map(String) : [];
    const warnings = Array.isArray(parsed.warnings) ? parsed.warnings.slice(0, 2).map(String) : [];
    const allowed = new Set(["established", "growing", "unknown", "warning"]);
    const signal = allowed.has(String(parsed.company_signal)) ? String(parsed.company_signal) : "unknown";
    return { score: overall, dimensions, reasons, warnings, company_signal: signal };
  } catch (e) {
    if (gatewayErrorResponse(e, corsHeaders)) throw e;
    if (e instanceof Error && (e.message === "rate_limited" || e.message === "payment_required")) throw e;
    console.error("scoreJobWithAI failed:", e);
    return { score: 50, dimensions: {}, reasons: [], warnings: [], company_signal: "unknown" };
  }
}

const MAX_AI_SCORING = 50;
const SPARSE_FALLBACK_THRESHOLD = 10;
const SPARSE_SCORE_PENALTY = 15;
const MULTI_COUNTRY_SCORE_PENALTY = 12;

// --- Skill-level classification ---------------------------------------------
// Helpers (classifyJobSkill, locationMatchesAnyCountry, MANUAL_CATEGORIES)
// live in ../_shared/skillFilter.ts and are imported above so chat-leslie
// and match-jobs share the SAME classification.

Deno.serve(aiLimited("match", corsHeaders, async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const denied = await requireUserOrSystem(req, corsHeaders);
  if (denied) return denied;

  try {
    const apiKey = Deno.env.get("LOVABLE_API_KEY");
    if (!apiKey) throw new Error("LOVABLE_API_KEY missing");

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(SUPABASE_URL, SERVICE_ROLE);

    const body = await req.json().catch(() => ({}));
    const avatar = body?.avatar;
    const rawPreset = body?.preset;
    // Matches are always stored for a verified user: the signed-in caller, or the
    // user the scheduler names. They are never returned to the caller.
    const system = await isSystemCaller(req);
    const signedIn = system ? null : await getSignedInUser(req);
    const targetUserId: string | null = system
      ? (typeof body?.user_id === "string" ? body.user_id : null)
      : signedIn?.userId ?? null;
    if (!targetUserId) {
      return new Response(JSON.stringify({ error: "user_required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const unusedHeaders = { ...corsHeaders, "Content-Type": "application/json", "x-ai-unused": "1" };
    if (!avatar || typeof avatar !== "object") {
      return new Response(JSON.stringify({ error: "avatar required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // The country list is checked here, on the server, before anything is searched. A list
    // that was sent but holds no usable country is refused instead of searching everywhere.
    const avatarIn = avatar as Record<string, unknown>;
    const avatarCountryInput = Array.isArray(avatarIn.target_countries) ? avatarIn.target_countries : avatarIn.preferred_countries;
    if (countryListUnusable(rawPreset?.preferred_countries) || countryListUnusable(avatarCountryInput)) {
      return new Response(JSON.stringify({ error: "invalid_countries" }), { status: 400, headers: unusedHeaders });
    }
    const preset = rawPreset && typeof rawPreset === "object" && !Array.isArray(rawPreset)
      ? { ...rawPreset, preferred_countries: safeCountryList(rawPreset.preferred_countries) }
      : null;

    // Guard against fully-unconstrained searches that would scan the whole
    // 23k-job universe and time out. Require AT LEAST one country or one
    // job-type signal on either the preset or the avatar.
    const presetCountries: string[] = preset?.preferred_countries ?? [];
    const avatarObj = avatar as Record<string, unknown>;
    const avatarCountries: string[] = safeCountryList(avatarCountryInput);
    const avatarCategories: string[] = Array.isArray(avatarObj.job_categories)
      ? (avatarObj.job_categories as unknown[]).filter((c): c is string => typeof c === "string" && c.trim().length > 0)
      : [];
    const presetCategories: string[] = Array.isArray(preset?.job_categories)
      ? preset.job_categories.filter((c: unknown) => typeof c === "string" && c.trim().length > 0)
      : [];
    const skillLevel: string = typeof preset?.skill_level === "string"
      ? String(preset.skill_level).toLowerCase().trim()
      : "";
    const hasAnyConstraint =
      presetCountries.length > 0 ||
      avatarCountries.length > 0 ||
      presetCategories.length > 0 ||
      avatarCategories.length > 0 ||
      (typeof avatarObj.profession === "string" && avatarObj.profession.trim().length > 0);
    if (!hasAnyConstraint) {
      return new Response(
        JSON.stringify({
          added: 0, count: 0,
          empty_preset: true,
          message: "Doplň prosím alespoň zemi nebo typ práce do svého presetu — bez toho ti Leslie neumí najít relevantní nabídky.",
          debug: { reason: "no_country_no_category", source: "public_jobs" },
        }),
        { headers: unusedHeaders, status: 200 },
      );
    }

    // 1) Pull quality candidates (complete + partial)
    let candidates = await fetchCandidates(supabase, preset ?? {}, { includeSparse: false, limit: 100 });
    let sparseFallbackUsed = false;
    const sparseIds = new Set<string>();

    // 5) Sparse fallback if too few candidates
    if (candidates.length < SPARSE_FALLBACK_THRESHOLD) {
      sparseFallbackUsed = true;
      const withSparse = await fetchCandidates(supabase, preset ?? {}, { includeSparse: true, limit: 100 });
      const existing = new Set(candidates.map((c) => c.id));
      for (const c of withSparse) {
        if (!existing.has(c.id)) {
          candidates.push(c);
          if (c.data_completeness === "sparse") sparseIds.add(c.id);
        }
      }
    }

    // 1b) Geo post-filter for Multiple-country / Remote / unknown-country jobs.
    // The DB query lets `country='Multiple'` and `Remote%` through so we don't
    // miss truly multinational postings — but we must drop the ones whose real
    // locations are nowhere near the user's preferred countries (Airbnb Tokyo
    // for a DACH preset, etc.).
    const preferredCountries: string[] = presetCountries.length > 0
      ? presetCountries
      : avatarCountries;
    const multiCountryIds = new Set<string>();
    if (preferredCountries.length > 0) {
      candidates = candidates.filter((c) => {
        const ctry = (c.country ?? "").toLowerCase();
        const isExact = preferredCountries.some(
          (pc) => pc.toLowerCase() === ctry,
        );
        if (isExact) return true;
        // For Multiple/Remote/null, require a location hit on the preferred set.
        const ok = locationMatchesAnyCountry(c, preferredCountries);
        if (ok) multiCountryIds.add(c.id);
        return ok;
      });
    }

    // ---- SKILL-LEVEL HARD FILTER ----
    // Manual is a HARD constraint. We'd rather show fewer relevant manual jobs
    // (even with unknown salary) than pad the list with engineers/managers.
    // Relax cascade for skill_level="manual":
    //   1. salary  — already lenient (NULL allowed in fetchCandidates).
    //   2. country — relax NEXT if needed (re-fetch without country).
    //   3. skill_level — NEVER relaxed.
    let skillRelaxedCountry = false;
    let skillFilteredOutCount = 0;
    if (skillLevel === "manual") {
      const before = candidates.length;
      const skillCounts: Record<SkillClass, number> = { manual: 0, skilled: 0, management: 0, unknown: 0 };
      for (const c of candidates) skillCounts[getJobSkillClass(c as any)]++;
      candidates = candidates.filter((c) => {
        const cls = getJobSkillClass(c as any);
        // Strict: "unknown" is EXCLUDED for manual seekers — better few
        // certain-manual results than leaked specialists/strategists.
        return cls === "manual";
      });
      skillFilteredOutCount = before - candidates.length;
      console.log("match-jobs skill filter (manual):", skillCounts, "kept=", candidates.length);

      // If we wiped out too much, relax COUNTRY (not skill) and try again.
      if (candidates.length < SPARSE_FALLBACK_THRESHOLD && preferredCountries.length > 0) {
        skillRelaxedCountry = true;
        const widened = await fetchCandidates(supabase, { ...preset, preferred_countries: [] }, { includeSparse: true, limit: 100 });
        const have = new Set(candidates.map((c) => c.id));
        for (const c of widened) {
          if (have.has(c.id)) continue;
          const cls = getJobSkillClass(c as any);
          if (cls === "manual") {
            candidates.push(c);
            if (c.data_completeness === "sparse") sparseIds.add(c.id);
          }
        }
      }
    } else if (skillLevel === "skilled" || skillLevel === "management") {
      candidates = candidates.filter((c) => {
        const cls = getJobSkillClass(c as any);
        return cls === skillLevel || cls === "unknown";
      });
    }

    const candidateCount = candidates.length;
    const toScore = candidates.slice(0, MAX_AI_SCORING);

    if (toScore.length === 0) {
      return new Response(
        JSON.stringify({
          added: 0, count: 0,
          debug: { candidate_count: 0, scored_count: 0, sparse_fallback_used: sparseFallbackUsed, source: "public_jobs" },
        }),
        { headers: unusedHeaders },
      );
    }

    const budget = await hasBudgetRemaining(supabase);
    if (!budget.ok) {
      return new Response(
        JSON.stringify({ added: 0, count: 0, budget_blocked: true, message: BUDGET_BLOCKED_MESSAGE_CS }),
        { headers: unusedHeaders, status: 200 },
      );
    }

    const results = await Promise.all(
      toScore.map((j) => scoreJobWithAI(j, avatar, preset ?? null, apiKey, supabase)),
    );

    const matches = toScore
      .map((job, i) => {
        const r = results[i] ?? { score: 50, dimensions: {}, reasons: [], warnings: [], company_signal: "unknown" };
        const isSparse = sparseIds.has(job.id);
        const isMulti = multiCountryIds.has(job.id);
        const penalty =
          (isSparse ? SPARSE_SCORE_PENALTY : 0) +
          (isMulti ? MULTI_COUNTRY_SCORE_PENALTY : 0);
        const score = Math.max(0, Math.min(100, r.score - penalty));
        const warnings = [...r.warnings];
        if (isSparse) warnings.unshift("Omezené informace");
        return {
          id: job.id,
          title: job.title,
          company: job.company,
          location: job.location,
          country: job.country,
          salary_display: job.salary_display,
          url: job.url,
          source_portal: job.source_portal,
          score,
          reasons: r.reasons,
          dimensions: r.dimensions,
          warnings,
          company_signal: r.company_signal,
          category: job.category,
          is_seasonal: job.is_seasonal,
          data_completeness: job.data_completeness,
          limited_info: isSparse,
        };
      })
      .filter((m) => m.score >= (skillLevel === "manual" ? 40 : 50))
      .sort((a, b) => b.score - a.score);

    // Store the result on the server; the app reads it back through get_my_matches,
    // which decides per plan what each card may contain.
    let presetId: string | null = null;
    if (typeof preset?.id === "string") {
      const { data: own } = await supabase.from("user_presets").select("id")
        .eq("id", preset.id).eq("user_id", targetUserId).maybeSingle();
      presetId = own?.id ?? null;
    }
    const scoredAt = new Date().toISOString();
    const rows = matches.map((m) => ({
      user_id: targetUserId,
      preset_id: presetId,
      job_title: m.title ?? "",
      job_location: m.location ?? null,
      job_country: m.country ?? null,
      job_salary: m.salary_display ?? null,
      job_url: m.url,
      source_portal: m.source_portal ?? null,
      score: m.score ?? 0,
      reasons: m.reasons ?? [],
      is_active: true,
      category: m.category ?? null,
      is_seasonal: m.is_seasonal ?? null,
      score_dimensions: m.dimensions ?? {},
      warnings: m.warnings ?? [],
      company_signal: m.company_signal ?? "unknown",
      scored_at: scoredAt,
    }));
    let added = 0;
    if (rows.length > 0) {
      const replace = system && body?.replace === true;
      // A result belongs to one preset: the same offer may be stored once per
      // preset with that preset's own score, never shared between presets.
      const stored = supabase.from("cached_matches").select("job_url")
        .eq("user_id", targetUserId).in("job_url", rows.map((r) => r.job_url));
      const { data: existing } = await (presetId
        ? stored.eq("preset_id", presetId) : stored.is("preset_id", null));
      const seen = new Set((existing ?? []).map((r: { job_url: string }) => r.job_url));
      added = rows.filter((r) => !seen.has(r.job_url)).length;
      if (replace && presetId) {
        await supabase.from("cached_matches").update({ is_active: false })
          .eq("user_id", targetUserId).eq("preset_id", presetId);
      }
      const { error: saveErr } = await supabase.from("cached_matches")
        .upsert(rows, { onConflict: "user_id,preset_id,job_url", ignoreDuplicates: !replace });
      if (saveErr) {
        console.error("match-jobs save failed:", saveErr.message);
        throw new Error("save_failed");
      }
    }

    return new Response(
      JSON.stringify({
        added,
        count: matches.length,
        total_fetched: candidateCount,
        debug: {
          source: "public_jobs",
          candidate_count: candidateCount,
          scored_count: toScore.length,
          matches_above_50: matches.length,
          sparse_fallback_used: sparseFallbackUsed,
          sparse_in_pool: sparseIds.size,
          skill_level: skillLevel || null,
          skill_filtered_out: skillFilteredOutCount,
          skill_relaxed_country: skillRelaxedCountry,
        },
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    const gatewayResponse = gatewayErrorResponse(e, corsHeaders);
    if (gatewayResponse) return gatewayResponse;
    const msg = e instanceof Error ? e.message : String(e);
    const status = msg === "rate_limited" ? 429 : msg === "payment_required" ? 402 : 500;
    console.error("match-jobs error:", msg);
    return new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
}));