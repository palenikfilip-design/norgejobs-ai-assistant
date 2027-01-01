import { evaluateGold, goldFact } from "./goldStandard.ts";
import { buildIndicators } from "./indicators.ts";
import type { Context, Evaluation, QualityJob, Reason } from "./types.ts";
import { countryCode, explicitLocationCountries, fresh, METHODOLOGY, normalized, safeWebUrl, text, timestamp } from "./methodology.ts";

export function evaluateJob(job: QualityJob, context: Context): Evaluation {
  const now = timestamp(context.now);
  if (now === null) throw new Error("Explicit valid evaluation time required");
  if (!job.id) throw new Error("Offer id required");
  const reasons: Reason[] = [];
  let review = false, enrichment = false, rejected = false, expired = false;
  const original = context.original;
  const originalChecked = !!original && original.jobId === job.id && fresh(original.checkedAt, now);
  const add = (code: string, field: string, kind: Reason["kind"], severity: Reason["severity"] = "warning", source = "catalog") => {
    reasons.push({ code, field, kind, severity, source });
  };
  const missing = (field: string) => {
    enrichment = true;
    add(`${field}_missing`, field, originalChecked && original?.unavailable?.includes(field) ? "unavailable_original" : "missing_catalog", "warning", originalChecked && original?.unavailable?.includes(field) ? original.source : "catalog");
  };
  const internalEmployerLink=job.source_portal==="employer" && /^\/company\/[a-zA-Z0-9_-]+(?:\?job=[0-9a-f-]{36})?$/.test(job.url ?? "");
  if (!safeWebUrl(job.url) && !internalEmployerLink) { rejected = true; add("url_unusable", "url", "invalid", "error"); }
  const link = context.link;
  const bound = !!link && link.jobId === job.id && link.requestedUrl === job.url && fresh(link.checkedAt, now);
  const detail = bound && link?.scope === "detail";
  const linkVerified = !!detail && link?.status === 200 && link.identityMatched === true && link.content === "job";
  if (detail && (link?.status === 404 || link?.status === 410 || (link?.status === 200 && link?.identityMatched && link.content === "closed"))) {
    expired = true; add("offer_expired", "url", "documented", "error", link!.source);
  } else if (detail && link?.status === 200 && link?.identityMatched && link.content === "not_job") {
    rejected = true; add("not_job", "url", "documented", "error", link.source);
  }
  if (!linkVerified && !expired && !rejected) {
    add(link?.status === 429 && bound ? "http_429_unverified" : "link_unverified", "url", "unverified", "warning", bound ? link!.source : "no_fresh_offer_evidence");
  }
  if (linkVerified) add("link_content_confirmed", "url", "documented", "info", link!.source);
  const expiry = job.expiry_date ?? job.raw_data?.expiry_date;
  if (expiry != null) {
    const date = timestamp(expiry);
    if (date === null) { review = true; add("expiry_date_invalid", "expiry_date", "invalid"); }
    else if (date + (/^\d{4}-\d{2}-\d{2}$/.test(String(expiry)) ? 86400000 : 0) <= now) { expired = true; add("expiry_date_passed", "expiry_date", "documented", "error"); }
  }
  if (!text(job.title) || ["job", "position", "unknown", "n/a"].includes(normalized(job.title))) missing("title");
  if (!text(job.company)) missing("company");
  else if (["remotive", "the muse", "weworkremotely"].includes(normalized(job.company)) || normalized(job.company) === normalized(job.source_portal?.replace(/^portal:/, ""))) {
    review = true; add("employer_may_be_aggregator", "company", "unverified");
  }
  if (text(job.description).length < METHODOLOGY.minDescriptionCharacters) missing("description");
  const country = countryCode(job.country);
  if (!text(job.country) || ["remote", "global", "multiple", "worldwide"].includes(normalized(job.country))) missing("country");
  else if (!country) add("country_not_in_methodology", "country", "unverified");
  if (!text(job.location)) missing("location");
  const locationCountries = explicitLocationCountries(job.location);
  if (country && locationCountries.length === 1 && locationCountries[0] !== country) {
    review = true; add("location_country_conflict", "country", "invalid", "error");
  }
  if (originalChecked) {
    for (const field of ["company", "title"] as const) {
      if (text(original![field]) && text(job[field]) && normalized(original![field]) !== normalized(job[field])) {
        review = true; add(`${field}_original_conflict`, field, "invalid", "error", original!.source);
      }
    }
    const origCountry = countryCode(original?.country);
    if (country && origCountry && country !== origCountry) { review = true; add("country_original_conflict", "country", "invalid", "error", original!.source); }
  }
  const min = job.salary_min, max = job.salary_max;
  const hasAmount = min != null || max != null;
  if (hasAmount && [min, max].some(n => n != null && (typeof n !== "number" || !Number.isFinite(n) || n <= 0))) {
    review = true; add("salary_amount_invalid", "salary", "invalid", "error");
  }
  if (min != null && max != null && min > max) { review = true; add("salary_range_reversed", "salary", "invalid", "error"); }
  if (!hasAmount) add(text(job.salary) ? "salary_text_not_structured" : "salary_missing", "salary", originalChecked && original?.unavailable?.includes("salary") ? "unavailable_original" : "missing_catalog", "info", originalChecked ? original!.source : "catalog");
  if (job.salary_is_estimated) add("salary_estimated_not_documented", "salary", "unverified", "info");
  if (!hasAmount || job.salary_is_estimated) {
    const exception=goldFact(job,context,"external_salary_exception");
    if(job.source_portal==="employer" || exception.state!=="DOCUMENTED" || exception.value!==true) {
      enrichment=true;add("salary_needs_enrichment_or_review","salary","unverified");
    }
  }
  if (hasAmount && !/^[A-Z]{3}$/.test(job.currency ?? "")) { review = true; add("salary_currency_unknown", "currency", "unverified"); }
  if (hasAmount && !text(job.raw_data?.salary_period)) add("salary_period_unknown", "salary_period", "unverified");
  if (!hasAmount && text(job.raw_data?.salary_period)) add("salary_period_without_amount", "salary_period", "missing_catalog");
  if (!text(job.job_type)) add("work_type_unknown", "job_type", "missing_catalog", "info");
  for (const field of ["accommodation", "benefits", "language_requirements", "working_hours"] as const) {
    const value = field === "working_hours" ? job.raw_data?.working_hours : job[field];
    if (value == null || value === "unclear" || value === "" || (Array.isArray(value) && !value.length)) {
      add(`${field}_unknown`, field, originalChecked && original?.unavailable?.includes(field) ? "unavailable_original" : "missing_catalog", "info");
    }
  }
  const posted = timestamp(job.posted_at);
  const ageDays = posted === null ? null : Math.floor((now - posted) / 86400000);
  if (job.posted_at && (posted === null || posted > now)) { review = true; add("posted_date_invalid", "posted_at", "invalid"); }
  else if (posted === null) add("posted_date_unknown", "posted_at", "missing_catalog", "info");
  else if (ageDays! > METHODOLOGY.reviewAgeDays) { review = true; add("offer_old_review", "posted_at", "documented"); }
  if (context.duplicates?.exact?.length) { review = true; add("exact_duplicate", "identity", "documented"); }
  if (context.duplicates?.probable?.length) { review = true; add("probable_duplicate", "identity", "unverified"); }
  const status = expired ? "EXPIRED" : rejected ? "REJECTED" : review ? "NEEDS_REVIEW" : !linkVerified ? "UNVERIFIED" : enrichment ? "NEEDS_ENRICHMENT" : "APPROVED";
  return { jobId: job.id, status, reasons, methodologyVersion: METHODOLOGY.version, checkedAt: context.now, gold:evaluateGold(job,context,linkVerified,status,reasons.map(r=>r.code)), indicators: buildIndicators(job,context,reasons,linkVerified), originalChecked, linkVerified, ageDays };
}
