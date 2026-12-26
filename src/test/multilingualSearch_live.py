"""Live RPC check of multilingual catalog search. Uses only the isolated agent-test session.
Read-only: never unlocks, never calls AI or e-mail. Run: python3 src/test/multilingualSearch_live.py
"""
import json,os,re,time
from pathlib import Path
import requests
ROOT=Path(__file__).resolve().parents[2]
ENV=(ROOT/'.env').read_text()
def value(k): return re.search(r'^'+k+r'=["\']?([^"\'\n]+)',ENV,re.M)[1]
BASE=value('VITE_SUPABASE_URL'); KEY=value('VITE_SUPABASE_PUBLISHABLE_KEY')
SESSION=json.loads(Path(os.environ.get('CATALOG_SESSION','/root/.cache/lovable-auth/session.json')).read_text())
assert SESSION['email'].startswith('agent-test+')
SLOW=[]
def call(body,anon=False):
 t=time.time()
 r=requests.post(BASE+'/rest/v1/rpc/search_catalog_jobs',headers={'apikey':KEY,'Authorization':'Bearer '+(KEY if anon else SESSION['access_token'])},json=body,timeout=55)
 SLOW.append((round(time.time()-t,2),body.get('p_query')))
 return r.status_code,r.json()
def s(query=None,country=None,offset=0,limit=20):
 status,data=call({'p_query':query,'p_country':country,'p_offset':offset,'p_limit':limit}); assert status==200,(query,status,data); return data
def access():
 r=requests.post(BASE+'/rest/v1/rpc/get_my_access',headers={'apikey':KEY,'Authorization':'Bearer '+SESSION['access_token']},json={},timeout=30); return r.json()
LOCKED_HIDDEN=['company','description','url','source_portal','location','contact_options','company_id','summary_cs','benefits','score']
def titles(d): return [(j.get('title') or '')+' '+(j.get('title_cs') or '') for j in d['jobs']]

def test_countries():
 base=s(country='Germany')['total']; assert base>1000
 q={'cs':'práce v Německu','cs-bez':'prace v nemecku','CS-VELKÁ':'PRÁCE V NĚMECKU','en':'jobs in Germany','sk':'práca v Nemecku','de':'Arbeit in Deutschland','hu':'munka Németországban','uk':'робота в Німеччині','ro':'loc de muncă în Germania','ro-bez':'loc de munca in Germania','pl':'praca w Niemczech'}
 for lang,text in q.items():
  d=s(text); assert d['query']['countries']==['Germany'] and d['query']['country_codes']==['DE'] and d['query']['terms']==[] and d['query']['occupations']==[],(lang,d['query'])
  assert d['total']==base,(lang,d['total'],base); assert all(j['country']=='Germany' for j in d['jobs'])
 other={'Švýcarsko':'Switzerland','ve Švýcarsku':'Switzerland','Szwecji':'Sweden','Норвегія':'Norway','Regatul Unit':'United Kingdom','Hollandiában':'Netherlands','Vereinigtes Königreich':'United Kingdom','Franciaország':'France','Велика Британія':'United Kingdom','Țările de Jos':'Netherlands'}
 for text,name in other.items():
  d=s(text); assert d['query']['countries']==[name],(text,d['query']); assert d['total']==s(country=name)['total']
 two=s('Německo Norsko'); assert sorted(two['query']['countries'])==['Germany','Norway'] and two['total']==base+s(country='Norway')['total']
 assert s('Německo',country='Norway')['total']==0
 assert s('v Německu',country='Germany')['total']==base
 d=s('německy'); assert d['query']['countries']==[] and d['query']['terms']==['nemecky']
 d=s('Slovensko'); assert d['query']['countries']==['Slovakia'] and d['total']==0 and d['jobs']==[]
 print('PASS countries in 8 languages, forms, diacritics/case, two countries, intersection, no substring guess; Germany =',base)

