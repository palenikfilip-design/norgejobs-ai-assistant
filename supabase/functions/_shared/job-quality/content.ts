import { identityUrl } from "./duplicates.ts";
import type { LinkEvidence, OriginalEvidence, QualityJob } from "./types.ts";
import { normalized, text, timestamp } from "./methodology.ts";
/** Conservative evidence adapter. A generic HTTP 200 page is never an approval. */
export function inspectContent(job: QualityJob, response: { status: number | null; body: string; finalUrl: string; checkedAt: string; source: string }): { link: LinkEvidence; original?: OriginalEvidence } {
  const link: LinkEvidence = { checkedAt:response.checkedAt, scope:"detail", status:response.status, content:"unknown", source:response.source, jobId:job.id, requestedUrl:job.url ?? "", identityMatched:false };
  if (response.status !== 200) { link.content = response.status === 429 || response.status === 403 ? "blocked" : "unknown"; return {link}; }
  if (identityUrl(response.finalUrl) !== identityUrl(job.url ?? "")) { link.content="generic"; return {link}; }
  const candidates: Record<string,unknown>[] = [];
  const collect = (v: unknown) => {
    if (Array.isArray(v)) { v.forEach(collect); return; }
    if (!v || typeof v!=="object") return;
    const obj=v as Record<string,unknown>;
    if (obj["@type"] === "JobPosting" || (Array.isArray(obj["@type"]) && obj["@type"].includes("JobPosting"))) candidates.push(obj);
    if (obj["@graph"]) collect(obj["@graph"]);
  };
  for (const match of response.body.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { collect(JSON.parse(match[1])); } catch { /* malformed metadata cannot establish identity */ }
  }
  for (const d of candidates) {
    if (typeof d.url === "string" && identityUrl(d.url) !== identityUrl(job.url ?? "")) continue;
    const org = d.hiringOrganization as {name?:string} | undefined;
    if (!normalized(job.title) || !normalized(job.company) || normalized(d.title)!==normalized(job.title) || normalized(org?.name)!==normalized(job.company)) continue;
    link.identityMatched=true; link.content="job";
    const through=timestamp(d.validThrough);
    const now=timestamp(response.checkedAt);
    if (through!==null && now!==null && through + (/^\d{4}-\d{2}-\d{2}$/.test(String(d.validThrough)) ? 86400000:0) <= now) link.content="closed";
    const locations=Array.isArray(d.jobLocation) ? d.jobLocation : d.jobLocation ? [d.jobLocation] : [];
    const countries=[...new Set(locations.map((l:{address?:{addressCountry?:unknown}}) => l.address?.addressCountry).filter((c:unknown) => typeof c==="string"))];
    return {link, original:{checkedAt:response.checkedAt,jobId:job.id,source:response.source,title:text(d.title),company:text(org?.name),country:countries.length===1 ? countries[0] as string:undefined}};
  }
  link.content="generic";
  return {link};
}
