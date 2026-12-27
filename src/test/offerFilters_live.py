"""Live check of the shared offer filters (whole catalog + recommended ids) against deployed Cloud.
Uses only the isolated agent-test session. Read-only: never unlocks, never calls AI or e-mail.
Run: python3 src/test/offerFilters_live.py   (EXPECT_PLAN=premium for a Premium session)
"""
import json, os, re, time, unicodedata
from pathlib import Path
import requests
ROOT = Path(__file__).resolve().parents[2]
ENV = (ROOT / '.env').read_text()
def value(k): return re.search(r'^' + k + r'=["\']?([^"\'\n]+)', ENV, re.M)[1]
BASE = value('VITE_SUPABASE_URL'); KEY = value('VITE_SUPABASE_PUBLISHABLE_KEY')
SESSION = json.loads(Path(os.environ.get('CATALOG_SESSION', '/root/.cache/lovable-auth/session.json')).read_text())
assert SESSION['email'].startswith('agent-test+')
TIMES = []
def rpc(name, body, anon=False):
    t = time.time()
    r = requests.post(f'{BASE}/rest/v1/rpc/{name}', headers={'apikey': KEY, 'Authorization': 'Bearer ' + (KEY if anon else SESSION['access_token'])}, json=body, timeout=55)
    TIMES.append((round(time.time() - t, 2), name, json.dumps(body.get('p_filters'), ensure_ascii=False)))
    return r.status_code, r.json()
def search(filters=None, country=None, query=None, offset=0, limit=50):
    status, data = rpc('search_catalog_jobs', {'p_filters': filters, 'p_country': country, 'p_query': query, 'p_offset': offset, 'p_limit': limit})
    assert status == 200, (filters, status, data)
    return data
def norm(t):
    return ''.join(c for c in unicodedata.normalize('NFD', (t or '').lower()) if unicodedata.category(c) != 'Mn')
HIDDEN = ['company', 'description', 'url', 'source_portal', 'location', 'contact_options', 'company_id', 'summary_cs', 'benefits', 'language_requirements', 'score']
BENEFITS = {'accommodation', 'food', 'company_car', 'travel_allowance', 'health_insurance', 'training', 'relocation_support', 'performance_bonus', 'remote_work', 'flexible_hours'}
PART = re.compile(r'(part[ _-]?time|teilzeit|temps partiel|deltid|deeltijd|minijob)', re.I)
FULL = re.compile(r'(full[ _-]?time|vollzeit|temps plein|heltid|voltijd)', re.I)

# filter -> what every returned card must show
CASES = {
    'category':      ({'categories': ['hospitality', 'logistics']}, lambda j: j['display_category'] in ('hospitality', 'logistics')),
    'seasonal':      ({'kind': 'seasonal'}, lambda j: j['is_seasonal'] is True or j['season_kind'] is not None),
    'permanent':     ({'kind': 'permanent'}, lambda j: j['is_seasonal'] is False and j['season_kind'] is None),
    'winter':        ({'facets': ['winter']}, lambda j: j['season_kind'] == 'winter'),
    'summer':        ({'facets': ['summer']}, lambda j: j['season_kind'] == 'summer'),
    'immediate':     ({'facets': ['immediate']}, lambda j: j['starts_immediately'] is True),
    'accommodation': ({'facets': ['accommodation']}, lambda j: j['accommodation'] == 'included'),
    'english':       ({'facets': ['english']}, lambda j: j['english_ok'] is True),
    'full_time':     ({'job_type': 'full_time'}, lambda j: FULL.search(j['job_type'] or '') and not PART.search(j['job_type'] or '')),
    'part_time':     ({'job_type': 'part_time'}, lambda j: PART.search(j['job_type'] or '')),
    'remote':        ({'job_type': 'remote'}, lambda j: (j['country'] or '').lower() == 'remote' or re.search(r'(remote|home[ -]?office|telework)', j['job_type'] or '', re.I)),
    'region':        ({'region': 'Münch'}, lambda j: 'munch' in norm(j['region'])),
    'pay_min':       ({'pay_min': 3000}, lambda j: j.get('pay') and j['pay']['period'] == 'month' and j['pay']['currency'] == 'EUR' and j['pay']['min'] >= 3000),
    'pay_range':     ({'pay_min': 2000, 'pay_max': 3000}, lambda j: j.get('pay') and j['pay']['period'] == 'month' and j['pay']['currency'] == 'EUR' and 2000 <= j['pay']['min'] <= 3000),
    'countries':     ({'countries': ['norway', 'Austria']}, lambda j: j['country'] in ('Norway', 'Austria')),
    'lang_de':       ({'languages': ['de']}, lambda j: j['languages_required'] == ['de']),
    'lang_de_en':    ({'languages': ['en', 'de']}, lambda j: j['languages_required'] and set(j['languages_required']) <= {'de', 'en'}),
    'benefit_food':  ({'benefits': ['food']}, lambda j: 'food' in j['benefit_tags']),
    'benefit_two':   ({'benefits': ['food', 'travel_allowance']}, lambda j: {'food', 'travel_allowance'} <= set(j['benefit_tags'])),
    'benefit_home':  ({'benefits': ['accommodation']}, lambda j: 'accommodation' in j['benefit_tags']),
    'combined':      ({'categories': ['hospitality'], 'kind': 'permanent', 'job_type': 'full_time', 'countries': ['Germany']},
                      lambda j: j['display_category'] == 'hospitality' and j['is_seasonal'] is False and j['season_kind'] is None and j['country'] == 'Germany'
                                and bool(FULL.search(j['job_type'] or '')) and not PART.search(j['job_type'] or '')),
}

