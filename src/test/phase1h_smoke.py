import asyncio, json, os, sys
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context

STEP = os.environ.get("STEP", "x")
STRICT = os.environ.get("ROUTER_STRICT", "0") == "1"
SHOTS = Path(__file__).parent / "screenshots" / STEP
SHOTS.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=20_000)
BASE = "http://localhost:8080"
LOC = {l: json.load(open(f"/dev-server/src/i18n/locales/{l}.json")) for l in ["cs", "en", "sk", "de", "pl"]}
errors = []

def watch(page):
    page.on("pageerror", lambda e: (errors.append(str(e)), print("PAGEERROR:", e)))
    page.on("console", lambda m: m.type == "error" and print("CONSOLE ERROR:", m.text[:200]))

async def anon(browser):
    ctx = await browser.new_context(viewport={"width": 1280, "height": 1800}, locale="cs-CZ")
    page = await ctx.new_page(); watch(page)
    try:
        await page.goto(BASE + "/", wait_until="domcontentloaded")
        h1 = page.get_by_role("heading", level=1)
        await expect(h1).to_contain_text(LOC["cs"]["landing"]["heroTitle1"])
        print("lang ok: default cs")
        for l in ["en", "sk", "de", "pl", "cs"]:
            await page.evaluate("l => localStorage.setItem('leslieLanguage', l)", l)
            await page.reload(wait_until="domcontentloaded")
            want = LOC[l].get("landing", {}).get("heroTitle1")
            if want:
                await expect(h1).to_contain_text(want)
            else:
                await expect(h1).to_be_visible()
            txt = await page.locator("body").inner_text()
            assert "landing." not in txt and "{{" not in txt, f"raw key or placeholder shown in {l}"
            print("lang ok: stored", l, "| h1:", (await h1.inner_text())[:40].replace("\n", " "))
        await page.get_by_role("button", name="English", exact=True).click()
        await expect(h1).to_contain_text(LOC["en"]["landing"]["heroTitle1"])
        print("lang ok: switcher cs -> en without reload")
        await page.screenshot(path=str(SHOTS / "landing_en.png"))
        await page.evaluate("localStorage.setItem('leslieLanguage','cs')")

        for path in ["/login", "/signup", "/for-employers"]:
            await page.goto(BASE + path, wait_until="domcontentloaded")
            await expect(page.get_by_role("heading").first).to_be_visible()
            assert page.url == BASE + path, page.url
            print("public ok:", path)
        await page.goto(BASE + "/neexistuje/xyz", wait_until="domcontentloaded")
        await expect(page.get_by_text("Oops! Page not found")).to_be_visible()
        print("404 ok")
        for path in ["/dashboard", "/admin", "/admin/stats", "/employer/dashboard", "/insights", "/cv/abc", "/preset/edit/1"]:
            await page.goto(BASE + path, wait_until="domcontentloaded")
            await expect(page).to_have_url(BASE + "/login")
            print("guard ok (visitor -> /login):", path)
        # link navigation inside the app
        await page.goto(BASE + "/", wait_until="domcontentloaded")
        await page.get_by_test_id("employer-entry").first.click()
        await expect(page).to_have_url(BASE + "/for-employers")
        await page.go_back()
        await expect(page).to_have_url(BASE + "/")
        print("link + back ok")
        odd = ["//evil.example/x", "/\\evil.example/x", "/%5Cevil.example", "/%09/evil.example", "/" + "/" * 300 + "evil.example", "//evil.example/%2e%2e/dashboard", "/login//evil.example"]
        for path in odd:
            await page.goto(BASE + path, wait_until="domcontentloaded")
            await page.wait_for_timeout(1500)
            host = await page.evaluate("location.host")
            shown = "404" if await page.get_by_text("Oops! Page not found").count() else ("blank" if not (await page.locator("#root").inner_text()).strip() else "page")
            ok = host == "localhost:8080" and shown != "blank"
            print(("odd ok:" if ok else "ODD PROBLEM:"), repr(path[:40]), "host", host, "->", shown)
            if STRICT:
                assert ok, path
    except Exception:
        print("FAILED at", page.url); print(await page.locator("body").aria_snapshot())
        await page.screenshot(path=str(SHOTS / "failure_anon.png")); raise
    await ctx.close()

async def admin(browser):
    ctx = await signed_in_context(browser, viewport={"width": 1280, "height": 1800}, locale="cs-CZ")
    page = await ctx.new_page(); watch(page)
    sockets = []
    page.on("websocket", lambda ws: sockets.append(ws.url.split("?")[0]))
    try:
        await page.goto(BASE + "/dashboard", wait_until="domcontentloaded")
        await expect(page).to_have_url(BASE + "/dashboard")
        await expect(page.get_by_role("heading").first).to_be_visible()
        print("admin ok: /dashboard")
        await page.get_by_role("button", name=LOC["cs"]["language"]["switchTo"], exact=True).click()
        await page.get_by_role("menuitem", name="Slovenčina").click()
        await expect(page.get_by_role("button", name=LOC["sk"]["language"]["switchTo"], exact=True)).to_be_visible()
        await page.get_by_role("button", name=LOC["sk"]["language"]["switchTo"], exact=True).click()
        await page.get_by_role("menuitem", name="Čeština").click()
        await expect(page.get_by_role("button", name=LOC["cs"]["language"]["switchTo"], exact=True)).to_be_visible()
        print("lang ok: dashboard menu cs -> sk -> cs")
        await page.goto(BASE + "/insights", wait_until="domcontentloaded")
        await expect(page.locator(".recharts-pie-sector").first).to_be_visible()
        n = await page.locator(".recharts-pie-sector").count()
        print("charts ok: /insights pie sectors", n)
        await page.locator(".recharts-wrapper").first.screenshot(path=str(SHOTS / "pie.png"))
        await page.goto(BASE + "/admin", wait_until="domcontentloaded")
        await expect(page.get_by_role("heading", name="Admin · Analytics")).to_be_visible()
        print("admin ok: /admin")
        await page.goto(BASE + "/admin/stats", wait_until="domcontentloaded")
        await expect(page.get_by_role("heading", name="Admin · Leslie Stats")).to_be_visible()
        print("admin ok: /admin/stats")
        for path in ["/premium", "/presets", "/saved", "/applications", "/cv", "/cover-letters", "/admin/archiles", "/admin/employer-jobs", "/admin/sources"]:
            await page.goto(BASE + path, wait_until="domcontentloaded")
            await expect(page.get_by_role("heading").first).to_be_visible()
            assert page.url == BASE + path, page.url
            print("admin ok:", path)
        await page.goto(BASE + "/employer/dashboard", wait_until="domcontentloaded")
        await expect(page).to_have_url(BASE + "/dashboard")
        print("guard ok: non-employer /employer/dashboard -> /dashboard")
        rt = [s for s in sockets if "realtime" in s]
        print("realtime sockets opened:", len(rt))
        assert rt, "no realtime websocket"
    except Exception:
        print("FAILED at", page.url); print(await page.locator("body").aria_snapshot())
        await page.screenshot(path=str(SHOTS / "failure_admin.png")); raise
    await ctx.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True)
        await anon(b); await admin(b)
        await b.close()
    assert not errors, errors
    print("ALL OK", STEP)
asyncio.run(main())
