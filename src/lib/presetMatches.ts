import type { LiveMatch } from '@/hooks/useLiveMatches';

export interface PresetMatches {
  presetId: string;
  matches: LiveMatch[];
  total: number;
  active: number;
}

/** One catalogue offer, one card; choose an existing score, never blend scores. */
export function unionPresetMatches(groups: PresetMatches[]): LiveMatch[] {
  const offers = new Map<string, LiveMatch>();
  for (const group of groups) {
    for (const match of group.matches) {
      const key = match.job_id ?? match.url ?? match.match_id;
      const previous = offers.get(key);
      if (!previous || match.score > previous.score ||
          (match.score === previous.score && match.match_id < previous.match_id)) {
        offers.set(key, match);
      }
    }
  }
  return [...offers.values()].sort((a, b) => b.score - a.score || a.match_id.localeCompare(b.match_id));
}

/** Read every active preset separately through the existing protected RPC. */
export async function loadPresetMatches(
  ids: string[],
  read: (id: string, offset: number) => Promise<{ matches: LiveMatch[]; total: number; active: number }>,
  signal: AbortSignal,
): Promise<PresetMatches[]> {
  return Promise.all(ids.map(async (presetId) => {
    const matches: LiveMatch[] = [];
    let total = 0;
    let active = 0;
    let offset = 0;
    while (true) {
      if (signal.aborted) throw new DOMException("Selection cancelled", "AbortError");
      const page = await read(presetId, offset);
      if (signal.aborted) throw new DOMException("Selection cancelled", "AbortError");
      total = page.total;
      active = page.active;
      matches.push(...page.matches);
      offset += page.matches.length;
      if (!page.matches.length || offset >= active) break;
    }
    return { presetId, matches, total, active };
  }));
}
