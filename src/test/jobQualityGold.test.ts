import {describe,it,expect} from "vitest";
import {GOLD_AREAS,evaluateGold,goldFact,criterionSatisfied} from "../../supabase/functions/_shared/job-quality/goldStandard";
import {evaluateJob} from "../../supabase/functions/_shared/job-quality/evaluate";
import {referenceFixtures,referenceVariant,REFERENCE_NOW} from "../../supabase/functions/_shared/job-quality/referenceFixtures";
const fixtures=referenceFixtures();
describe("owner-approved Gold Standard v1.0",()=>{
  it("has exact approved weights",()=>expect(GOLD_AREAS.map(a=>a.weight)).toEqual([20,25,20,20,15]));
  it("five fictional models include two independent offers for a couple",()=>{expect(fixtures).toHaveLength(5);expect(fixtures.reduce((n,f)=>n+f.jobs.length,0)).toBe(6);expect(fixtures.every(f=>f.fictional)).toBe(true);expect(fixtures[4].jobs.map(j=>j.salary_min)).toEqual([4200,4400]);});
  it.each(fixtures.map(f=>[f.code,f] as const))("reference %s preserves approved units and blocks live publication",(_,f)=>{
    f.jobs.forEach((j,i)=>{const e=evaluateJob(j,f.contexts[i]);expect(e.gold.score).toBeCloseTo(96.88,2);expect(e.gold.band).toBe("GOLD_STANDARD");expect(e.gold.publishRecommendation).toBe("NOT_RECOMMENDED");expect(e.gold.gates.some(g=>g.code==="not_test_offer")).toBe(true);});
  });
  it.each(fixtures.map(f=>[f.code,f] as const))("missing variant %s is not falsely approved for publication",(_,f)=>{const v=referenceVariant(f.jobs[0],f.contexts[0],"missing"),e=evaluateJob(v.job,v.context);expect(e.gold.gates.some(g=>g.code==="empty_description")).toBe(true);expect(e.gold.preliminary).toBe(true);expect(e.gold.publishRecommendation).toBe("NOT_RECOMMENDED");});
  it.each(fixtures.map(f=>[f.code,f] as const))("conflict variant %s is reviewed",(_,f)=>{const v=referenceVariant(f.jobs[0],f.contexts[0],"conflicting"),e=evaluateJob(v.job,v.context);expect(e.status).toBe("NEEDS_REVIEW");expect(e.gold.gates.some(g=>g.code==="salary_range_reversed")).toBe(true);});
  it.each(fixtures.map(f=>[f.code,f] as const))("unverified variant %s cannot be an expired offer",(_,f)=>{const v=referenceVariant(f.jobs[0],f.contexts[0],"unverified"),e=evaluateJob(v.job,v.context);expect(e.status).not.toBe("EXPIRED");expect(e.gold.preliminary).toBe(true);expect(e.indicators.availability.conclusion).toBe("UNVERIFIED");});
  it("weekly units are supported only in reference scoring, without changing production filters",()=>expect(criterionSatisfied("pay_unit",{jobId:"x",state:"DOCUMENTED",value:"week"})).toBe(true));
  it("false predicate is documented but not fulfilled",()=>expect(criterionSatisfied("source_use_permission",{jobId:"x",state:"DOCUMENTED",value:false})).toBe(false));
  it("N/A exclusions require evidence and reason",()=>{
    const f=fixtures[0],ctx=structuredClone(f.contexts[0]);ctx.goldEvidence!.food_terms={jobId:f.jobs[0].id,state:"NOT_APPLICABLE"};expect(goldFact(f.jobs[0],ctx,"food_terms").state).toBe("UNVERIFIED");
    ctx.goldEvidence!.food_terms={...f.contexts[0].goldEvidence!.food_terms,state:"NOT_APPLICABLE",reason:"Explicitly documented applicability exception in this synthetic test"};expect(goldFact(f.jobs[0],ctx,"food_terms").state).toBe("NOT_APPLICABLE");
  });
  it("absent evidence returns N/A instead of maximum points",()=>{const j={id:"x",title:"Chef",url:"https://jobs.hotel.com/1"};const e=evaluateGold(j,{now:REFERENCE_NOW},false,"UNVERIFIED",[]);expect(e.score).toBeNull();expect(e.preliminary).toBe(true);expect(e.areas.find(a=>a.id==="pay")?.points).toBeNull();});
  it("direct employers without documented salary cannot pass shadow recommendation",()=>{const f=fixtures[0],j={...f.jobs[0],source_portal:"employer",is_test:false,salary_min:null,salary_max:null},ctx=structuredClone(f.contexts[0]);ctx.goldEvidence!.offered_salary={jobId:j.id,state:"MISSING_CATALOG"};expect(evaluateJob(j,ctx).gold.gates.some(g=>g.code==="direct_salary_required")).toBe(true);});
  it("external missing salary has no automatic legal rejection",()=>{const f=fixtures[0],v=referenceVariant({...f.jobs[0],source_portal:"external",is_test:false},f.contexts[0],"missing"),e=evaluateJob(v.job,v.context);expect(e.status).not.toBe("REJECTED");expect(e.gold.gates.some(g=>g.code==="external_salary_requires_enrichment_or_review")).toBe(true);});
  it("internal employer link is not rejected as a non-web URL",()=>{const f=fixtures[0],j={...f.jobs[0],source_portal:"employer",url:"/company/test-firm?job=12345678-1234-1234-1234-123456789012"};expect(evaluateJob(j,{now:REFERENCE_NOW}).status).not.toBe("REJECTED");});
});

