/** Local, manually invoked, read-only Cloud analysis. No app client or service-role key. */
import { createWriteStream } from "node:fs";
import { createGzip } from "node:zlib";
import { once } from "node:events";
import { finished } from "node:stream/promises";
import { spawnSync } from "node:child_process";
import { writeFileSync, readFileSync, openSync, writeSync, closeSync } from "node:fs";
import { evaluateShadow, readPages, comparisonRecords } from "../supabase/functions/_shared/job-quality/shadow.ts";
import type { Context, QualityJob } from "../supabase/functions/_shared/job-quality/types.ts";
const args = process.argv.slice(2);
const option = (name: string) => { const i=args.indexOf(name); return i<0 ? undefined : args[i+1]; };
const output = option("--output");
if (!output) throw new Error("Use --output /tmp/quality-shadow.json (aggregate only)");
function query(sql: string): Record<string,unknown>[] {
  if (!sql.startsWith("SELECT ")) throw new Error("Only SELECT allowed");
  const run = spawnSync("lovable", ["supabase","query",sql,"--json"], {encoding:"utf8",maxBuffer: 32*1024*1024,timeout:60000});
  if (run.status !== 0) throw new Error("Read-only Cloud query failed");
  const parsed = JSON.parse(run.stdout); if (!Array.isArray(parsed.rows)) throw new Error("Invalid rows response"); return parsed.rows;
}
const startedAt = new Date().toISOString();
const countsBefore = query("SELECT is_active, count(*) AS total FROM public.public_jobs GROUP BY is_active");
const inputFile = option("--input");
const data = inputFile ? {rows: JSON.parse(readFileSync(inputFile,"utf8")) as QualityJob[], complete:true} : await readPages<QualityJob>(async after => {
  if (after && !/^[0-9a-f-]{36}$/i.test(after)) throw new Error("Invalid cursor");
  const result = query(`SELECT coalesce(jsonb_agg(t ORDER BY t.id), '[]'::jsonb) AS jobs FROM (SELECT id,url,external_id,source_portal,title,company,left(trim(regexp_replace(regexp_replace(regexp_replace(coalesce(description,''),'<[^>]*>',' ','g'),'&(?:nbsp|amp|lt|gt|quot);',' ','gi'),'\\s+',' ','g')),500) AS description,country,location,posted_at,created_at,fetched_at,is_active,salary_min,salary_max,currency,salary_is_estimated,salary,job_type,accommodation,benefits,language_requirements,jsonb_build_object('salary_period',raw_data->>'salary_period','working_hours',raw_data->>'working_hours','expiry_date',raw_data->>'expiry_date') AS raw_data FROM public.public_jobs WHERE is_active${after ? ` AND id > '${after}'::uuid` : ""} ORDER BY id LIMIT 5000) t`);
  const jobs=result[0]?.jobs; if(!Array.isArray(jobs)) throw new Error("Invalid aggregate page response"); return jobs as QualityJob[];
});
const evidenceFile=option("--evidence");
const evidence = evidenceFile ? JSON.parse(readFileSync(evidenceFile,"utf8")) as Record<string,Omit<Context,"now"|"duplicates">> : {};
const snapshot=option("--snapshot"); if(snapshot) writeFileSync(snapshot,JSON.stringify(data.rows));
const finishedAt=new Date().toISOString();
const countsAfter=query("SELECT is_active, count(*) AS total FROM public.public_jobs GROUP BY is_active");
writeFileSync(output, JSON.stringify({startedAt,finishedAt,complete:data.complete,error:"error" in data ? data.error : undefined,countsBefore,countsAfter,scope:inputFile ? "explicit_input" : "active_catalog_non_atomic_read",...evaluateShadow(data.rows,finishedAt,evidence)},null,2));
const comparisonOutput=option("--comparison-output");
if(comparisonOutput?.endsWith(".gz")) {
  const destination=createWriteStream(comparisonOutput),zip=createGzip(); zip.pipe(destination);
  const done=finished(destination);
  for(const record of comparisonRecords(data.rows,finishedAt,evidence)) if(!zip.write(JSON.stringify(record)+"\n")) await once(zip,"drain");
  zip.end(); await done;
} else if(comparisonOutput) { const fd=openSync(comparisonOutput,"w"); try {for(const record of comparisonRecords(data.rows,finishedAt,evidence)) writeSync(fd,JSON.stringify(record)+"\n");} finally {closeSync(fd);} }
console.log(JSON.stringify({read:data.rows.length,complete:data.complete,output}));
