import type { Context, QualityJob, Reason } from "./types.ts";
import { countryCode, explicitLocationCountries, fresh, METHODOLOGY, normalized, text, timestamp } from "./methodology.ts";
export type FieldState = "PRESENT" | "MISSING_CATALOG" | "UNAVAILABLE_ORIGINAL" | "INVALID" | "UNCERTAIN";
export interface FieldObservation { field: string; state: FieldState; originalCoverage: "CHECKED_VALUE" | "CHECKED_ABSENCE" | "NOT_CHECKED" }
export interface DataIndicator {
  methodology: string; fields: FieldObservation[]; totalFields: number; present: number; missing: number;
  unavailableOriginal: number; invalid: number; uncertain: number; originalFieldsCovered: number; uncertainty: string[];
}
export function verifiedAccuracy(correct:number,checked:number,relevant:number) {
  if(![correct,checked,relevant].every(Number.isInteger)||correct<0||checked<correct||relevant<checked) throw new Error("Invalid accuracy counts");
  return {correct,checked,relevant,accuracyAmongVerified:checked ? correct/checked*100:null,verificationCoverage:relevant ? checked/relevant*100:null,scope:"ONLY_ACTUALLY_VERIFIED_FIELDS"};
}
export interface Indicators {
  completeness: DataIndicator;
  correctness: { methodology: string; checkedInvariants: string[]; contradictionCodes: string[]; verifiedAccuracy: ReturnType<typeof verifiedAccuracy>; originalComparisons: {checked: number; agreements: number; contradictions: number; unchecked: number}; conclusion: "CONTRADICTIONS_FOUND" | "NO_CONTRADICTIONS_IN_CHECKED_FIELDS" | "UNVERIFIED"; uncertainty: string[] };
  availability: {methodology: string; conclusion: "CONFIRMED_ACTIVE" | "CONFIRMED_EXPIRED" | "UNUSABLE_LINK" | "UNVERIFIED"; freshOfferEvidence: boolean; contentIdentityConfirmed: boolean; uncertainty: string[]};
  abroadInformation: DataIndicator;
  distinction: { dataCondition: "DEMONSTRATED_ISSUES" | "INCOMPLETE_DATA" | "NO_DEMONSTRATED_ISSUES"; verification: "VERIFIED" | "NOT_SUFFICIENTLY_VERIFIED"; suspectedIssueCodes: string[] };
}
export const COMPARISON_FORMAT = Object.freeze({version:"2C.1-comparison-v1",goldStandardVersion:"LESLIE-GOLD-STANDARD-v1.0",comparisonStatus:"SHADOW_REFERENCE_ONLY",parametersProvisional:true});
export function buildIndicators(job: QualityJob, context: Context, reasons: readonly Reason[], linkVerified: boolean): Indicators {
  const now=timestamp(context.now)!;
  const original=context.original;
  const checked=!!original && original.jobId===job.id && fresh(original.checkedAt,now);
  const presentArray=(v:unknown)=>Array.isArray(v) && v.length>0;
  const raw=job.raw_data ?? {};
  const values:Record<string,boolean>={
    title:!!text(job.title),company:!!text(job.company),description:text(job.description).length>=METHODOLOGY.minDescriptionCharacters,
    country:!!text(job.country) && !["remote","global","multiple","worldwide"].includes(normalized(job.country)),location:!!text(job.location),
    salary:job.salary_min!=null || job.salary_max!=null,currency:!!text(job.currency),salary_period:!!text(raw.salary_period),
    job_type:!!text(job.job_type),posted_at:!!text(job.posted_at),working_hours:!!text(raw.working_hours),
    accommodation:!!text(job.accommodation) && !["unclear","unknown"].includes(normalized(job.accommodation)),
    benefits:presentArray(job.benefits),language_requirements:presentArray(job.language_requirements),
  };
  const observe=(field:string):FieldObservation=>{
    const invalid=reasons.some(r=>r.field===field && r.kind==="invalid");
    const unavailable=checked && !!original?.unavailable?.includes(field);
    const valueChecked=checked && ["title","company","country"].includes(field) && !!text(original?.[field as "title"|"company"|"country"]);
    const uncertain=(field==="salary" && !!job.salary_is_estimated) || (field==="country" && values.country && !countryCode(job.country));
    return {field,state:invalid ? "INVALID" : uncertain ? "UNCERTAIN" : values[field] ? "PRESENT" : unavailable ? "UNAVAILABLE_ORIGINAL" : "MISSING_CATALOG",originalCoverage:valueChecked ? "CHECKED_VALUE" : unavailable ? "CHECKED_ABSENCE" : "NOT_CHECKED"};
  };
  const make=(fields:string[],method:string):DataIndicator=>{
    const observations=fields.map(observe);
    const count=(state:FieldState)=>observations.filter(f=>f.state===state).length;
    return {methodology:method,fields:observations,totalFields:fields.length,present:count("PRESENT"),missing:count("MISSING_CATALOG"),unavailableOriginal:count("UNAVAILABLE_ORIGINAL"),invalid:count("INVALID"),uncertain:count("UNCERTAIN"),originalFieldsCovered:observations.filter(f=>f.originalCoverage!=="NOT_CHECKED").length,uncertainty:["Catalog presence is not confirmation of truth","Missing catalog fields are not assumed absent in the original","Optional missing benefits are not automatic quality failures"]};
  };
  const invariants:string[]=[];
  if (job.salary_min!=null || job.salary_max!=null) invariants.push("salary_positive_finite","currency_format");
  if (job.salary_min!=null && job.salary_max!=null) invariants.push("salary_range_order");
  if (countryCode(job.country) && explicitLocationCountries(job.location).length===1) invariants.push("explicit_location_country_consistency");
  if (job.posted_at) invariants.push("publication_date_valid_not_future");
  if (job.expiry_date || raw.expiry_date) invariants.push("expiry_date_format");
  const comparisons={checked:0,agreements:0,contradictions:0,unchecked:3};
  if (checked) for (const field of ["title","company","country"] as const) {
    if (!text(original![field]) || !text(job[field]) || (field==="country" && (!countryCode(original![field]) || !countryCode(job[field])))) continue;
    comparisons.checked++;comparisons.unchecked--;
    const same=field==="country" ? countryCode(original![field])===countryCode(job[field]) : normalized(original![field])===normalized(job[field]);
    if (same) comparisons.agreements++;else comparisons.contradictions++;
  }
  const contradictions=[...new Set(reasons.filter(r=>r.kind==="invalid" && r.field!=="url").map(r=>r.code))];
  const expired=reasons.some(r=>["offer_expired","expiry_date_passed"].includes(r.code));
  const unsafe=reasons.some(r=>r.code==="url_unusable");
  const bound=!!context.link && context.link.jobId===job.id && context.link.requestedUrl===job.url && fresh(context.link.checkedAt,now) && context.link.scope==="detail";
  const completeness=make(Object.keys(values),"catalog-field-inventory-v1");
  return {
    completeness,
    correctness:{methodology:"explicit-invariants-and-offer-bound-original-comparison-v1",verifiedAccuracy:verifiedAccuracy(comparisons.agreements,comparisons.checked,14),checkedInvariants:invariants,contradictionCodes:contradictions,originalComparisons:comparisons,conclusion:contradictions.length ? "CONTRADICTIONS_FOUND" : invariants.length || comparisons.checked ? "NO_CONTRADICTIONS_IN_CHECKED_FIELDS" : "UNVERIFIED",uncertainty:["No overall percentage of correctness is calculated","Verified accuracy is only the compared fields, always paired with coverage","Passing internal invariants does not establish original truth","Original comparisons cover only explicitly observed title, company and country","No legal compliance or jurisdiction registry is applied"]},
    availability:{methodology:"fresh-detail-status-plus-content-identity-v1",conclusion:expired ? "CONFIRMED_EXPIRED" : unsafe ? "UNUSABLE_LINK" : linkVerified ? "CONFIRMED_ACTIVE" : "UNVERIFIED",freshOfferEvidence:bound,contentIdentityConfirmed:linkVerified,uncertainty:linkVerified ? ["Current confirmation is time-bound, not a future guarantee"] : ["200 alone is not proof; missing evidence is not proof of poor quality"]},
    abroadInformation:make(["country","location","salary","currency","salary_period","job_type","working_hours","accommodation","benefits","language_requirements"],"abroad-information-inventory-v1"),
    distinction:{dataCondition:contradictions.length ? "DEMONSTRATED_ISSUES" : completeness.missing || completeness.uncertain ? "INCOMPLETE_DATA" : "NO_DEMONSTRATED_ISSUES",verification:linkVerified ? "VERIFIED" : "NOT_SUFFICIENTLY_VERIFIED",suspectedIssueCodes:reasons.filter(r=>r.kind==="unverified" && r.field!=="url").map(r=>r.code)},
  };
}
