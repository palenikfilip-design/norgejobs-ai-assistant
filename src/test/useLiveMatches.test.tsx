import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLiveMatches } from '@/hooks/useLiveMatches';
const { rpc, invoke } = vi.hoisted(() => ({rpc:vi.fn(),invoke:vi.fn()}));
vi.mock('@/integrations/supabase/client', () => ({supabase:{rpc,functions:{invoke}}}));
const card=(job: string, score: number, id=job)=>({job_id:job,match_id:id,title:job,score,unlocked:false});
const payload=(matches: ReturnType<typeof card>[])=>({data:{matches,total:matches.length,active:matches.length},error:null});
function wrapper() {
 const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
 return ({children}: {children: React.ReactNode})=><QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
afterEach(()=>{vi.resetAllMocks()});
describe('protected active-preset loading',()=>{
 it('unions active presets, retains source scores, refreshes without any AI call',async()=>{
  rpc.mockImplementation((name,args)=>({abortSignal:()=>Promise.resolve(payload([card('shared',args.p_preset_id==='a'?62:85,args.p_preset_id)]))}));
  const {result}=renderHook(()=>useLiveMatches('user',['a','b']),{wrapper:wrapper()});
  await waitFor(()=>expect(result.current.matches).toHaveLength(1));
  expect(result.current.matches[0].score).toBe(85);
  expect(result.current.presetMatches.map(p=>p.matches[0].score)).toEqual([62,85]);
  await act(async()=>{await result.current.refresh()});
  expect(invoke).not.toHaveBeenCalled();
  expect(rpc.mock.calls.every(([name,args])=>name==='get_my_matches' && !!args.p_preset_id)).toBe(true);
 });
 it('hides the old selection immediately and discards a late old response',async()=>{
  let oldResolve: (value: ReturnType<typeof payload>)=>void;
  rpc.mockImplementation((name,args)=>({abortSignal:()=>args.p_preset_id==='a'?new Promise(resolve=>{oldResolve=resolve}):Promise.resolve(payload([card('new',72)]))}));
  const {result,rerender}=renderHook(({ids})=>useLiveMatches('user',ids),{initialProps:{ids:['a']},wrapper:wrapper()});
  await waitFor(()=>expect(rpc).toHaveBeenCalledTimes(1));
  rerender({ids:['b']});
  expect(result.current.matches).toEqual([]);
  await waitFor(()=>expect(result.current.matches[0]?.title).toBe('new'));
  await act(async()=>oldResolve(payload([card('old',99)])));
  expect(result.current.matches.map(m=>m.title)).toEqual(['new']);
 });
 it('reads nothing with no selection or while manual catalog mode is enabled',async()=>{
  const {result,rerender}=renderHook(({ids,enabled})=>useLiveMatches('user',ids,enabled),{initialProps:{ids:[],enabled:true},wrapper:wrapper()});
  expect(result.current.matches).toEqual([]);expect(result.current.loading).toBe(false);
  rerender({ids:['a'],enabled:false});
  expect(result.current.matches).toEqual([]);expect(rpc).not.toHaveBeenCalled();expect(invoke).not.toHaveBeenCalled();
 });
 it('returns a read error without falling back to AI, including a partly successful union',async()=>{
  rpc.mockImplementation((name,args)=>({abortSignal:()=>Promise.resolve(args.p_preset_id==='b'?{data:null,error:{message:'offline'}}:payload([card('partial',99)]))}));
  const {result}=renderHook(()=>useLiveMatches('user',['a','b']),{wrapper:wrapper()});
  await waitFor(()=>expect(result.current.error).toBe('offline'));
  expect(result.current.matches).toEqual([]);expect(invoke).not.toHaveBeenCalled();
 });
 it('preserves each original score when one shared offer is unlocked',async()=>{
  rpc.mockImplementation((name,args)=>name==='unlock_job'?Promise.resolve({data:{status:'ok',job:{job_id:'shared',unlocked:true,url:'https://example.com/job',company:'Employer'},access:{is_premium:false}},error:null}):{abortSignal:()=>Promise.resolve(payload([card('shared',args.p_preset_id==='a'?62:85,args.p_preset_id)]))});
  const {result}=renderHook(()=>useLiveMatches('user',['a','b']),{wrapper:wrapper()});
  await waitFor(()=>expect(result.current.matches).toHaveLength(1));
  await act(async()=>{await result.current.unlock('shared')});
  await waitFor(()=>expect(result.current.matches[0].unlocked).toBe(true));
  expect(result.current.presetMatches.map(p=>p.matches[0].score)).toEqual([62,85]);
 });
});
