import { describe, expect, it, vi } from "vitest";
import { evaluateJob } from "../../supabase/functions/_shared/job-quality/evaluate";
import { identityUrl, findDuplicates } from "../../supabase/functions/_shared/job-quality/duplicates";
import { inspectContent } from "../../supabase/functions/_shared/job-quality/content";
import { evaluateShadow, readPages } from "../../supabase/functions/_shared/job-quality/shadow";
import type { Context, QualityJob } from "../../supabase/functions/_shared/job-quality/types";
const now="2027-01-01T22:00:00Z";
const job:QualityJob={id:"a",url:"https://careers.real-employer.com/jobs/123",title:"Chef",company:"Hotel",description:"A documented work description. ".repeat(10),country:"Austria",location:"Ischgl, Austria",posted_at:"2026-12-30T00:00:00Z",salary_min:20,salary_max:22,currency:"EUR",raw_data:{salary_period:"hour"},is_active:true};
const ctx:Context={now,link:{jobId:"a",requestedUrl:job.url!,checkedAt:now,scope:"detail",status:200,identityMatched:true,content:"job",source:"fixture"}};
const run=(patch:Partial<QualityJob>={},context:Partial<Context>={})=>evaluateJob({...job,...patch},{...ctx,...context});
const codes=(e:ReturnType<typeof run>)=>e.reasons.map(r=>r.code);
describe("quality states and evidence",()=>{
  it("verified external offer without salary needs enrichment, not rejection",()=>expect(run({salary_min:null,salary_max:null}).status).toBe("NEEDS_ENRICHMENT"));
  it("does not approve absent content evidence",()=>expect(run({}, {link:undefined}).status).toBe("UNVERIFIED"));
  it("enriches a verified short description",()=>expect(run({description:"Short"}).status).toBe("NEEDS_ENRICHMENT"));
  it("rejects unsafe scheme",()=>expect(run({url:"file:///etc/passwd"}).status).toBe("REJECTED"));
  it.each([404,410])("expires actual detail HTTP %s",status=>expect(run({}, {link:{...ctx.link!,status}}).status).toBe("EXPIRED"));
  it("does not expire a listing endpoint 404",()=>expect(run({}, {link:{...ctx.link!,scope:"listing",status:404}}).status).toBe("UNVERIFIED"));
  it.each([429,403,500,502,null])("keeps %s inconclusive",status=>expect(run({}, {link:{...ctx.link!,status}}).status).toBe("UNVERIFIED"));
  it.each(["generic","blocked","unknown"] as const)("200 %s is insufficient",content=>expect(run({}, {link:{...ctx.link!,content}}).status).toBe("UNVERIFIED"));
  it("200 closed matching offer expires",()=>expect(run({}, {link:{...ctx.link!,content:"closed"}}).status).toBe("EXPIRED"));
  it("closed unrelated content is not expiration",()=>expect(run({}, {link:{...ctx.link!,content:"closed",identityMatched:false}}).status).toBe("UNVERIFIED"));
  it("requires matching offer id",()=>expect(run({}, {link:{...ctx.link!,jobId:"b"}}).status).toBe("UNVERIFIED"));
  it("requires requested URL binding",()=>expect(run({}, {link:{...ctx.link!,requestedUrl:"https://other.com"}}).status).toBe("UNVERIFIED"));
  it.each(["2026-12-24T21:59:59Z","2027-01-02T00:00:00Z","2026-02-30"])("rejects stale/future/invalid evidence %s",checkedAt=>expect(run({}, {link:{...ctx.link!,checkedAt}}).status).toBe("UNVERIFIED"));
  it("does not use is_active as expiry",()=>expect(run({is_active:false}).status).toBe("APPROVED"));
  it("preserves every reason with expiry precedence",()=>{const e=run({description:null,salary_min:100,salary_max:1},{link:{...ctx.link!,status:410}});expect(e.status).toBe("EXPIRED");expect(codes(e)).toContain("salary_range_reversed");expect(codes(e)).toContain("description_missing");});
  it("rejects missing evaluation time",()=>expect(()=>run({}, {now:"invalid"})).toThrow());
  it("does not mutate and is deterministic",()=>{const j=structuredClone(job),c=structuredClone(ctx),before=JSON.stringify([j,c]);expect(evaluateJob(j,c)).toEqual(evaluateJob(j,c));expect(JSON.stringify([j,c])).toBe(before);});
  it("has no network effects",()=>{const fetcher=vi.spyOn(globalThis,"fetch");run();expect(fetcher).not.toHaveBeenCalled();fetcher.mockRestore();});
});
describe("fields, salary and geography",()=>{
  it("distinguishes missing catalogue from confirmed original absence",()=>{
    expect(run({description:null}).reasons.find(r=>r.field==="description")?.kind).toBe("missing_catalog");
    expect(run({description:null},{original:{jobId:"a",checkedAt:now,source:"original",unavailable:["description"]}}).reasons.find(r=>r.field==="description")?.kind).toBe("unavailable_original");
  });
  it("stale origin cannot establish absence",()=>expect(run({description:null},{original:{jobId:"a",checkedAt:"2026-01-01",source:"original",unavailable:["description"]}}).reasons.find(r=>r.field==="description")?.kind).toBe("missing_catalog"));
  it("unknown jurisdiction and missing salary do not reject",()=>expect(run({country:"Atlantis"}).status).toBe("APPROVED"));
  it("estimated salary never becomes documented",()=>expect(codes(run({salary_is_estimated:true}))).toContain("salary_estimated_not_documented"));
  it("salary period is not inferred",()=>expect(codes(run({salary_min:3000,salary_max:3000,currency:"EUR",raw_data:{}}))).toContain("salary_period_unknown"));
  it("orphan period remains missing",()=>expect(codes(run({salary_min:null,salary_max:null,raw_data:{salary_period:"year"}}))).toContain("salary_period_without_amount"));
  it.each([0,-1,NaN,Infinity])("invalid amount %s requires review",salary_min=>expect(run({salary_min}).status).toBe("NEEDS_REVIEW"));
  it("reversed range requires review",()=>expect(run({salary_min:100,salary_max:10}).status).toBe("NEEDS_REVIEW"));
  it("missing currency requires review not rejection",()=>expect(run({salary_min:10,currency:null}).status).toBe("NEEDS_REVIEW"));
  it("explicit geographic contradiction requires review",()=>expect(run({location:"Toronto, Canada"}).status).toBe("NEEDS_REVIEW"));
  it("ambiguous city does not imply country",()=>expect(run({location:"London"}).status).toBe("APPROVED"));
  it("remote is missing scope not invalid",()=>expect(run({country:"Remote"}).status).toBe("NEEDS_ENRICHMENT"));
  it("multicountry locations are not contradicted automatically",()=>expect(run({location:"Vienna, Austria, Berlin, Germany"}).status).toBe("APPROVED"));
  it("aggregator name triggers review",()=>expect(run({company:"The Muse"}).status).toBe("NEEDS_REVIEW"));
  it("documented original mismatch triggers review",()=>expect(run({}, {original:{jobId:"a",checkedAt:now,source:"original",country:"Canada"}}).status).toBe("NEEDS_REVIEW"));
  it("missing benefits do not reject or invent benefits",()=>expect(codes(run())).toContain("benefits_unknown"));
  it("old posting is review not expiration",()=>expect(run({posted_at:"2026-01-01"}).status).toBe("NEEDS_REVIEW"));
  it("import time cannot replace posting time",()=>{const e=run({posted_at:null,created_at:"2026-01-01"});expect(e.ageDays).toBeNull();expect(e.status).toBe("APPROVED");});
  it("future publication requires review",()=>expect(run({posted_at:"2027-01-02"}).status).toBe("NEEDS_REVIEW"));
  it("expiry date expires only after the end of that UTC day",()=>{expect(run({expiry_date:"2027-01-01"}).status).toBe("APPROVED");expect(run({expiry_date:"2026-12-31"}).status).toBe("EXPIRED");});
});
describe("duplicates, aggregate and read-only paging",()=>{
  it("removes tracking but retains job query parameters",()=>{expect(identityUrl("https://jobs.hotel.com/?job=1&utm_source=a#x")).toBe("https://jobs.hotel.com/?job=1");expect(identityUrl("https://jobs.hotel.com/?job=2")).not.toBe(identityUrl("https://jobs.hotel.com/?job=1"));});
  it("detects duplicate across batches without deleting",()=>{const jobs=[job,{...job,id:"b"}];expect(findDuplicates(jobs).get("a")?.exact).toEqual(["b"]);const s=evaluateShadow(jobs,now);expect(s.total.total).toBe(2);expect(s.total.statuses.NEEDS_REVIEW).toBe(2);});
  it("does not merge different geography",()=>expect(findDuplicates([job,{...job,id:"b",url:"https://jobs.hotel.com/2",country:"Canada",location:"Toronto"}]).size).toBe(0));
  it("missing company cannot establish probable duplicate",()=>expect(findDuplicates([ {...job,company:null}, {...job,id:"b",company:null,url:"https://jobs.hotel.com/2"}]).size).toBe(0));
  it("rejects repeated input ids",()=>expect(()=>evaluateShadow([job,job],now)).toThrow());
  it("aggregates matching totals by country/source",()=>{const s=evaluateShadow([job,{...job,id:"b",title:"Waiter",url:"https://jobs.hotel.com/2"}],now);expect(s.total.total).toBe(2);expect(s.total.statuses.UNVERIFIED).toBe(2);expect(s.countries.Austria.total).toBe(2);expect(s.total.linkVerified).toBe(0);});
  it("reads short capped pages until empty",async()=>{const fn=vi.fn().mockResolvedValueOnce([{id:"a"}]).mockResolvedValueOnce([{id:"b"}]).mockResolvedValueOnce([]);const r=await readPages(fn);expect(r.complete).toBe(true);expect(r.rows).toHaveLength(2);expect(fn.mock.calls).toEqual([[null],["a"],["b"]]);});
  it("reports failed partial read explicitly",async()=>{const fn=vi.fn().mockResolvedValueOnce([{id:"a"}]).mockRejectedValueOnce(new Error("failed"));const r=await readPages(fn);expect(r.complete).toBe(false);expect(r.rows).toHaveLength(1);});
  it("rejects repeated cursors",async()=>{const r=await readPages(async()=>[{id:"a"}]);expect(r.complete).toBe(false);expect(r.rows).toHaveLength(1);});
  it("reports page budget exhaustion",async()=>expect((await readPages(async()=>[{id:"a"}],1)).complete).toBe(false));
});
describe("conservative original content adapter",()=>{
  const inspect=(body:string,status=200)=>inspectContent(job,{status,body,finalUrl:job.url!,checkedAt:now,source:"fixture"});
  const html=(patch:Record<string,unknown>={})=>`<script type="application/ld+json">${JSON.stringify({"@type":"JobPosting",title:"Chef",hiringOrganization:{name:"Hotel"},description:"Actual description",...patch})}</script>`;
  it("200 generic page cannot approve",()=>expect(inspect("<h1>Careers</h1>").link.content).toBe("generic"));
  it("matches structured actual job identity",()=>expect(inspect(html()).link.identityMatched).toBe(true));
  it("does not match another employer",()=>expect(inspect(html({hiringOrganization:{name:"Other"}})).link.identityMatched).toBe(false));
  it("recognizes expired structured offer not generic closure words",()=>{expect(inspect(html({validThrough:"2026-12-30"})).link.content).toBe("closed");expect(inspect("All jobs. Some positions are closed").link.content).toBe("generic");});
  it("429 stays blocked",()=>expect(inspect(html(),429).link.content).toBe("blocked"));
  it("generic redirect cannot approve matching listing metadata",()=>expect(inspectContent(job,{status:200,body:html(),finalUrl:"https://careers.real-employer.com/",checkedAt:now,source:"fixture"}).link.identityMatched).toBe(false));
  it("metadata URL must match actual detail",()=>expect(inspect(html({url:"https://careers.real-employer.com/jobs/456"})).link.identityMatched).toBe(false));
  it("absent metadata does not prove absence in original page",()=>expect(inspect(html()).original?.unavailable).toBeUndefined());
});

