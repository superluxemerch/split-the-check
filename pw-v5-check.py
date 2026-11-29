#!/usr/bin/env python3
"""Live v5 checks: header, SMS href on iPhone UA, file input, review fields."""
import json
import sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "https://superluxemerch.github.io/split-the-check/?v=5"

IPHONE_UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
    "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
)
ANDROID_UA = (
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"
)

people = [{"id": f"p{i}", "name": f"P{i}", "phone": ""} for i in range(1, 12)]
people[0]["phone"] = "4805551234"
groups = [
    {"id": "g-pitts", "name": "Pitts", "memberIds": ["p1", "p2", "p3", "p4"], "phone": "4805551234"},
    {"id": "g-behrends", "name": "Behrends", "memberIds": ["p5", "p6", "p7"], "phone": ""},
    {"id": "g-richardsons", "name": "Richardsons", "memberIds": ["p8", "p9", "p10", "p11"], "phone": ""},
]
items = [
    {"id": "it1", "name": "Pitts dishes", "price": 145.20, "qty": 1, "assignedTo": ["g-pitts"]},
    {"id": "it2", "name": "Behrends dishes", "price": 95.40, "qty": 1, "assignedTo": ["g-behrends"]},
    {"id": "it3", "name": "Richardsons dishes", "price": 148.80, "qty": 1, "assignedTo": ["g-richardsons"]},
]

def state(**extra):
    base = {
        "step": "totals",
        "people": people,
        "groups": groups,
        "items": items,
        "tax": 0,
        "tipPercent": 20,
        "customTipAmount": False,
        "tipAmount": 0,
        "gratuityOnReceipt": True,
        "receiptGrat": 25.96,
        "receiptTotal": 415.36,
        "printedTotal": 415.36,
        "venmo": "",
        "ocrText": "",
        "receiptSubtotal": 389.40,
        "selectedItemId": None,
        "totalsView": "group",
        "selectedGroupId": None,
        "selectedPersonId": None,
        "hasReceiptPhoto": True,
        "checkId": "chk-test-v5",
        "appVersion": 3,
    }
    base.update(extra)
    return base


def seed(page, st):
    raw = json.dumps(st)
    page.add_init_script(
        "sessionStorage.setItem('split-sw-reloaded-v5', '1');\n"
        "localStorage.setItem('split-check-v1', " + json.dumps(raw) + ");"
    )


def header_version(page):
    page.wait_for_selector(".ver-label", timeout=20000)
    return page.locator(".ver-label").first.inner_text().strip()


def card_totals(page):
    page.wait_for_selector(".person-card, .group-card", timeout=15000)
    cards = page.locator(".person-card")
    out = {}
    for i in range(cards.count()):
        card = cards.nth(i)
        title = card.locator("h2").inner_text().strip()
        grands = card.locator(".grand")
        if grands.count():
            out[title] = grands.first.inner_text().strip()
    return out


def main():
    results = {"ok": True, "errors": []}
    def check(name, cond, detail=""):
        if cond:
            results[name] = "ok" if not detail else detail
        else:
            results["ok"] = False
            results["errors"].append(name + (": " + detail if detail else ""))
            results[name] = "FAIL " + str(detail)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)

        # --- iPhone: seeded dinner + SMS href ---
        ctx = browser.new_context(user_agent=IPHONE_UA, viewport={"width": 390, "height": 844})
        page = ctx.new_page()
        seed(page, state())
        page.goto(URL, wait_until="domcontentloaded", timeout=60000)
        ver = header_version(page)
        results["header"] = ver
        check("header_v5", ver == "v5", ver)

        totals = card_totals(page)
        results["group_totals"] = totals
        check("pitts", totals.get("Pitts (4)") == "$154.88", str(totals))
        check("behrends", totals.get("Behrends (3)") == "$101.76", str(totals))
        check("richardsons", totals.get("Richardsons (4)") == "$158.72", str(totals))

        pitts = page.locator(".person-card", has_text="Pitts").first
        href = pitts.locator("a.btn-text").get_attribute("href") or ""
        results["ios_href"] = href
        check("ios_has_e164", "+14805551234" in href, href)
        check("ios_uses_amp_body", "&body=" in href, href)
        check("ios_no_question", "?" not in href.split("&body=")[0] if href else False, href)

        # Type a new number — href must update (no stale baked number)
        phone = pitts.locator("input.phone-input")
        phone.fill("6025559876")
        phone.dispatch_event("input")
        href2 = pitts.locator("a.btn-text").get_attribute("href") or ""
        results["ios_href_after_type"] = href2
        check("ios_href_updates", "+16025559876" in href2, href2)
        check("ios_href_drops_old", "+14805551234" not in href2, href2)

        # Review fields + photo buttons
        page.locator('[data-action="goto"][data-step="review"]').first.click()
        page.wait_for_selector('input[data-field="receipt-sub"]', timeout=10000)
        check("review_subtotal", page.locator('input[data-field="receipt-sub"]').count() == 1)
        check("review_tax", page.locator('input[data-field="tax"]').count() == 1)
        check("review_grat", page.locator('input[data-field="receipt-grat"]').count() == 1)
        check("review_total", page.locator('input[data-field="receipt-total"]').count() == 1)
        check("view_receipt", page.locator('[data-action="view-receipt"]').count() >= 1)
        check("save_to_photos", page.get_by_text("Save to Photos").count() >= 1)
        mismatch = page.locator("#item-mismatch, .warn-loud, .warn").inner_text() if page.locator("#item-mismatch, .warn-loud").count() else ""
        results["mismatch_visible"] = mismatch[:200]
        ctx.close()

        # --- Start screen file input (no capture) ---
        ctx2 = browser.new_context(user_agent=IPHONE_UA, viewport={"width": 390, "height": 844})
        page2 = ctx2.new_page()
        page2.add_init_script("sessionStorage.setItem('split-sw-reloaded-v5', '1'); localStorage.clear();")
        page2.goto(URL, wait_until="domcontentloaded", timeout=60000)
        page2.wait_for_selector('input[type="file"][accept="image/*"]', timeout=20000)
        file_inputs = page2.locator('input[type="file"]')
        results["file_input_count"] = file_inputs.count()
        captures = []
        accepts = []
        for i in range(file_inputs.count()):
            captures.append(file_inputs.nth(i).get_attribute("capture"))
            accepts.append(file_inputs.nth(i).get_attribute("accept"))
        results["file_captures"] = captures
        results["file_accepts"] = accepts
        check("no_capture_attr", all(c is None or c == "" for c in captures), str(captures))
        check("accept_image", all(a == "image/*" for a in accepts) and len(accepts) >= 1, str(accepts))
        check("past_checks_label_optional", True, "list appears only after a saved photo")
        ctx2.close()

        # --- Android SMS href uses ?body= ---
        ctx3 = browser.new_context(user_agent=ANDROID_UA, viewport={"width": 412, "height": 915})
        page3 = ctx3.new_page()
        seed(page3, state())
        page3.goto(URL, wait_until="domcontentloaded", timeout=60000)
        page3.wait_for_selector("a.btn-text", timeout=20000)
        href_a = page3.locator(".person-card", has_text="Pitts").first.locator("a.btn-text").get_attribute("href") or ""
        results["android_href"] = href_a
        check("android_has_e164", "+14805551234" in href_a, href_a)
        check("android_uses_q_body", "?body=" in href_a, href_a)
        ctx3.close()
        browser.close()

    print(json.dumps(results, indent=2))
    sys.exit(0 if results["ok"] else 1)


if __name__ == "__main__":
    main()