it("accuracy percentages are scoped to checked evidence and paired with coverage",async()=>{
  const {verifiedAccuracy}=await import("../../supabase/functions/_shared/job-quality/indicators");
  expect(verifiedAccuracy(9,10,40)).toEqual({correct:9,checked:10,relevant:40,accuracyAmongVerified:90,verificationCoverage:25,scope:"ONLY_ACTUALLY_VERIFIED_FIELDS"});
  expect(verifiedAccuracy(0,0,40).accuracyAmongVerified).toBeNull();expect(()=>verifiedAccuracy(11,10,40)).toThrow();
});
it("quality does not depend on Free, Standard or Premium plan",()=>{
  const f=fixtures[0],results=["free","standard","premium"].map(plan=>evaluateJob(f.jobs[0],{...f.contexts[0],plan} as typeof f.contexts[0]));expect(results[0]).toEqual(results[1]);expect(results[1]).toEqual(results[2]);
});
it("documented salary contradiction blocks publication even when points remain high",()=>{
  const f=fixtures[0],ctx=structuredClone(f.contexts[0]);ctx.goldEvidence!.salary_consistency={...ctx.goldEvidence!.salary_consistency,value:false};const e=evaluateJob(f.jobs[0],ctx);expect(e.gold.gates.some(g=>g.code==="salary_consistency")).toBe(true);expect(e.gold.publishRecommendation).toBe("NOT_RECOMMENDED");
});
it("external salary exception needs explicit fresh proof and does not apply to direct employers",()=>{
  const f=fixtures[0],j={...f.jobs[0],is_test:false,source_portal:"external",salary_min:null,salary_max:null},ctx=structuredClone(f.contexts[0]);
  ctx.goldEvidence!.offered_salary={jobId:j.id,state:"MISSING_CATALOG"};ctx.goldEvidence!.external_salary_exception={jobId:j.id,state:"DOCUMENTED",value:true,source:"approved_exception",reference:"approval:salary-exception",method:"manual_approval",checkedAt:REFERENCE_NOW};
  expect(evaluateJob(j,ctx).status).toBe("APPROVED");expect(evaluateJob({...j,source_portal:"employer"},ctx).status).toBe("NEEDS_ENRICHMENT");
});
