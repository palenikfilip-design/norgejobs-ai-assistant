import type { Context, QualityJob } from "./types.ts";
import { normalized, safeWebUrl } from "./methodology.ts";
/** Remove fragments and known tracking only; preserve job identifiers and all other query keys. */
export function identityUrl(raw: string): string | null {
  if (!safeWebUrl(raw)) return null;
  const u = new URL(raw); u.hash = "";
  for (const key of [...u.searchParams.keys()]) if (/^(utm_.+|gclid|fbclid)$/i.test(key)) u.searchParams.delete(key);
  u.searchParams.sort(); return u.href;
}
export function findDuplicates(jobs: readonly QualityJob[]): Map<string, Context["duplicates"]> {
  const exact = new Map<string, Set<string>>(), probable = new Map<string, Set<string>>();
  const group = (map: Map<string, Set<string>>, key: string, id: string) => { const ids = map.get(key) ?? new Set<string>(); ids.add(id); map.set(key, ids); };
  for (const j of jobs) {
    const url = identityUrl(j.url ?? ""); if (url) group(exact, `url:${url}`, j.id);
    if (j.source_portal && j.external_id) group(exact, `id:${JSON.stringify([j.source_portal,j.external_id])}`, j.id);
    if ([j.title,j.company,j.location,j.country].every(v => normalized(v))) group(probable, JSON.stringify([j.title,j.company,j.location,j.country].map(normalized)), j.id);
  }
  const out = new Map<string, Context["duplicates"]>();
  for (const [kind, map] of [["exact",exact],["probable",probable]] as const) for (const ids of map.values()) {
    if (ids.size < 2) continue;
    for (const id of ids) { const v = out.get(id) ?? {}; v[kind] = [...new Set([...(v[kind] ?? []), ...[...ids].filter(other => other !== id)])].sort(); out.set(id,v); }
  }
  return out;
}
