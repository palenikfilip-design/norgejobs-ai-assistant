// Runs against Lovable Cloud without invoking any AI provider.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { safeFetch } from '../_shared/safeFetch.ts';
const assert = (ok: unknown, message: string) => { if (!ok) throw new Error(message); };
const db = () => {
  const url = Deno.env.get('SUPABASE_URL'); const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Live database test credentials unavailable');
  return createClient(url,key);
};
Deno.test('1F live AI reservation: duplicate, wrong owner/day, late refund and limits', async () => {
  const c=db(), user=crypto.randomUUID(), first=crypto.randomUUID(), second=crypto.randomUUID();
  const rpc=async(fn:string,args:Record<string,unknown>)=>{const {data,error}=await c.rpc(fn,args);if(error)throw error;return data;};
  try {
    const r=await rpc('ai_user_reserve',{_user:user,_kind:'chat',_request:first});assert(r.ok,'reservation failed');
    assert(!(await rpc('ai_user_reserve',{_user:user,_kind:'chat',_request:first})).ok,'duplicate admitted');
    const release={_user:user,_kind:'chat',_request:first,_day:r.usage_date,_refund:true};
    assert(!await rpc('ai_user_release',{...release,_day:'2000-01-01'}),'wrong day refunded');
    assert(!await rpc('ai_user_release',{...release,_user:crypto.randomUUID()}),'wrong user refunded');
    const {error}=await c.from('ai_user_usage').update({inflight_until:'2000-01-01T00:00:00Z'}).eq('user_id',user);if(error)throw error;
    const newer=await rpc('ai_user_reserve',{_user:user,_kind:'chat',_request:second});assert(newer.ok,'new request failed after expiry');
    assert(await rpc('ai_user_release',release),'old reservation not refunded');
    assert(!await rpc('ai_user_release',release),'double refund');
    const {data:row}=await c.from('ai_user_usage').select('*').eq('user_id',user).single();
    assert(row.used===1 && row.active_reservation_id===second && row.inflight_until,'old refund changed new reservation');
    assert(await rpc('ai_user_release',{...release,_request:second,_refund:false}),'new completion failed');
    const {data:after}=await c.from('ai_user_usage').select('*').eq('user_id',user).single();assert(after.used===1&&!after.inflight_until,'successful use not counted');
    const {data:limit}=await c.from('app_limits').select('value').eq('key','ai.free.chat.daily').single();
    await c.from('ai_user_usage').update({used:limit!.value}).eq('user_id',user);
    assert((await rpc('ai_user_reserve',{_user:user,_kind:'chat',_request:crypto.randomUUID()})).reason==='limit','daily limit bypassed');
  } finally {
    await c.from('ai_user_reservations').delete().eq('user_id',user);await c.from('ai_user_usage').delete().eq('user_id',user);
  }
});
Deno.test('1F live concurrent AI admission and idempotent release', async()=>{
  const c=db(),user=crypto.randomUUID();
  try {
    const replies=await Promise.all(Array.from({length:16},()=>c.rpc('ai_user_reserve',{_user:user,_kind:'match',_request:crypto.randomUUID()})));
    assert(replies.every(r=>!r.error),'RPC failed');const admitted=replies.filter(r=>r.data.ok);assert(admitted.length===1,'concurrent admission exceeded one');
    const r=admitted[0].data;const results=await Promise.all(Array.from({length:16},()=>c.rpc('ai_user_release',{_user:user,_kind:'match',_request:r.request_id,_day:r.usage_date,_refund:true})));
    assert(results.filter(r=>r.data===true).length===1,'concurrent double refund');
    const {data:row}=await c.from('ai_user_usage').select('*').eq('user_id',user).single();assert(row.used===0&&!row.inflight_until,'bad refund total');
  } finally {await c.from('ai_user_reservations').delete().eq('user_id',user);await c.from('ai_user_usage').delete().eq('user_id',user);}
});
Deno.test('1F live previous-day refund leaves today intact',async()=>{
  const c=db(),user=crypto.randomUUID(),old=crypto.randomUUID();
  try {
    const {data:r,error}=await c.rpc('ai_user_reserve',{_user:user,_kind:'chat',_request:crypto.randomUUID()});if(error)throw error;
    await c.from('ai_user_usage').insert({user_id:user,kind:'chat',usage_date:'2000-01-01',used:1,active_reservation_id:old});
    await c.from('ai_user_reservations').insert({id:old,user_id:user,kind:'chat',usage_date:'2000-01-01'});
    const {data:released}=await c.rpc('ai_user_release',{_user:user,_kind:'chat',_request:old,_day:'2000-01-01',_refund:true});assert(released,'past reservation release failed');
    const {data:today}=await c.from('ai_user_usage').select('*').eq('user_id',user).eq('usage_date',r.usage_date).single();assert(today.used===1&&today.active_reservation_id===r.request_id&&today.inflight_until,'today changed');
  }finally{await c.from('ai_user_reservations').delete().eq('user_id',user);await c.from('ai_user_usage').delete().eq('user_id',user);}
});
Deno.test('1F live safe fetch blocks local, encoded and DNS-private targets',async()=>{
  for(const url of ['http://127.0.0.1/','http://2130706433/','http://0x7f000001/','http://169.254.169.254/','http://[::ffff:127.0.0.1]/','file:///etc/passwd','http://localhost/','https://127.0.0.1.nip.io/']) {
    let denied=false;try{await safeFetch(url);}catch{denied=true;}assert(denied,`target accepted: ${url}`);
  }
});
Deno.test('1F live legitimate RSS and public redirected listing are readable',async()=>{
  for(const url of ['https://www.nasa.gov/feed/','https://www.ischgl.com/en/jobs']) {
    const res=await safeFetch(url);assert(res.ok,`public source HTTP ${res.status}`);assert(res.url.startsWith('https://'),'final address missing');assert((await res.text()).length>100,'empty source');
  }
});

Deno.test('1F actual RSS adapter blocks configured private URLs and accepts public XML',async()=>{
  const serve=Deno.serve;let run: typeof import('./index.ts').adapterRssFeed;
  try{(Deno as any).serve=()=>({});run=(await import('./index.ts')).adapterRssFeed;}finally{(Deno as any).serve=serve;}
  const source=(url:string)=>({id:crypto.randomUUID(),name:'1F test',source_type:'rss_feed' as const,tier:1,config:{url},country:'Austria',sector:null,is_active:true,last_run_at:null});
  for(const url of ['http://127.0.0.1/','http://2130706433/','http://169.254.169.254/','http://[::1]/','file:///etc/passwd','https://127.0.0.1.nip.io/']) {
    let denied=false;try{await run!(source(url));}catch(e){denied=/not_public|not_allowed/.test(String(e));}assert(denied,'unsafe RSS source accepted');
  }
  const rows=await run!(source('https://www.w3schools.com/xml/note.xml'));assert(Array.isArray(rows),'public XML source failed');
});
