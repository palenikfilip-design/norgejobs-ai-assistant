/** Deno-only manual diagnostic. Reads an explicit local fixture, max 12 URLs, never database writes. */
import { safeFetch } from "../supabase/functions/_shared/safeFetch.ts";
import { inspectContent } from "../supabase/functions/_shared/job-quality/content.ts";
import type { QualityJob } from "../supabase/functions/_shared/job-quality/types.ts";
const input=Deno.args[0], output=Deno.args[1];
if (!input || !output) throw new Error("deno run --allow-read --allow-write --allow-net scripts/job-quality-probe.ts input.json /tmp/evidence.json");
const jobs:QualityJob[]=JSON.parse(await Deno.readTextFile(input));
if (!Array.isArray(jobs) || jobs.length>12) throw new Error("Maximum 12 explicit sample offers");
const evidence:Record<string,unknown>={};
for (const job of jobs) {
  const checkedAt=new Date().toISOString();
  try {
    const response=await safeFetch(job.url ?? "",{headers:{Accept:"text/html,application/json"}});
    evidence[job.id]=inspectContent(job,{status:response.status,body:await response.text(),finalUrl:response.url,checkedAt,source:"manual_safe_public_detail"});
  } catch { evidence[job.id]={link:{checkedAt,scope:"detail",status:null,content:"unknown",source:"manual_probe_inconclusive",jobId:job.id,requestedUrl:job.url ?? ""}}; }
}
await Deno.writeTextFile(output,JSON.stringify(evidence,null,2));
console.log(JSON.stringify({sample:jobs.length,output}));