def test_access_and_options():
    for name, body in (('search_catalog_jobs', {'p_filters': {'kind': 'seasonal'}}), ('filter_job_ids', {'p_ids': [], 'p_filters': {}}), ('catalog_filter_options', {})):
        status, _ = rpc(name, body, anon=True); assert status in (401, 403), (name, status)
    for name in ('catalog_candidate_ids', 'job_type_kind', 'offer_filter_texts'):
        status, _ = rpc(name, {}); assert status in (403, 404), (name, status)
    status, options = rpc('catalog_filter_options', {}); assert status == 200
    assert len(options['categories']) == 14 and len(options['occupations']) == 27
    assert all(o['labels'].get('cs') and o['labels'].get('en') for o in options['occupations'])
    return options

def test_each_filter(total):
    counts = {}
    for name, (filters, holds) in CASES.items():
        d = search(filters)
        assert 0 <= d['total'] <= total, name
        assert d['jobs'] or d['total'] == 0, name
        for j in d['jobs']:
            assert holds(j), (name, {k: j.get(k) for k in ('country', 'region', 'display_category', 'is_seasonal', 'season_kind', 'job_type', 'salary_normalized_eur', 'accommodation', 'english_ok', 'starts_immediately')})
            if not j['unlocked']: assert not any(k in j for k in HIDDEN), (name, [k for k in HIDDEN if k in j])
            assert 'score' not in j
            assert set(j['benefit_tags']) <= BENEFITS and all(re.fullmatch('[a-z]{2}', c) for c in j['languages_required']), name
        counts[name] = d['total']
    assert counts['seasonal'] + counts['permanent'] < total  # unknown seasonality matches neither
    assert counts['combined'] <= min(search({'categories': ['hospitality']})['total'], counts['permanent'], counts['full_time'])
    assert search({'facets': ['winter', 'summer']})['total'] == 0
    assert counts['lang_de'] < counts['lang_de_en'] and counts['benefit_two'] <= counts['benefit_food']
    assert counts['benefit_home'] >= counts['accommodation']
    return counts

def test_professions_match_text_search():
    for prof, word in (('cook', 'kuchař'), ('driver', 'řidič'), ('nurse', 'zdravotní sestra')):
        a, b = search({'professions': [prof]}, country='Germany'), search(query=word, country='Germany')
        assert a['total'] == b['total'] > 0, (prof, a['total'], b['total'])
        assert [j['job_id'] for j in a['jobs']] == [j['job_id'] for j in b['jobs']]
    both = search({'professions': ['cook', 'driver']}, country='Germany')['total']
    assert both == search({'professions': ['cook']}, country='Germany')['total'] + search({'professions': ['driver']}, country='Germany')['total'] - search({'professions': ['cook']}, country='Germany', query='řidič')['total']

