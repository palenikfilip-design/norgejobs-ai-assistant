"""Live check: a published employer offer is found by the shared filters through its documented facts
(languages typed by name, meals/transport switches, accommodation, immediate start) and never through unknown ones.
Needs a published test offer: OFFER_ID=<public_jobs id> OFFER_QUERY=<word of its title> OFFER_COUNTRY=<country>.
The offer must state: German + English, meals, transport, free accommodation, immediate start, seasonal, 2100 EUR/month.
Read-only for the signed-in agent-test session: never unlocks, never calls AI or e-mail.
Run: OFFER_ID=... python3 src/test/employerOfferFilters_live.py
"""
import json, os, re
from pathlib import Path
import requests
ROOT = Path(__file__).resolve().parents[2]
ENV = (ROOT / '.env').read_text()
def value(k): return re.search(r'^' + k + r'=["\']?([^"\'\n]+)', ENV, re.M)[1]
BASE = value('VITE_SUPABASE_URL'); KEY = value('VITE_SUPABASE_PUBLISHABLE_KEY')
SESSION = json.loads(Path(os.environ.get('CATALOG_SESSION', '/root/.cache/lovable-auth/session.json')).read_text())
assert SESSION['email'].startswith('agent-test+')
OFFER = os.environ['OFFER_ID']; QUERY = os.environ.get('OFFER_QUERY', 'Agenttest'); COUNTRY = os.environ.get('OFFER_COUNTRY', 'Austria')
HIDDEN = ['company', 'description', 'url', 'source_portal', 'location', 'contact_options', 'company_id', 'summary_cs', 'benefits', 'language_requirements', 'score']

def rpc(name, body):
    r = requests.post(f'{BASE}/rest/v1/rpc/{name}', headers={'apikey': KEY, 'Authorization': 'Bearer ' + SESSION['access_token']}, json=body, timeout=55)
    return r.status_code, r.json()
def found(filters):
    status, data = rpc('search_catalog_jobs', {'p_filters': filters, 'p_country': COUNTRY, 'p_query': QUERY, 'p_offset': 0, 'p_limit': 50})
    assert status == 200, (filters, status, data)
    hit = [j for j in data['jobs'] if j['job_id'] == OFFER]
    status, kept = rpc('filter_job_ids', {'p_ids': [OFFER], 'p_filters': filters or {}})
    assert status == 200 and (kept == [OFFER]) == bool(hit), ('recommended and catalog disagree', filters, kept)
    return hit[0] if hit else None

MATCH = [None, {'languages': ['de', 'en']}, {'languages': ['de', 'en', 'cs']}, {'benefits': ['food']}, {'benefits': ['travel_allowance']},
         {'benefits': ['accommodation', 'food', 'travel_allowance']}, {'facets': ['immediate']}, {'facets': ['accommodation']},
         {'kind': 'seasonal'}, {'pay_min': 2000}, {'pay_min': 2000, 'pay_max': 2200}, {'categories': ['hospitality']}, {'region': 'Ischgl'}]
# Not documented on the offer (or contradicted by it): must never match.
NO_MATCH = [{'languages': ['de']}, {'languages': ['en']}, {'benefits': ['company_car']}, {'benefits': ['food', 'training']},
            {'facets': ['english']}, {'facets': ['winter']}, {'facets': ['summer']}, {'kind': 'permanent'},
            {'pay_min': 2200}, {'pay_max': 2000}, {'job_type': 'full_time'}, {'job_type': 'part_time'}, {'region': 'Wien'}]

if __name__ == '__main__':
    before = rpc('get_my_access', {})[1]
    card = found(None); assert card, 'test offer not found'
    assert card['languages_required'] == ['de', 'en'], card['languages_required']
    assert card['benefit_tags'] == ['accommodation', 'food', 'travel_allowance'], card['benefit_tags']
    assert card['starts_immediately'] is True and card['english_ok'] is False and card['accommodation'] == 'included'
    assert card['is_seasonal'] is True and card['season_kind'] is None and card['salary_normalized_eur'] == 2100
    if not card['unlocked']:
        assert not any(k in card for k in HIDDEN), [k for k in HIDDEN if k in card]
        assert 'Skipas' not in json.dumps(card, ensure_ascii=False)  # original benefit text stays hidden
    print('ok card facts', 'locked' if not card['unlocked'] else 'opened')
    for f in MATCH: assert found(f), ('should match', f)
    print('ok', len(MATCH), 'documented filters find the offer')
    for f in NO_MATCH: assert not found(f), ('must not match', f)
    print('ok', len(NO_MATCH), 'unknown or contradicted filters never find it')
    assert before == rpc('get_my_access', {})[1]
    print('ok filtering unlocked nothing')
