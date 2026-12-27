"""Overlapping preset results against deployed Cloud (no AI, no real rows).

Fixture, created for a temporary agent-test user only: presets A and B active,
C inactive (ids in PRESET_OVERLAP_FIXTURE as a, b, c). Offer X is stored in A
with score 60, in B with 85 and in C with 99; offer Y only in A (70); offer Z
only in B (55). PRESET_OVERLAP_SESSION names the temporary session file.
Remove only fixture rows afterwards.
"""
import json
import os
import re
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[2]
ENV = (ROOT / ".env").read_text()


def env_value(key):
    return re.search(r"^" + key + r"=[\"']?([^\"'\n]+)", ENV, re.M)[1]


BASE = env_value("VITE_SUPABASE_URL")
KEY = env_value("VITE_SUPABASE_PUBLISHABLE_KEY")
SESSION = json.loads(Path(os.environ["PRESET_OVERLAP_SESSION"]).read_text())
FIX = json.loads(Path(os.environ["PRESET_OVERLAP_FIXTURE"]).read_text())
assert SESSION["email"].startswith("agent-test+"), "Use a temporary test user only"
HEADERS = {"apikey": KEY, "Authorization": "Bearer " + SESSION["access_token"],
           "Content-Type": "application/json"}


def rpc(name, body):
    r = requests.post(f"{BASE}/rest/v1/rpc/{name}", headers=HEADERS, json=body, timeout=30)
    assert r.status_code == 200, (name, r.status_code, r.text)
    return r.json()


def matches(preset):
    body = {"p_limit": 50, "p_offset": 0}
    if preset:
        body["p_preset_id"] = preset
    return rpc("get_my_matches", body)


def by_job(result):
    return {m["job_id"]: m for m in result["matches"]}


def test_each_preset_keeps_its_own_score():
    a, b = by_job(matches(FIX["a"])), by_job(matches(FIX["b"]))
    assert sorted(m["score"] for m in a.values()) == [60, 70]
    assert sorted(m["score"] for m in b.values()) == [55, 85]
    shared = set(a) & set(b)
    assert len(shared) == 1
    x = shared.pop()
    assert (a[x]["score"], b[x]["score"]) == (60, 85)
    assert a[x]["match_id"] != b[x]["match_id"]
    return x


def test_read_without_preset_returns_each_offer_once():
    result = matches(None)
    jobs = [m["job_id"] for m in result["matches"]]
    assert len(jobs) == len(set(jobs)) == 3 == result["active"] == result["total"]
    assert max(m["score"] for m in result["matches"]) == 99  # highest stored, never blended


def test_locked_cards_hide_protected_fields():
    for preset in (FIX["a"], FIX["b"]):
        for m in matches(preset)["matches"]:
            if not m.get("unlocked"):
                assert not ({"url", "company", "description", "source_portal"} & set(m)), m


def test_one_unlock_opens_the_offer_in_every_preset(x):
    before = rpc("get_my_access", {})
    rpc("unlock_job", {"p_job_id": x})
    rpc("unlock_job", {"p_job_id": x})
    after = rpc("get_my_access", {})
    assert by_job(matches(FIX["a"]))[x]["unlocked"] and by_job(matches(FIX["b"]))[x]["unlocked"]
    return before, after


def test_user_cannot_write_results():
    r = requests.post(f"{BASE}/rest/v1/cached_matches", headers=HEADERS, timeout=30,
                      json={"user_id": SESSION["user_id"], "preset_id": FIX["a"],
                            "job_title": "x", "job_url": "https://example.com/x", "score": 100})
    assert r.status_code in (401, 403), (r.status_code, r.text)


def test_deleting_one_preset_results_keeps_the_other(x):
    r = requests.delete(f"{BASE}/rest/v1/cached_matches?preset_id=eq.{FIX['a']}", headers=HEADERS, timeout=30)
    assert r.status_code in (200, 204), r.text
    assert matches(FIX["a"])["matches"] == []
    assert by_job(matches(FIX["b"]))[x]["score"] == 85


if __name__ == "__main__":
    x = test_each_preset_keeps_its_own_score(); print("ok own score per preset")
    test_read_without_preset_returns_each_offer_once(); print("ok dedupe without preset")
    test_locked_cards_hide_protected_fields(); print("ok locked cards")
    print("access before/after:", test_one_unlock_opens_the_offer_in_every_preset(x))
    test_user_cannot_write_results(); print("ok no client writes")
    if os.environ.get("RUN_DELETE") == "1":
        test_deleting_one_preset_results_keeps_the_other(x); print("ok delete scoped to preset")
