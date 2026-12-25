import { safeFetch } from '../_shared/safeFetch.ts';
const assert=(ok:unknown,message:string)=>{if(!ok)throw new Error(message);};
// Suppress only server registration while importing the production adapter.
// Network requests still use the real production safeFetch implementation.
async function adapter(){
  const serve=Deno.serve;
  try{(Deno as any).serve=()=>({});return (await import('./index.ts')).adapterHtmlIschgl;}
  finally{(Deno as any).serve=serve;}
}
Deno.test('1F actual HTML adapter blocks private source configurations',async()=>{
  const run=await adapter();
  for(const url of ['http://127.0.0.1/','http://169.254.169.254/','http://2130706433/','http://[::1]/','file:///etc/passwd','https://127.0.0.1.nip.io/']) {
    const messages:string[]=[];const error=console.error;
    try{
      console.error=(...args)=>messages.push(args.map(String).join(' '));
      const rows=await run({id:crypto.randomUUID(),company_name:'1F test',ats_type:'html_ischgl',ats_config:{listing_url:url},country:'Austria'});
      assert(rows.length===0&&messages.some(m=>/not_public|not_allowed/.test(m)),'unsafe source was not rejected');
    }finally{console.error=error;}
  }
});
Deno.test('1F controlled redirects reject internal targets before a second connection',async()=>{
  for(const location of ['http://127.0.0.1/','http://169.254.169.254/latest/meta-data/','https://inside.attacker.org/','file:///etc/passwd']) {
    let connections=0,denied=false;
    const connect=async()=>{connections++;let sent=false;return {write:async(p:Uint8Array)=>p.length,read:async(p:Uint8Array)=>{if(sent)return null;sent=true;const reply=new TextEncoder().encode('HTTP/1.1 302 Found\r\nLocation: '+location+'\r\n\r\n');p.set(reply);return reply.length;},close:()=>{}};};
    try{await safeFetch('https://public.hotel.at/',{},{connect,resolve:async(host)=>host==='inside.attacker.org'?['10.0.0.1']:['93.184.216.34']});}catch(e){denied=/not_public|not_allowed/.test(String(e));}
    assert(denied&&connections===1,'redirect reached a forbidden second connection');
  }
});
Deno.test('1F actual HTML adapter reads a legitimate public page',async()=>{
  const run=await adapter();const messages:string[]=[];const error=console.error;
  try{console.error=(...args)=>messages.push(args.map(String).join(' '));
    const rows=await run({id:crypto.randomUUID(),company_name:'1F test',ats_type:'html_ischgl',ats_config:{listing_url:'https://www.w3schools.com/html/default.asp'},country:'Austria'});
    assert(rows.length===0&&!messages.length,'legitimate public page failed');
  }finally{console.error=error;}
});