def test_combines_with_text_country_and_pages():
    base = search({'job_type': 'full_time'}, country='Germany', query='kuchař')
    assert 0 < base['total'] < search(country='Germany', query='kuchař')['total']
    f = {'job_type': 'full_time'}
    p1, p2 = search(f, country='Germany', limit=20), search(f, country='Germany', limit=20, offset=20)
    assert p1['total'] == p2['total'] and not {j['job_id'] for j in p1['jobs']} & {j['job_id'] for j in p2['jobs']}
    assert search(f, country='Germany', limit=20)['jobs'][0]['job_id'] == p1['jobs'][0]['job_id']
    assert search(None)['total'] == search({})['total']

def test_invalid_requests_rejected():
    bad = [{'unknown': 1}, {'kind': 'x'}, {'kind': 1}, {'facets': ['bad']}, {'facets': 'winter'}, {'categories': ['nope']}, {'professions': ['nope']},
           {'job_type': 'any'}, {'pay_min': -1}, {'pay_max': 'x'}, {'pay_min': 10 ** 9}, {'region': 'x' * 81}, {'region': 5}, {'countries': ['x'] * 41},
           {'countries': [1]}, {'languages': ['deu']}, {'languages': ['DE']}, {'benefits': ['free text']}, {'benefits': 'food'}, {'categories': ["tech' OR 1=1 --"]}, [], 'x', 5]
    for f in bad:
        status, data = rpc('search_catalog_jobs', {'p_filters': f}); assert status == 400, (f, status, data)
        status, data = rpc('filter_job_ids', {'p_ids': [], 'p_filters': f}); assert status == 400, (f, status, data)
    hostile = search({'region': "%' OR 1=1; DROP TABLE public_jobs; --"}); assert hostile['total'] == 0
    status, _ = rpc('filter_job_ids', {'p_ids': ['00000000-0000-4000-8000-000000000000'] * 2001, 'p_filters': {}}); assert status == 400

def test_recommended_ids_agree_with_catalog():
    """filter_job_ids applied to a page of offers keeps exactly those the catalog filter keeps."""
    page = search(country='Germany', limit=50)['jobs'] + search({'kind': 'seasonal'}, limit=50)['jobs'] + search({'pay_min': 1}, limit=50)['jobs'] + search({'facets': ['english']}, limit=30)['jobs']
    cards = {j['job_id']: j for j in page}; ids = list(cards) + ['00000000-0000-4000-8000-000000000000']
    for name, (filters, holds) in CASES.items():
        status, kept = rpc('filter_job_ids', {'p_ids': ids, 'p_filters': filters}); assert status == 200, (name, kept)
        assert set(kept) == {i for i, j in cards.items() if holds(j)}, (name, len(kept))
    status, kept = rpc('filter_job_ids', {'p_ids': ids, 'p_filters': {}}); assert set(kept) == set(cards)

def access():
    return rpc('get_my_access', {})[1]

if __name__ == '__main__':
    before = access()
    total = search(None)['total']
    options = test_access_and_options(); print('ok access and options')
    counts = test_each_filter(total); print('ok each filter', total, counts)
    test_professions_match_text_search(); print('ok professions = dictionary text search')
    test_combines_with_text_country_and_pages(); print('ok combination, stable pages')
    test_invalid_requests_rejected(); print('ok invalid rejected')
    test_recommended_ids_agree_with_catalog(); print('ok recommended ids agree')
    after = access()
    if os.environ.get('EXPECT_PLAN') == 'premium':
        # Premium browsing opens cards, but never beyond the daily bulk cap; above it cards stay locked.
        assert before.get('is_premium') is True and after.get('is_premium') is True, (before, after)
        print('ok Premium plan kept; access after run:', after)
    else:
        assert before.get('is_premium') is False and before == after, (before, after); print('ok filters never unlock (Free)')
    print('slowest', sorted(TIMES, reverse=True)[:6])
