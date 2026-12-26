"""Live RPC regression: use only the current isolated agent-test session.
Run Free, then an isolated active live test subscription with EXPECT_PREMIUM=1.
Never sends AI/email requests. Premium sweep fills only this test user's ledger.
"""
import json,os,re
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import requests
ROOT=Path(__file__).resolve().parents[2]
ENV=(ROOT/'.env').read_text()
def value(k): return re.search(r'^'+k+r'=["\']?([^"\'\n]+)',ENV,re.M)[1]
BASE=value('VITE_SUPABASE_URL'); KEY=value('VITE_SUPABASE_PUBLISHABLE_KEY')
SESSION=json.loads(Path(os.environ.get('CATALOG_SESSION','/root/.cache/lovable-auth/session.json')).read_text())
assert SESSION['email'].startswith('agent-test+')
PREMIUM=os.environ.get('EXPECT_PREMIUM')=='1'
def call(name,body=None,anon=False):
 r=requests.post(BASE+'/rest/v1/rpc/'+name,headers={'apikey':KEY,'Authorization':'Bearer '+(KEY if anon else SESSION['access_token'])},json=body or {},timeout=55)
 return r.status_code,r.json()
def rpc(name,body=None):
 status,data=call(name,body); assert status==200,(name,status,data);return data
def search(country=None,offset=0,limit=20):return rpc('search_catalog_jobs',{'p_country':country,'p_offset':offset,'p_limit':limit})
def assert_locked(c):
 assert c['unlocked'] is False
 for key in ['company','description','url','source_portal','location','contact_options','company_id','summary_cs','benefits']:
  assert key not in c,(key,c['job_id'])
 assert 'score' not in c

def test_unauthorized_and_invalid():
 assert call('search_catalog_jobs',anon=True)[0] in (401,403)
 for body in [{'p_limit':51},{'p_limit':0},{'p_offset':-1},{'p_offset':1000001},{'p_country':''},{'p_limit':None}]:
  assert call('search_catalog_jobs',body)[0]==400,body
 r=requests.get(BASE+'/rest/v1/public_jobs?select=id&limit=1',headers={'apikey':KEY,'Authorization':'Bearer '+SESSION['access_token']},timeout=20)
 assert r.status_code in (401,403) or r.json()==[]
 print('PASS anonymous, invalid pagination and no direct catalog reads')

def test_countries_and_pagination():
 totals={}
 for country in ['Germany','Norway','Switzerland']:
  a=search(country); b=search(country,20); again=search(country)
  assert a['total']>20 and a['total']==b['total']==again['total']
  assert len(a['jobs'])==len(b['jobs'])==20
  assert all(j['country']==country and j['is_active'] for j in a['jobs']+b['jobs'])
  ids=lambda x:[j['job_id'] for j in x['jobs']]
  assert ids(a)==ids(again) and not set(ids(a)).intersection(ids(b))
  assert all('score' not in j for j in a['jobs']+b['jobs'])
  if not PREMIUM:
   for c in a['jobs']+b['jobs']:assert_locked(c)
  totals[country]=a['total']
 empty=search('No such country');assert empty['total']==0 and empty['jobs']==[]
 assert search('Norway',1000000)['jobs']==[]
 print('PASS countries, stable/disjoint pages, exact totals, genuine empty result:',totals)
 Path('/tmp/browser/phase2b/totals-'+('premium' if PREMIUM else 'free')+'.json').write_text(json.dumps(totals))

def test_free_shared_limit():
 if PREMIUM:return
 assert rpc('get_my_access')['is_premium'] is False
 jobs=search('Germany')['jobs'];before=rpc('get_my_access')['jobs_viewed_today'];assert before==0
 for c in jobs[:4]:assert rpc('unlock_job',{'p_job_id':c['job_id']})['status']=='ok'
 assert rpc('get_my_access')['jobs_viewed_today']==4
 assert rpc('unlock_job',{'p_job_id':jobs[4]['job_id']})['status']=='limit_reached'
 assert rpc('unlock_job',{'p_job_id':jobs[0]['job_id']})['status']=='ok'
 cards=rpc('get_job_cards',{'p_ids':[jobs[0]['job_id'],jobs[4]['job_id']]})
 assert next(c for c in cards if c['job_id']==jobs[0]['job_id'])['unlocked']
 assert_locked(next(c for c in cards if c['job_id']==jobs[4]['job_id']))
 page=search('Germany');assert next(c for c in page['jobs'] if c['job_id']==jobs[0]['job_id'])['unlocked']
 assert rpc('get_my_access')['jobs_viewed_today']==4
 print('PASS Free 4/day, fifth refused, repeats free, shared get_job_cards ledger')

def test_premium_cap_parallel():
 if not PREMIUM:return
 assert rpc('get_my_access')['is_premium']
 # Disjoint pages in parallel: new search uses the same serialized cap decision.
 with ThreadPoolExecutor(max_workers=4) as pool:
  results=list(pool.map(lambda offset:search('Germany',offset),range(0,520,20)))
 used=rpc('get_my_access')['jobs_viewed_today'];assert used==400,used
 assert any(not j['unlocked'] for r in results for j in r['jobs'])
 for r in results:
  for j in r['jobs']:
   if not j['unlocked']:assert_locked(j)
 locked=next(j for r in results for j in r['jobs'] if not j['unlocked'])
 assert rpc('unlock_job',{'p_job_id':locked['job_id']})['status']=='rate_limited'
 first=search('Germany')['jobs'][0];assert first['unlocked']
 assert rpc('unlock_job',{'p_job_id':first['job_id']})['status']=='ok'
 assert rpc('get_my_access')['jobs_viewed_today']==400
 print('PASS Premium browsing, concurrent cap 400, protected overflow and repeated unlock')

if __name__=='__main__':
 test_unauthorized_and_invalid();test_countries_and_pagination();test_free_shared_limit();test_premium_cap_parallel()