describe("methodology boundary rules",()=>{
  it.each([[99,"NEEDS_ENRICHMENT"],[100,"APPROVED"]])("description length %s",(n,status)=>expect(run({description:"x".repeat(n as number)}).status).toBe(status));
  it.each([[90,"APPROVED"],[91,"NEEDS_REVIEW"]])("posting age %s days",(n,status)=>expect(run({posted_at:new Date(Date.parse(now)-(n as number)*86400000).toISOString()}).status).toBe(status));
  it("evidence exactly seven days old remains valid",()=>expect(run({}, {link:{...ctx.link!,checkedAt:"2026-12-25T22:00:00Z"}}).status).toBe("APPROVED"));
  it("confirmed non-job is rejected",()=>expect(run({}, {link:{...ctx.link!,content:"not_job"}}).status).toBe("REJECTED"));
  it("review precedes absent verification",()=>expect(run({salary_min:100,salary_max:1},{link:undefined}).status).toBe("NEEDS_REVIEW"));
  it("missing field does not obscure absent verification",()=>expect(run({description:null},{link:undefined}).status).toBe("UNVERIFIED"));
});

describe("independent indicators and provisional comparison",()=>{
  it("keeps absence of verification separate from data quality",()=>{const e=run({}, {link:undefined});expect(e.indicators.availability.conclusion).toBe("UNVERIFIED");expect(e.indicators.distinction.verification).toBe("NOT_SUFFICIENTLY_VERIFIED");expect(e.indicators.correctness.contradictionCodes).toHaveLength(0);});
  it("availability can be confirmed while data needs enrichment",()=>{const e=run({description:null});expect(e.status).toBe("NEEDS_ENRICHMENT");expect(e.indicators.availability.conclusion).toBe("CONFIRMED_ACTIVE");expect(e.indicators.completeness.missing).toBeGreaterThan(0);});
  it("never equates no contradiction with all data correct",()=>{const e=run({posted_at:null},{link:undefined});expect(e.indicators.correctness.conclusion).toBe("NO_CONTRADICTIONS_IN_CHECKED_FIELDS");expect(e.indicators.correctness.originalComparisons.checked).toBe(0);expect(e.indicators.correctness).not.toHaveProperty("percentage");expect(e.indicators.correctness).not.toHaveProperty("score");expect(e.indicators.correctness.uncertainty).toContain("No overall percentage of correctness is calculated");});
  it("records explicit original comparison coverage",()=>{const e=run({}, {original:{jobId:"a",checkedAt:now,source:"original",title:"Chef",company:"Hotel",country:"Canada"}});expect(e.indicators.correctness.originalComparisons).toEqual({checked:3,agreements:2,contradictions:1,unchecked:0});expect(e.indicators.correctness.conclusion).toBe("CONTRADICTIONS_FOUND");});
  it("does not give stale original evidence coverage",()=>expect(run({}, {original:{jobId:"a",checkedAt:"2026-01-01",source:"original",title:"Chef"}}).indicators.correctness.originalComparisons.checked).toBe(0));
  it("counts abroad information independently",()=>{const e=run({salary_min:20,currency:"EUR",raw_data:{salary_period:"hour"}});expect(e.indicators.abroadInformation.present).toBeGreaterThan(0);expect(e.indicators.abroadInformation.totalFields).toBe(10);expect(e.indicators.completeness.totalFields).toBe(14);});
  it("does not count estimated salary as present documented salary",()=>expect(run({salary_min:20,currency:"EUR",salary_is_estimated:true}).indicators.abroadInformation.fields.find(f=>f.field==="salary")?.state).toBe("UNCERTAIN"));
  it("distinguishes absent source field in indicator",()=>expect(run({description:null},{original:{jobId:"a",checkedAt:now,source:"original",unavailable:["description"]}}).indicators.completeness.unavailableOriginal).toBe(1));
  it("marks contradictions separately from uncertainty",()=>expect(run({location:"Toronto, Canada"},{link:undefined}).indicators.distinction.dataCondition).toBe("DEMONSTRATED_ISSUES"));
  it("aggregates indicator denominators and coverage without correctness percent",()=>{const s=evaluateShadow([job],now);expect(s.total.indicators.completeness.totalFields).toBe(14);expect(s.total.indicators.correctness.originalComparisons).toBe(0);expect(s.total.indicators.availability.UNVERIFIED).toBe(1);expect(s.methodology.parametersProvisional).toBe(true);expect(s.comparison.goldStandardVersion).toBe("LESLIE-GOLD-STANDARD-v1.0");expect(s.comparison.comparisonStatus).toBe("SHADOW_REFERENCE_ONLY");});
});

it("comparison export preserves methodology without inventing gold rules or private content", async()=>{
  const {comparisonRecords}=await import("../../supabase/functions/_shared/job-quality/shadow");
  const records=[...comparisonRecords([job],now)];expect(records).toHaveLength(1);expect(records[0].goldStandardVersion).toBe("LESLIE-GOLD-STANDARD-v1.0");expect(records[0].parametersProvisional).toBe(true);expect(records[0]).not.toHaveProperty("url");expect(records[0]).not.toHaveProperty("company");expect(JSON.stringify(records[0])).not.toContain(job.url);expect(JSON.stringify(records[0].gold)).not.toContain(job.description);expect(JSON.stringify(records[0].gold)).not.toContain("Hotel");expect(records[0].indicators.correctness.originalComparisons.checked).toBe(0);
});
