import type { Context, QualityJob } from "./types.ts";
import { fresh, normalized, text, timestamp } from "./methodology.ts";
export type GoldFactState = "DOCUMENTED" | "MISSING_CATALOG" | "UNAVAILABLE_ORIGINAL" | "UNVERIFIED" | "CONFLICT" | "ESTIMATED" | "NOT_APPLICABLE";
export interface GoldFact {jobId:string;state:GoldFactState;value?:unknown;source?:string;reference?:string;checkedAt?:string;method?:string;reason?:string}
export const GOLD_VERSION="LESLIE-GOLD-STANDARD-v1.0";
/** Explicit Foundation operationalisation of the owner's five areas; never claims extra legal rules. */
export const GOLD_AREAS = [
  {id:"identity",weight:20,criteria:["original_id","original_link","source","title","employer","employer_type","country","location_or_documented_remote","meaningful_description","application_method","current_offer_evidence","acquired_and_verified_dates"]},
  {id:"truth_traceability",weight:25,criteria:["field_provenance","original_identity_match","original_country_consistency","original_salary_consistency","source_use_permission","no_unresolved_fraud","no_unresolved_duplicate","not_test_offer"]},
  {id:"conditions_requirements",weight:20,criteria:["employment_type","workload","guaranteed_hours","working_schedule","contract_type","contract_duration","start_date","end_date_or_indefinite","application_deadline","required_experience","required_skills","required_languages","mandatory_vs_preferred"]},
  {id:"pay",weight:20,criteria:["offered_salary","currency","pay_unit","gross_net","guaranteed_base","variable_pay_rules","overtime_rules","deductions","recruitment_fees","salary_consistency"]},
  {id:"abroad_practical",weight:15,criteria:["work_location_scope","accommodation_status","accommodation_guarantee","accommodation_cost","accommodation_type","commute_options","food_terms","insurance_terms","equipment_terms","couple_work_terms"]},
] as const;
function valueFor(job:QualityJob,key:string,ctx:Context):unknown {
  const r=job.raw_data ?? {};
  const map:Record<string,unknown>={original_id:job.external_id,original_link:job.url,source:job.source_portal,title:job.title,employer:job.company,country:job.country,location_or_documented_remote:job.location,meaningful_description:job.description,
    employer_type:r.employer_type,employment_type:job.job_type,workload:r.workload,guaranteed_hours:r.guaranteed_hours,working_schedule:r.working_hours,contract_type:r.contract_type,contract_duration:r.duration,start_date:r.start_date,end_date_or_indefinite:r.end_date,application_deadline:r.application_deadline,
    required_experience:r.experience,required_skills:r.required_skills,required_languages:job.language_requirements,mandatory_vs_preferred:r.requirement_priority,
    offered_salary:job.salary_min!=null || job.salary_max!=null ? {min:job.salary_min,max:job.salary_max}:undefined,currency:job.currency,pay_unit:r.salary_period,gross_net:r.salary_basis,guaranteed_base:r.guaranteed_base,variable_pay_rules:r.variable_pay,overtime_rules:r.overtime_rules,deductions:r.deductions,recruitment_fees:r.recruitment_fees,
    accommodation_status:job.accommodation,accommodation_guarantee:r.accommodation_guaranteed,accommodation_cost:r.accommodation_cost,accommodation_type:r.accommodation_type,commute_options:r.transport,food_terms:r.food,insurance_terms:r.insurance,equipment_terms:r.equipment,couple_work_terms:r.couple_work,work_location_scope:job.location,
    application_method:r.application_method,current_offer_evidence:ctx.link?.identityMatched && ctx.link?.content==="job" ? true:undefined,acquired_and_verified_dates:job.fetched_at,
  };return map[key];
}
function nonempty(v:unknown):boolean {return v!==null && v!==undefined && v!=="" && (!Array.isArray(v)||v.length>0);}
export function goldFact(job:QualityJob,ctx:Context,key:string):GoldFact {
  if(key==="not_test_offer" && (job.is_test || /^(synthetic|agent-test)(:|$)/.test(job.source_portal ?? ""))) return {jobId:job.id,state:"DOCUMENTED",value:false,source:"fixture_metadata",reference:`catalog:${job.id}`,checkedAt:ctx.now,method:"explicit_test_marker"};
  const supplied=ctx.goldEvidence?.[key];
  const now=timestamp(ctx.now)!;
  if(supplied && supplied.jobId===job.id) {
    const proof=!!supplied.source && !!supplied.reference && !!supplied.method && fresh(supplied.checkedAt,now);
    if(supplied.state==="NOT_APPLICABLE" && proof && text(supplied.reason)) return supplied;
    if(["DOCUMENTED","UNAVAILABLE_ORIGINAL","CONFLICT"].includes(supplied.state) && proof && (supplied.state!=="DOCUMENTED" || nonempty(supplied.value))) return supplied;
    if(supplied.state==="ESTIMATED") return {...supplied,state:"ESTIMATED"};
    return {...supplied,state:"UNVERIFIED"};
  }
  const value=valueFor(job,key,ctx);
  // Technical acquisition metadata is observable; employer claims are not upgraded to truth.
  if(["original_id","original_link","source"].includes(key) && nonempty(value)) return {jobId:job.id,state:"DOCUMENTED",value,source:"catalog_metadata",reference:`catalog:${job.id}`,checkedAt:ctx.now,method:"read_only_catalog_metadata"};
  if(key==="current_offer_evidence" && ctx.link?.jobId===job.id && ctx.link.requestedUrl===job.url && ctx.link.scope==="detail" && ctx.link.status===200 && ctx.link.content==="job" && ctx.link.identityMatched && fresh(ctx.link.checkedAt,now)) return {jobId:job.id,state:"DOCUMENTED",value:true,source:ctx.link.source,reference:job.url!,checkedAt:ctx.link.checkedAt,method:"verified_detail_identity"};
  if(key==="offered_salary" && job.salary_is_estimated) return {jobId:job.id,state:"ESTIMATED",value};
  return {jobId:job.id,state:nonempty(value) ? "UNVERIFIED":"MISSING_CATALOG",value};
}
const PREDICATE_CRITERIA=new Set(["field_provenance","original_identity_match","original_country_consistency","original_salary_consistency","source_use_permission","no_unresolved_fraud","no_unresolved_duplicate","not_test_offer","current_offer_evidence","salary_consistency"]);
export function criterionSatisfied(key:string,fact:GoldFact):boolean {
  if(fact.state!=="DOCUMENTED") return false;
  if(PREDICATE_CRITERIA.has(key)) return fact.value===true;
  if(key==="pay_unit") return ["hour","week","month","year"].includes(String(fact.value));
  if(key==="offered_salary") { const p=fact.value as {min?:number;max?:number} | undefined; const min=p?.min ?? p?.max,max=p?.max ?? p?.min;return typeof min==="number" && typeof max==="number" && Number.isFinite(min) && Number.isFinite(max) && min>0 && max>=min; }
  return nonempty(fact.value);
}
export function evaluateGold(job:QualityJob,ctx:Context,availabilityVerified:boolean,foundationStatus:string,reasonCodes:readonly string[]) {
  const areas=GOLD_AREAS.map(area=>{
    const criteria=area.criteria.map(id=>{const fact=goldFact(job,ctx,id);return {id,...fact,fulfilled:criterionSatisfied(id,fact)};});
    const relevant=criteria.filter(c=>c.state!=="NOT_APPLICABLE"),documented=relevant.filter(c=>c.fulfilled);
    const assessed=relevant.filter(c=>["DOCUMENTED","CONFLICT","UNAVAILABLE_ORIGINAL"].includes(c.state));
    const preliminary=relevant.some(c=>["UNVERIFIED","MISSING_CATALOG","ESTIMATED"].includes(c.state));
    return {id:area.id,weight:area.weight,relevant:relevant.length,documented:documented.length,assessed:assessed.length,excluded:criteria.filter(c=>c.state==="NOT_APPLICABLE").length,points:assessed.length && relevant.length ? area.weight*documented.length/relevant.length:null,preliminary,criteria};
  });
  const allAssessable=areas.every(a=>a.points!==null),sum=areas.reduce((v,a)=>v+(a.points ?? 0),0);
  const score=allAssessable ? Math.round(sum*100)/100:null;
  const gates:{code:string;state:"CONFIRMED_PROBLEM"|"UNVERIFIED"|"REVIEW_REQUIRED"}[]=[];
  if(foundationStatus==="EXPIRED") gates.push({code:"expired_offer",state:"CONFIRMED_PROBLEM"});
  if(foundationStatus==="REJECTED") gates.push({code:"unusable_offer",state:"CONFIRMED_PROBLEM"});
  if(!availabilityVerified) gates.push({code:"current_specific_offer_not_confirmed",state:"UNVERIFIED"});
  if(!text(job.title)||!text(job.company)) gates.push({code:"identity_incomplete",state:"REVIEW_REQUIRED"});
  if(!text(job.description)) gates.push({code:"empty_description",state:"REVIEW_REQUIRED"});
  for(const code of reasonCodes.filter(c=>/conflict|range_reversed|amount_invalid|duplicate/.test(c))) gates.push({code,state:"REVIEW_REQUIRED"});
  for(const key of ["original_country_consistency","original_salary_consistency","salary_consistency","no_unresolved_duplicate"] as const) {
    const fact=goldFact(job,ctx,key);
    if(fact.state==="CONFLICT" || (fact.state==="DOCUMENTED" && fact.value===false)) gates.push({code:key,state:"REVIEW_REQUIRED"});
  }
  const application=goldFact(job,ctx,"application_method");
  if(application.state==="CONFLICT") gates.push({code:"application_method_broken",state:"CONFIRMED_PROBLEM"});
  else if(application.state!=="DOCUMENTED") gates.push({code:"application_method_not_confirmed",state:"UNVERIFIED"});
  for(const key of ["source_use_permission","no_unresolved_fraud","not_test_offer"] as const) {
    const f=goldFact(job,ctx,key);
    if(f.state==="CONFLICT" || (f.state==="DOCUMENTED" && f.value===false)) gates.push({code:key,state:"CONFIRMED_PROBLEM"});
    else if(f.state!=="DOCUMENTED") gates.push({code:`${key}_not_confirmed`,state:"UNVERIFIED"});
  }
  const salary=goldFact(job,ctx,"offered_salary"),direct=job.source_portal==="employer";
  if(salary.state!=="DOCUMENTED") {
    const exception=goldFact(job,ctx,"external_salary_exception");
    if(direct || exception.state!=="DOCUMENTED" || exception.value!==true) gates.push({code:direct ? "direct_salary_required":"external_salary_requires_enrichment_or_review",state:"REVIEW_REQUIRED"});
  }
  return {standardVersion:GOLD_VERSION,operationalisationVersion:"2C.1-gold-mapping-v1",areas,score,evaluatedSubtotal:Math.round(sum*100)/100,scoreCoverage:{assessed:areas.reduce((n,a)=>n+a.assessed,0),documented:areas.reduce((n,a)=>n+a.documented,0),relevant:areas.reduce((n,a)=>n+a.relevant,0)},preliminary:areas.some(a=>a.preliminary)||!allAssessable,
    band:score===null ? null:score>=90 ? "GOLD_STANDARD":score>=80 ? "QUALITY":score>=60 ? "NEEDS_ENRICHMENT":"INSUFFICIENT_EVIDENCE_OR_QUALITY",gates,publishRecommendation:gates.length ? "NOT_RECOMMENDED":"ELIGIBLE_IN_SHADOW_ONLY",uncertainty:["LGS is not a correctness percentage","Missing evidence is not proof of false claims","Hard gates precede score","Destination context, Smart Match and Financial Opportunity do not increase this score"]};
}
