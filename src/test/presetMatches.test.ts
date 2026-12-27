import { describe, it, expect } from 'vitest';
import { loadPresetMatches, unionPresetMatches, type PresetMatches } from '@/lib/presetMatches';
import { matchFromServer } from '@/hooks/useLiveMatches';
const match = (id: string, score: number, matchId = id) => matchFromServer({job_id: id, match_id: matchId, score, title: id});
const group = (presetId: string, matches: ReturnType<typeof match>[]): PresetMatches => ({presetId, matches, total: matches.length, active: matches.length});

describe('union of stored preset results', () => {
  it('supports one, two, three and no active presets without combining their conditions', () => {
    const a = group('a', [match('one', 61), match('shared', 62, 'a-shared')]);
    const b = group('b', [match('two', 72), match('shared', 85, 'b-shared')]);
    const c = group('c', [match('three', 74), match('shared', 91, 'c-shared')]);
    expect(unionPresetMatches([])).toEqual([]);
    expect(unionPresetMatches([a])).toHaveLength(2);
    expect(unionPresetMatches([a,b])).toHaveLength(3);
    expect(unionPresetMatches([a,b,c]).map(m => m.score)).toEqual([91,74,72,61]);
    expect(a.matches[1].score).toBe(62);
    expect(b.matches[1].score).toBe(85);
    expect(c.matches[1].score).toBe(91);
  });
  it('deduplicates by catalogue identity regardless of locked state and orders ties deterministically', () => {
    const locked = match('shared', 85, 'z');
    const opened = matchFromServer({job_id:'shared',match_id:'a',score:85,unlocked:true,url:'https://example.com/job'});
    expect(unionPresetMatches([group('a',[locked]),group('b',[opened])])).toEqual([opened]);
    expect(unionPresetMatches([group('b',[opened]),group('a',[locked])])).toEqual([opened]);
  });
  it('loads every selected preset and more than the RPC maximum page size', async () => {
    const calls: [string,number][]=[];
    const read = async (id: string, offset: number) => {
      calls.push([id,offset]);
      const n=id==='a'?55:2;
      return {matches:Array.from({length:Math.min(50,n-offset)},(_,i)=>match(id+(offset+i),80)),active:n,total:n};
    };
    const groups=await loadPresetMatches(['a','b'],read,new AbortController().signal);
    expect(groups.map(g=>g.matches.length)).toEqual([55,2]);
    expect(calls).toContainEqual(['a',50]);
  });
  it('continues after a short nonempty page, stops on an empty page', async () => {
    let calls=0;
    const groups=await loadPresetMatches(['a'],async()=>({matches:++calls<3?[match('a'+calls,80)]:[],active:5,total:5}),new AbortController().signal);
    expect(calls).toBe(3);expect(groups[0].matches).toHaveLength(2);
  });
  it('does not report failed reads as successful empty matches or start matching', async () => {
    await expect(loadPresetMatches(['a'],async()=>{throw new Error('offline');},new AbortController().signal)).rejects.toThrow('offline');
  });
  it('does not accept late results after a selection is cancelled', async () => {
    const controller=new AbortController();
    await expect(loadPresetMatches(['a'],async()=>{controller.abort();return {matches:[match('old',99)],total:1,active:1};},controller.signal)).rejects.toThrow();
  });
});
