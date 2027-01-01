import { COMPARISON_FORMAT } from "./indicators.ts";
import { evaluateJob } from "./evaluate.ts";
import { findDuplicates } from "./duplicates.ts";
import { STATUSES, type Context, type Evaluation, type QualityJob } from "./types.ts";
import { METHODOLOGY } from "./methodology.ts";
export function aggregate(rows: Iterable<{ job: QualityJob; evaluation: Evaluation }>) {
  const empty = () => ({ total: 0, statuses: Object.fromEntries(STATUSES.map(s => [s, 0])) as Record<string,number>, reasons: {} as Record<string,number>, evidenceKinds: {} as Record<string,number>, linkVerified: 0, originalChecked: 0, indicators: {completeness:{totalFields:0,present:0,missing:0,unavailableOriginal:0,invalid:0,uncertain:0,originalFieldsCovered:0},abroadInformation:{totalFields:0,present:0,missing:0,unavailableOriginal:0,invalid:0,uncertain:0,originalFieldsCovered:0},correctness:{checkedInvariants:0,originalComparisons:0,originalAgreements:0,originalContradictions:0,offersWithContradictions:0},availability:{} as Record<string,number>,gold:{scored:0,unscored:0,preliminary:0,scoreSum:0,recommendations:{} as Record<string,number>,gates:{} as Record<string,number>,criteria:{relevant:0,assessed:0,documented:0},areas:{} as Record<string,{offers:number,scored:number,pointsSum:number,relevant:number,assessed:number,documented:number}>},dataCondition:{} as Record<string,number>} });
  const total = empty(), sources: Record<string,ReturnType<typeof empty>> = {}, countries: Record<string,ReturnType<typeof empty>> = {};
  for (const {job,evaluation:e} of rows) for (const target of [total, sources[job.source_portal ?? "UNKNOWN"] ??= empty(), countries[job.country ?? "UNKNOWN"] ??= empty()]) {
    target.total++; target.statuses[e.status]++; target.linkVerified += Number(e.linkVerified); target.originalChecked += Number(e.originalChecked);
    for (const dimension of ["completeness","abroadInformation"] as const) for (const key of ["totalFields","present","missing","unavailableOriginal","invalid","uncertain","originalFieldsCovered"] as const) target.indicators[dimension][key]+=e.indicators[dimension][key];
    const c=e.indicators.correctness; target.indicators.correctness.checkedInvariants+=c.checkedInvariants.length;
    target.indicators.correctness.originalComparisons+=c.originalComparisons.checked;
    target.indicators.correctness.originalAgreements+=c.originalComparisons.agreements;
    target.indicators.correctness.originalContradictions+=c.originalComparisons.contradictions;
    target.indicators.correctness.offersWithContradictions+=Number(c.contradictionCodes.length>0);
    const availability=e.indicators.availability.conclusion,condition=e.indicators.distinction.dataCondition;
    target.indicators.availability[availability]=(target.indicators.availability[availability] ?? 0)+1;
    target.indicators.dataCondition[condition]=(target.indicators.dataCondition[condition] ?? 0)+1;
    const gold=e.gold; target.indicators.gold.scored+=Number(gold.score!==null);target.indicators.gold.unscored+=Number(gold.score===null);target.indicators.gold.preliminary+=Number(gold.preliminary);target.indicators.gold.scoreSum+=gold.score ?? 0;
    for(const key of ["relevant","assessed","documented"] as const) target.indicators.gold.criteria[key]+=gold.scoreCoverage[key];
    const recommendation=gold.publishRecommendation;target.indicators.gold.recommendations[recommendation]=(target.indicators.gold.recommendations[recommendation] ?? 0)+1;
    for(const gate of gold.gates) target.indicators.gold.gates[`${gate.code}:${gate.state}`]=(target.indicators.gold.gates[`${gate.code}:${gate.state}`] ?? 0)+1;
    for(const area of gold.areas) {const a=target.indicators.gold.areas[area.id] ??= {offers:0,scored:0,pointsSum:0,relevant:0,assessed:0,documented:0};a.offers++;a.scored+=Number(area.points!==null);a.pointsSum+=area.points ?? 0;a.relevant+=area.relevant;a.assessed+=area.assessed;a.documented+=area.documented;}
    for (const r of e.reasons) { target.reasons[r.code] = (target.reasons[r.code] ?? 0) + 1; target.evidenceKinds[r.kind] = (target.evidenceKinds[r.kind] ?? 0) + 1; }
  }
  return { total, sources, countries };
}
export function evaluateShadow(jobs: readonly QualityJob[], now: string, evidence: Readonly<Record<string, Omit<Context,"now"|"duplicates">>> = {}) {
  if (new Set(jobs.map(j => j.id)).size !== jobs.length) throw new Error("Repeated ids in shadow input");
  const duplicates = findDuplicates(jobs);
  const evaluations = (function* () { for (const job of jobs) yield {job,evaluation:evaluateJob(job,{...evidence[job.id],now,duplicates:duplicates.get(job.id)})}; })();
  return { methodology: METHODOLOGY, comparison: COMPARISON_FORMAT, indicatorMethodologies: ["catalog-field-inventory-v1","explicit-invariants-and-offer-bound-original-comparison-v1","fresh-detail-status-plus-content-identity-v1","abroad-information-inventory-v1"], uncertainty: ["No overall correctness percentage; verified accuracy is paired with coverage", "Catalog presence is not original truth", "Full-catalog link evidence coverage may be zero", "Working parameters require calibration against the approved Gold Standard"], evaluatedAt: now, ...aggregate(evaluations) };
}
/** Advance by returned cursor, never by an assumed API response cap. */
export async function readPages<T extends { id: string }>(read: (after: string | null) => Promise<T[]>, maxPages = 10000): Promise<{ rows: T[]; complete: boolean; error?: string }> {
  const rows: T[] = []; let after: string | null = null;
  try {
    for (let page = 0; page < maxPages; page++) {
      const batch = await read(after);
      if (!batch.length) return {rows,complete:true};
      if (batch.some((r,i) => !r.id || r.id <= (i ? batch[i-1].id : after ?? ""))) throw new Error("Non-increasing page cursor");
      rows.push(...batch); after = batch[batch.length-1].id;
    }
    return {rows,complete:false,error:"page_budget_exhausted"};
  } catch { return {rows,complete:false,error:"read_failed_or_invalid_cursor"}; }
}

/** Offer-bound comparison records without names, URLs, descriptions, contacts or user data. */
export function* comparisonRecords(jobs: readonly QualityJob[], now: string, evidence: Readonly<Record<string,Omit<Context,"now"|"duplicates">>>={}) {
  const duplicates=findDuplicates(jobs);
  for (const job of jobs) {
    const e=evaluateJob(job,{...evidence[job.id],now,duplicates:duplicates.get(job.id)});
    yield {comparisonFormat:COMPARISON_FORMAT.version,goldStandardVersion:"LESLIE-GOLD-STANDARD-v1.0",methodologyVersion:e.methodologyVersion,parametersProvisional:true,jobId:job.id,source:job.source_portal ?? null,country:job.country ?? null,checkedAt:now,status:e.status,reasonCodes:e.reasons.map(r=>r.code),indicators:e.indicators,gold:{...e.gold,areas:e.gold.areas.map(({criteria,...area})=>({...area,criteria:criteria.map(({id,state,fulfilled})=>({id,state,fulfilled}))}))}};
  }
}
