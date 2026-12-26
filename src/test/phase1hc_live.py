"""Phase 1H-C live check of the three edge functions that validate with Zod.
Sends only requests that can never trigger an e-mail (invalid bodies, unknown ids,
missing rights). Usage: FN=<function|all> python3 src/test/phase1hc_live.py
Sessions: /tmp/browser/phase1hc/{admin,free}.json (lovable auth-session)."""
import json, os, sys, urllib.request, urllib.error
REF = "ezcenlkjuxvfuagxqikj"
KEY = [l.split("=", 1)[1].strip().strip('"') for l in open(".env") if l.startswith("VITE_SUPABASE_PUBLISHABLE_KEY")][0]
D = "/tmp/browser/phase1hc"
tok = lambda who: json.load(open(f"{D}/{who}.json"))["access_token"] if who else KEY
U = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b"   # valid v4, exists nowhere
ODD = "11111111-1111-1111-1111-111111111111"  # accepted by Zod 3; must stay accepted

def call(fn, who, body, method="POST", raw=None):
    data = raw if raw is not None else json.dumps(body).encode()
    r = urllib.request.Request(f"https://{REF}.supabase.co/functions/v1/{fn}", data=data, method=method,
        headers={"apikey": KEY, "Authorization": f"Bearer {tok(who)}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=30) as x: s, t = x.status, x.read().decode()
    except urllib.error.HTTPError as e: s, t = e.code, e.read().decode()
    try:
        j = json.loads(t)
        if isinstance(j.get("error"), dict): j = {"error_fields": sorted(j["error"].keys())}
    except Exception: j = t[:80]
    return s, j

CASES = {
 "public-company-logo": [(None, b) for b in [{}, {"slug": ""}, {"slug": "a b"}, {"slug": "../x"}, {"slug": "a/b"}, {"slug": "a" * 256}, {"slug": 1}, {"slug": None}, {"slug": ["a"]}, {"slug": "a\n"}, {"slug": "á"}, None, [],
      {"slug": "neexistujici-firma-1hc"}, {"slug": "a" * 255}, {"slug": "neexistujici-firma-1hc", "path": "x/y.png"}]],
 "notify-new-application": [(None, {"application_id": U})] + [("free", b) for b in [{}, None, [], "x", {"application_id": ""}, {"application_id": "x"}, {"application_id": 1}, {"application_id": None}, {"application_id": [U]},
      {"application_id": U + " "}, {"application_id": U + "'--"}, {"application_id": U.replace("-", "")}, {"application_id": U}, {"application_id": ODD}, {"application_id": U.upper()},
      {"application_id": U, "to": "evil@example.com", "subject": "x", "html": "<b>x</b>", "message": "x"}]],
 "notify-employer-review": [(None, {"event": "company_approved", "company_id": U}), ("free", {"event": "company_approved", "company_id": U}), ("free", {})] + [("admin", b) for b in [{}, {"event": "company_approved"},
      {"event": "x", "company_id": U}, {"event": "COMPANY_APPROVED", "company_id": U}, {"event": ["company_approved"], "company_id": U}, {"event": "company_approved", "company_id": "x"},
      {"event": "company_approved", "company_id": U, "job_id": "x"}, {"event": "company_approved", "company_id": U, "job_id": None}, {"event": "company_rejected", "company_id": U, "note": "a" * 2001},
      {"event": "company_rejected", "company_id": U, "note": 1}, {"event": "company_approved", "company_id": U}, {"event": "company_approved", "company_id": ODD},
      {"event": "company_rejected", "company_id": U, "job_id": U, "note": "a" * 2000}, {"event": "company_approved", "company_id": U, "to": "evil@example.com"}]],
}
want = os.environ.get("FN", "all")
for fn, cases in CASES.items():
    if want not in ("all", fn): continue
    for who, body in cases:
        s, j = call(fn, who, body)
        b = json.dumps(body, ensure_ascii=False)
        print(f"{fn} | {who or 'anon'} | {b if len(b) < 70 else b[:50] + '…len' + str(len(b))} | {s} | {json.dumps(j, ensure_ascii=False, sort_keys=True)}")
    s, j = call(fn, "free", None, raw=b"{not json")
    print(f"{fn} | free | <broken json> | {s} | {json.dumps(j, sort_keys=True)}")
