"""Offline UI checks: uv run --with playwright python tests/owner-review-browser.py.

Build with bunx vite build --config tests/fixtures/vite.owner-review.config.ts,
serve /workspace/owner-form-preview/tests/fixtures/owner-review-ui.html,
and set OWNER_REVIEW_UI_URL if not http://127.0.0.1:4179. No live Convex calls.
"""
import asyncio
import json
import os
from pathlib import Path
from playwright.async_api import async_playwright


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=["--no-sandbox"])
        page = await browser.new_page(viewport={"width": 1440, "height": 1000})
        # Refuse all external traffic. Only the local synthetic fixture is allowed.
        await page.route("**/*", lambda route: route.continue_()
                         if route.request.url.startswith("http://127.0.0.1:4179/")
                         else route.abort())
        await page.goto(os.environ.get("OWNER_REVIEW_UI_URL", "http://127.0.0.1:4179/tests/fixtures/owner-review-ui.html"))
        await page.evaluate("window.__submitMode = 'pending'")
        form = page.get_by_role("form", name="Request a rental review")
        button = form.get_by_role("button", name="Request a rental review")
        await button.click()
        assert await page.evaluate("window.__submitted.length") == 0, "Required fields must block save"
        values = {
            "firstName": "Sample", "lastName": "Owner", "email": "owner@example.com",
            "phone": "555.123.4567", "propertyAddress": "123 Synthetic Lane",
            "bedrooms": "3", "bathrooms": "2.5", "referralSource": "A friend",
            "notes": "Keep summer for family",
        }
        for key, value in values.items():
            await form.locator(f'[name="{key}"]').fill(value)
        await button.click()
        assert await page.evaluate("window.__submitted.length") == 1
        assert await form.get_by_role("button").is_disabled()
        assert await form.locator('[name="firstName"]').is_disabled()
        assert await form.is_visible(), "Do not confirm before save resolves"
        await form.evaluate("(form) => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))")
        assert await page.evaluate("window.__submitted.length") == 1, "Block pending duplicates"
        await page.evaluate("window.finishReview()")
        await page.get_by_role("heading", name="Request received").wait_for()
        assert await page.locator(".owner-result").evaluate("(el) => el === document.activeElement")
        await page.get_by_role("button", name="Send another request").click()
        assert await form.locator('[name="firstName"]').input_value() == ""
        await page.wait_for_function("document.activeElement?.name === 'firstName'")
        await page.evaluate("window.__submitMode = 'error'")
        for key, value in values.items():
            await form.locator(f'[name="{key}"]').fill(value)
        await form.get_by_role("button").click()
        await page.get_by_role("alert").wait_for()
        assert await form.is_visible()
        assert not await form.get_by_role("button").is_disabled()
        for key, value in values.items():
            assert await form.locator(f'[name="{key}"]').input_value() == value, key
        payload = await page.evaluate("window.__submitted[0]")
        assert payload == {**values, "bedrooms": 3, "bathrooms": 2.5}, payload
        Path("/tmp/heritage-inquiry-evidence/ui-payload.json").write_text(json.dumps(payload, indent=2))
        await page.screenshot(path="/tmp/heritage-inquiry-evidence/owner-form-failure.png", full_page=True)
        await page.set_viewport_size({"width": 390, "height": 844})
        assert await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        first = await form.locator('[name="firstName"]').bounding_box()
        last = await form.locator('[name="lastName"]').bounding_box()
        email = await form.locator('[name="email"]').bounding_box()
        assert first and last and email
        assert abs(first["width"] - last["width"]) < 1, "Preserve paired name fields"
        assert email["width"] > first["width"] * 1.8, "Email remains full-width on mobile"
        await page.screenshot(path="/tmp/heritage-inquiry-evidence/owner-form-mobile.png", full_page=True)
        print("PASS: required validation, all fields, pending, duplicate blocking, awaited save, success focus/reset, failure retention, and mobile overflow")
        await browser.close()


asyncio.run(main())
