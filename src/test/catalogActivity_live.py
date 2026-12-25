"""Four-warning regression checks against deployed Cloud, not frontend unit tests.

Run only with an isolated temporary employer session and fixtures created for
this test. CATALOG_ACTIVITY_FIXTURE names a JSON file outside the repository;
CATALOG_ACTIVITY_SESSION names the temporary session file. Never use real rows.
The fixture contains company_id, active_id, hidden_ids, and optional all_hidden.
Set EXPECT_PREMIUM=1 for the temporary account's active live test subscription.
No AI, notifications or payment-provider calls are made.

Fixture setup: give the temporary account the employer role; insert its company
through its own session with created_at=2001-01-01. Create one active catalog
offer and two inactive offers, plus three active cached matches for this user.
The inactive matches must score above the active one. Pre-unlock the first
inactive offer today, leaving the second never unlocked. Run for Free, then
with an isolated live subscription (remove only the active fixture's unlock
first, to exercise Premium card auto-unlock). Deactivate the active fixture,
set all_hidden=true and repeat both tiers. Remove only fixture rows/roles and
the temporary subscription; retain catalog fixtures as inactive history.
"""
import json
import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[2]
ENV = (ROOT / ".env").read_text()


def env_value(key):
    return re.search(r"^" + key + r"=[\"']?([^\"'\n]+)", ENV, re.M)[1]


BASE = env_value("VITE_SUPABASE_URL")
KEY = env_value("VITE_SUPABASE_PUBLISHABLE_KEY")
SESSION = json.loads(Path(os.environ["CATALOG_ACTIVITY_SESSION"]).read_text())
FIXTURE = json.loads(Path(os.environ["CATALOG_ACTIVITY_FIXTURE"]).read_text())
assert SESSION["email"].startswith("agent-test+"), "Use a temporary test user only"
assert FIXTURE["user_id"] == SESSION["user_id"], "Fixture must belong to the test user"


def request(method, path, body=None, anonymous=False):
    token = KEY if anonymous else SESSION["access_token"]
    response = requests.request(
        method, BASE + "/rest/v1/" + path,
        headers={"apikey": KEY, "Authorization": "Bearer " + token,
                 "Content-Type": "application/json", "Prefer": "return=representation"},
        json=body, timeout=30,
    )
    expected_status = 201 if method == "POST" and not path.startswith("rpc/") else 200
    assert response.status_code == expected_status, (path, response.status_code, response.text)
    return response.json()


def rpc(name, body):
    return request("POST", "rpc/" + name, body)


def access_used():
    access = rpc("get_my_access", {})
    assert access["is_premium"] == (os.environ.get("EXPECT_PREMIUM") == "1")
    return access["jobs_viewed_today"]


def expected_ids():
    return [] if FIXTURE.get("all_hidden") else [FIXTURE["active_id"]]


def test_company_creation_date():
    path = "companies?select=id,created_at,description&id=eq." + FIXTURE["company_id"]
    original = request("GET", path)[0]["created_at"]
    # Fixture was inserted through the employer session with a forged 2001 date.
    assert datetime.now(timezone.utc) - timedelta(days=1) < datetime.fromisoformat(original) <= datetime.now(timezone.utc)
    for forged in ["2001-01-01T00:00:00Z", "2099-01-01T00:00:00Z"]:
        rows = request("PATCH", path, {"created_at": forged, "description": "regression"})
        assert rows[0]["created_at"] == original
        assert rows[0]["description"] == "regression"
    assert request("GET", path)[0]["created_at"] == original


def test_active_cards_only():
    hidden = FIXTURE["hidden_ids"]
    before = access_used()
    assert rpc("get_job_cards", {"p_ids": hidden}) == []
    assert access_used() == before
    cards = rpc("get_job_cards", {"p_ids": hidden + [FIXTURE["active_id"]]})
    assert [card["job_id"] for card in cards] == expected_ids()
    if cards and os.environ.get("EXPECT_PREMIUM") == "1":
        assert cards[0]["unlocked"] is True
    # A previously unlocked inactive offer must still be absent.
    assert not any(card["job_id"] in hidden for card in cards)


def test_inactive_unlock_refused():
    before = access_used()
    for job_id in FIXTURE["hidden_ids"]:
        result = rpc("unlock_job", {"p_job_id": job_id})
        assert result == {"status": "not_found"}
    assert access_used() == before
    result = rpc("unlock_job", {"p_job_id": FIXTURE["active_id"]})
    if FIXTURE.get("all_hidden"):
        assert result == {"status": "not_found"}
        assert access_used() == before
    else:
        assert result["status"] == "ok"
        assert result["job"]["job_id"] == FIXTURE["active_id"]
        assert result["job"]["unlocked"] is True
        after = access_used()
        assert rpc("unlock_job", {"p_job_id": FIXTURE["active_id"]})["status"] == "ok"
        assert access_used() == after


def test_cached_matches_activity_and_pagination():
    expected = expected_ids()
    # Higher-scored hidden matches must not use up the first page or leak counts.
    result = rpc("get_my_matches", {"p_limit": 1, "p_offset": 0})
    assert [row["job_id"] for row in result["matches"]] == expected
    assert result["total"] == len(expected)
    assert result["active"] == len(expected)
    assert rpc("get_my_matches", {"p_limit": 1, "p_offset": 1})["matches"] == []
    full = rpc("get_my_matches", {"p_limit": 50})
    assert [row["job_id"] for row in full["matches"]] == expected
    encoded = json.dumps(full)
    for job_id in FIXTURE["hidden_ids"]:
        assert job_id not in encoded
    assert "hidden-regression" not in encoded


if __name__ == "__main__":
    for test in [test_company_creation_date, test_active_cards_only,
                 test_inactive_unlock_refused, test_cached_matches_activity_and_pagination]:
        test()
        print(test.__name__ + ": PASS")