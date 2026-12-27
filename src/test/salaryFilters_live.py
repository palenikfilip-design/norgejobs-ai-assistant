"""Read-only salary filter regression for an isolated agent-test account.
SALARY_FIXTURES points to the eight fixture definitions (see docs/development/phase2b3b2).
Does not call AI, payments, e-mail or explicit unlock. Premium card reads use the existing daily ledger.
"""
import json, os
from decimal import Decimal
from pathlib import Path
from offerFilters_live import rpc, search, access, HIDDEN
FIX=json.loads(Path(os.environ.get('SALARY_FIXTURES',str(Path(__file__).resolve().parents[2] / 'docs/development/phase2b3b2/fixtures.json'))).read_text())
IDS=[f['id'] for f in FIX]
LABEL={f['label']:f['id'] for f in FIX}

def check(filters, labels):
    page=search(filters,country='Austria',query='Agentpayverify',limit=20)
    assert page['total']==len(labels), (filters,page['total'],labels)
    assert {j['job_id'] for j in page['jobs']}=={LABEL[l] for l in labels},(filters,page['jobs'],labels)
    status,ids=rpc('filter_job_ids',{'p_ids':IDS,'p_filters':filters})
    assert status==200 and set(ids)=={LABEL[l] for l in labels},('modes disagree',filters,status,ids)
    for j in page['jobs']:
        if not j['unlocked']: assert not any(k in j for k in HIDDEN),j
    return page

if __name__=='__main__':
    before=access()
    page=check({},list(LABEL))
    cards={j['job_id']:j for j in page['jobs']}
    for f in FIX:
        p=cards[f['id']].get('pay')
        if f.get('estimated') or f['min'] is None: assert p is None,(f,p)
        else:
            assert p==dict(min=f['min'],max=f['max'],currency=f['currency'],period=f['period'],basis=f.get('basis')),(f,p)
    print('ok safe facts: amounts, ranges, currencies, documented periods and gross/net')
    check({'pay_min':15,'pay_max':20,'pay_unit':'hour','pay_currency':'EUR'},['Hour'])
    check({'pay_min':20,'pay_unit':'hour','pay_currency':'EUR'},['Czk']) # upper bound 20 cannot satisfy minimum 20 for 15-20
    check({'pay_min':19,'pay_unit':'hour','pay_currency':'EUR'},['Czk'])
    check({'pay_min':2100,'pay_max':2100,'pay_unit':'month','pay_currency':'EUR'},['Month'])
    check({'pay_min':2500,'pay_unit':'month','pay_currency':'EUR'},[])
    check({'pay_min':36000,'pay_max':36000,'pay_unit':'year','pay_currency':'EUR'},['Year'])
    check({'pay_min':4000,'pay_unit':'month','pay_currency':'EUR'},[])
    print('ok same unit only, lower bound, unknown/estimated excluded')
    check({'pay_min':15,'pay_max':20,'pay_unit':'hour','pay_currency':'EUR','pay_unknown':True},['Hour','Unknown','NoUnit','Estimated'])
    check({'pay_min':4000,'pay_unit':'month','pay_currency':'EUR','pay_unknown':True},['Unknown','NoUnit','Estimated'])
    print('ok explicit unknown inclusion, unavailable source rate never becomes unknown salary')
    check({'pay_min':350,'pay_max':500,'pay_unit':'hour','pay_currency':'CZK'},['Hour','Czk'])
    check({'pay_min':500,'pay_max':500,'pay_unit':'hour','pay_currency':'CZK'},['Czk'])
    print('ok conversion from EUR to CZK; no conversion needed for original CZK')
    for f in [{'pay_unit':'weekly'},{'pay_currency':'XXX'},{'pay_unknown':'true'},{'pay_min':5,'pay_max':4},
              {'pay_min':1,'pay_currency':'UAH'}]:
        for name,body in [('search_catalog_jobs',{'p_filters':f}),('filter_job_ids',{'p_ids':IDS,'p_filters':f})]:
            status,data=rpc(name,body);assert status==400,(f,name,status,data)
    for name in ['job_pay_facts','pay_filter_matches']:
        status,_=rpc(name,{})
        assert status in (403,404),(name,status)
    status,_=rpc('search_catalog_jobs',{'p_filters':{'pay_min':1}},anon=True);assert status in (401,403)
    print('ok unavailable chosen rate, invalid payload and private helpers rejected')
    a=search({'pay_min':1,'pay_unit':'hour'},country='Austria',query='Agentpayverify',limit=1)
    b=search({'pay_min':1,'pay_unit':'hour'},country='Austria',query='Agentpayverify',limit=1,offset=1)
    assert a['total']==b['total']==2 and a['jobs'][0]['job_id']!=b['jobs'][0]['job_id']
    assert search({'pay_min':1,'pay_unit':'hour'},country='Austria',query='Agentpayverify',limit=1)['jobs'][0]['job_id']==a['jobs'][0]['job_id']
    print('ok exact totals and stable, disjoint pages')
    after=access()
    plan=os.environ.get('EXPECT_PLAN','free')
    assert before['is_premium']==after['is_premium']==(plan=='premium'),(before,after)
    if plan=='free': assert before==after,(before,after)
    else: assert all(j['unlocked'] for j in page['jobs']),page
    print('ok',plan,'access and shared ledger preserved')