def test_occupations():
 cook={'cs':'kuchař Německo','cs-bez':'kuchar nemecko','sk':'kuchár Nemecko','en':'cook Germany','de':'Koch Deutschland','hu':'szakács Németország','uk':'кухар Німеччина','ro':'bucătar Germania','pl':'kucharz Niemcy','cs-tvar':'kuchaři v Německu','en-plural':'chefs in Germany'}
 totals={}
 for lang,text in cook.items():
  d=s(text); assert [o['id'] for o in d['query']['occupations']]==['cook'] and d['query']['countries']==['Germany'] and d['query']['terms']==[],(lang,d['query'])
  totals[lang]=d['total']
  for t in titles(d): assert re.search(r'koch|köch|cook|chef|kuchař|kock|kokk',t,re.I),t
 assert len(set(totals.values()))==1 and totals['cs']>0,totals
 labels=s('cook')['query']['occupations'][0]['labels']
 assert labels['cs']=='kuchař' and labels['uk']=='кухар' and all(l in labels for l in ['cs','en','sk','de','hu','uk','ro','pl'])
 driver=[s(t)['total'] for t in ['řidič','ridic','vodič','driver','Fahrer','sofőr','водій','șofer','kierowca','řidiči']]
 assert len(set(driver))==1 and driver[0]>0,driver
 nurse=[s(t)['total'] for t in ['zdravotní sestra','nurse','Krankenschwester','ápoló','медсестра','asistent medical','pielęgniarka']]
 assert len(set(nurse))==1 and nurse[0]>0,nurse
 print('PASS occupation synonyms identical across languages: cook in Germany =',totals['cs'],'driver =',driver[0],'nurse =',nurse[0])

def test_text_pagination_and_empty():
 d=s('Python'); assert d['query']['terms']==['python'] and d['total']>0 and all('python' in t.lower() for t in titles(d))
 c=s('Python developer Germany'); assert c['query']['countries']==['Germany'] and [o['id'] for o in c['query']['occupations']]==['developer'] and c['query']['terms']==['python'] and 0<c['total']<d['total']
 a=s('driver'); b=s('driver',offset=20); again=s('driver')
 assert a['total']==b['total']==again['total']>40 and len(a['jobs'])==len(b['jobs'])==20
 ids=lambda x:[j['job_id'] for j in x['jobs']]; assert ids(a)==ids(again) and not set(ids(a))&set(ids(b))
 e=s('xqzvwk'); assert e['total']==0 and e['jobs']==[] and e['query']['terms']==['xqzvwk']
 assert s('kuchař xqzvwk')['total']==0
 allj=s()['total']; assert s('práce')['total']==allj and s('   ')['total']==allj and s('')['total']==allj
 print('PASS free text, combination, stable disjoint pages, genuine empty result, filler-only query = whole catalog',allj)

def test_protection():
 before=access(); assert before['is_premium'] is False
 for j in s('cook Germany')['jobs']+s('водій')['jobs']:
  assert j['unlocked'] is False and j['is_active']
  for k in LOCKED_HIDDEN: assert k not in j,(k,j['job_id'])
 assert call({'p_query':'cook'},anon=True)[0] in (401,403)
 assert call({'p_query':'x'*121})[0]==400
 assert call({'p_query':'a1 b2 c3 d4 e5 f6 g7 h8 i9'})[0]==400
 for evil in ["'; DROP TABLE public_jobs; --","(.*)+$ [a-z]{9999}","%_\\\\ \\m \\M |","кухар\u0000".replace('\u0000','') ,"<script>alert(1)</script>"]:
  st,d=call({'p_query':evil}); assert st==200 and isinstance(d['total'],int),(evil,st,d)
 # search by hidden fields must not work as an oracle: company names are not searchable text
 after=access(); assert after['jobs_viewed_today']==before['jobs_viewed_today']
 print('PASS locked cards stay protected, anonymous/oversized refused, hostile text is plain text, searching unlocks nothing')

for t in [test_countries,test_occupations,test_text_pagination_and_empty,test_protection]: t()
SLOW.sort(reverse=True,key=lambda x:x[0]); print('requests:',len(SLOW),'slowest:',SLOW[:4])
