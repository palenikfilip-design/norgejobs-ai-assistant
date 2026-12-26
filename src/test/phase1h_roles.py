import asyncio, os, re
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
ROLE = os.environ["ROLE"]
SHOTS = Path(__file__).parent / "screenshots" / "roles"; SHOTS.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=20_000)
BASE = "http://localhost:8080"
errors = []
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True)
        ctx = await signed_in_context(b, viewport={"width": 1280, "height": 1800}, locale="cs-CZ")
        page = await ctx.new_page()
        page.on("pageerror", lambda e: (errors.append(str(e)), print("PAGEERROR:", e)))
        try:
            if ROLE == "free":
                home = re.compile(r"/(dashboard|onboarding)$")
                for path in ["/dashboard", "/admin", "/admin/stats", "/admin/archiles/chat", "/employer/dashboard", "/employer/jobs/new", "/auth/callback"]:
                    await page.goto(BASE + path, wait_until="domcontentloaded")
                    await expect(page).to_have_url(home)
                    await expect(page.get_by_role("main")).to_be_visible()
                    print("free ok:", path, "->", page.url.replace(BASE, ""))
                for path in ["/premium", "/presets", "/cv", "/for-employers", "/company/neexistujici-firma?job=123"]:
                    await page.goto(BASE + path, wait_until="domcontentloaded")
                    await expect(page).to_have_url(BASE + path)
                    await expect(page.locator("#root")).not_to_be_empty()
                    print("free ok: stays on", path)
            else:
                for path in ["/", "/login", "/signup", "/dashboard", "/insights", "/cv", "/admin", "/admin/stats", "/for-employers", "/employer/dashboard"]:
                    await page.goto(BASE + path, wait_until="domcontentloaded")
                    await expect(page).to_have_url(re.compile(r"/employer/(dashboard|company)$"))
                    print("employer ok:", path, "->", page.url.replace(BASE, ""))
                await expect(page.get_by_role("heading").first).to_be_visible()
                await page.screenshot(path=str(SHOTS / "employer.png"))
        except Exception:
            print("FAILED at", page.url); print((await page.locator("body").aria_snapshot())[:3000])
            await page.screenshot(path=str(SHOTS / f"failure_{ROLE}.png")); raise
        await b.close()
    assert not errors, errors
    print("ALL OK", ROLE)
asyncio.run(main())
