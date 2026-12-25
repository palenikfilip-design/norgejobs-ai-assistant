"""Targeted live security checks; requires isolated 1F fixtures and temporary sessions.
Run after the fixture procedure in docs/security/phase1f-verification.md, never with
real applicant/company fixture ids. Does not invoke AI or send notification emails.
"""
import json,os,re,uuid
from pathlib import Path
import requests
ROOT=Path(__file__).resolve().parents[2]
ENV=(ROOT/'.env').read_text()
def value(key):return re.search(r'^'+key+r'=["\']?([^"\'\n]+)',ENV,re.M)[1]
BASE=value('VITE_SUPABASE_URL');KEY=value('VITE_SUPABASE_PUBLISHABLE_KEY')
CACHE=Path(os.environ.get('PHASE1F_SESSION_DIR','/root/.cache/lovable-auth'))
FIXTURE=json.loads(Path(os.environ.get('PHASE1F_FIXTURE','/tmp/browser/phase1f/state.json')).read_text())
def session(who):return json.loads((CACHE/('phase1f-'+who+'.json')).read_text())
def request(who,method,path,body=None):
 token=session(who)['access_token'] if who else KEY
 r=requests.request(method,BASE+path,headers={'apikey':KEY,'Authorization':'Bearer '+token,'Content-Type':'application/json','Prefer':'return=representation'},json=body,timeout=55)
 try:data=r.json()
 except:data=None
 return r.status_code,data

def test_reveal_privacy():
 for who in [None,'admin','test','applicant']:
  status,_=request(who,'GET','/rest/v1/employer_job_email_reveals?select=user_id,revealed_at');assert status in (401,403)
 status,count=request('test','POST','/rest/v1/rpc/get_employer_email_reveal_count',{'p_job_id':FIXTURE['job_id']});assert status==200 and count==1
 status,_=request('applicant','POST','/rest/v1/rpc/get_employer_email_reveal_count',{'p_job_id':FIXTURE['job_id']});assert status==403

def test_statistics_server_only():
 for who in ['admin','test','applicant']:
  status,_=request(who,'POST','/rest/v1/chat_extractions',{'user_id':session(who)['user_id'],'raw_message':'1F forged','extracted_data':{},'routed_to':'preset','confidence':'high'});assert status==403
 status,_=request('admin','GET','/rest/v1/chat_extractions?select=id&limit=1');assert status==200

def test_reports_queue_only():
 status,rows=request('admin','GET','/rest/v1/employer_jobs?select=reports_count,is_reported_hidden,status&id=eq.'+FIXTURE['job_id']);assert status==200 and rows[0]['reports_count']==2 and not rows[0]['is_reported_hidden']
 status,_=request('applicant','POST','/rest/v1/job_reports',{'user_id':session('applicant')['user_id'],'job_id':FIXTURE['public_job_id'],'reason':'other'});assert status==409
 status,rows=request('test','GET','/rest/v1/job_applications?select=note&id=eq.'+FIXTURE['application_id']);assert status==200 and rows[0]['note']==FIXTURE['application_text']

def test_ai_reservations_server_only():
 for who in ['admin','test','applicant']:
  user=session(who)['user_id'];rid=str(uuid.uuid4())
  status,_=request(who,'POST','/rest/v1/rpc/ai_user_reserve',{'_user':user,'_kind':'chat','_request':rid});assert status==403
  status,_=request(who,'POST','/rest/v1/rpc/ai_user_release',{'_user':user,'_kind':'chat','_request':rid,'_day':'2026-12-25','_refund':True});assert status==403

def test_admin_chat_isolation():
 status,rows=request('admin','GET','/rest/v1/archiles_chat_history?select=id&id=in.(fa1f0001-1111-4111-8111-111111111111,fa1f0002-1111-4111-8111-111111111111)');assert status==200 and [r['id'] for r in rows]==['fa1f0001-1111-4111-8111-111111111111']
 for who in ['test','applicant']:
  status,rows=request(who,'GET','/rest/v1/archiles_chat_history?select=id');assert status in (401,403) or rows==[]

def test_audit_history_immutable():
 for who in ['admin','test','applicant']:
  status,_=request(who,'POST','/rest/v1/archiles_autonomy_log',{'changed_by':session(who)['user_id'],'old_values':{},'new_values':{}});assert status==403
  status,_=request(who,'PATCH','/rest/v1/archiles_autonomy_log?id=eq.11111111-1111-4111-8111-111111111111',{'new_values':{'forged':True}});assert status==403
  status,_=request(who,'DELETE','/rest/v1/archiles_autonomy_log?id=eq.11111111-1111-4111-8111-111111111111');assert status==403
 status,_=request('admin','GET','/rest/v1/archiles_autonomy_log?select=id');assert status==200

if __name__=='__main__':
 for test in [test_reveal_privacy,test_statistics_server_only,test_reports_queue_only,test_ai_reservations_server_only,test_admin_chat_isolation,test_audit_history_immutable]:
  test();print(test.__name__+': PASS')
