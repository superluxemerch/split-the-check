#!/usr/bin/env python3
"""Seed a v2-style check on the live Split the Check app and verify totals."""
import json
import sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "https://superluxemerch.github.io/split-the-check/?v=4"

people = [{"id": f"p{i}", "name": f"P{i}"} for i in range(1, 12)]
groups = [
    {"id": "g-pitts", "name": "Pitts", "memberIds": ["p1", "p2", "p3", "p4"]},
    {"id": "g-behrends", "name": "Behrends", "memberIds": ["p5", "p6", "p7"]},
    {"id": "g-richardsons", "name": "Richardsons", "memberIds": ["p8", "p9", "p10", "p11"]},
]
items = [
    {"id": "it1", "name": "Pitts dishes", "price": 145.20, "qty": 1, "assignedTo": ["g-pitts"]},
    {"id": "it2", "name": "Behrends dishes", "price": 95.40, "qty": 1, "assignedTo": ["g-behrends"]},
    {"id": "it3", "name": "Richardsons dishes", "price": 148.80, "qty": 1, "assignedTo": ["g-richardsons"]},
]
V2 = {
    "step": "totals",
    "people": people,
    "groups": groups,
    "items": items,
    "tax": 0,
    "tipPercent": 20,
    "customTipAmount": False,
    "tipAmount": 0,
    "gratuityOnReceipt": False,
    "receiptGrat": 0,
    "venmo": "",
    "ocrText": "",
    "receiptSubtotal": None,
    "selectedItemId": None,
    "totalsView": "group",
    "selectedGroupId": None,
    "selectedPersonId": None,
}

OCR = """House Burger           17.00
Subtotal
389.40
Gratuity 20%
25.96
Total
415.36
"""


def seed(page, state):
    page.add_init_script(
        """([state, raw]) => {
          sessionStorage.setItem('split-sw-reloaded-v4', '1');
          localStorage.setItem('split-check-v1', raw);
        }""",
        [state, json.dumps(state)],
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
    results = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        # --- A: old v2 state, no printed total, no OCR ---
        ctx = browser.new_context()
        page = ctx.new_page()
        seed(page, V2)
        page.goto(URL, wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(800)
        ver = header_version(page)
        results["header"] = ver
        results["refresh_btn"] = page.locator("[data-action='hard-refresh']").count() > 0
        a_totals = card_totals(page)
        results["A_no_printed_total"] = a_totals
        # Set receipt total 415.36 on Review, then back to Totals
        page.locator("[data-action='goto'][data-step='review']").click()
        page.wait_for_selector("[data-field='receipt-total']", timeout=10000)
        page.fill("[data-field='receipt-total']", "415.36")
        page.locator("[data-field='receipt-total']").dispatch_event("change")
        page.wait_for_timeout(400)
        page.locator("[data-action='goto'][data-step='totals']").click()
        page.wait_for_timeout(400)
        results["A_after_setting_415"] = card_totals(page)
        ctx.close()

        # --- B: v2 state with saved OCR text that includes the printed total ---
        ctx = browser.new_context()
        page = ctx.new_page()
        state_b = dict(V2)
        state_b["ocrText"] = OCR
        seed(page, state_b)
        page.goto(URL, wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(800)
        results["B_header"] = header_version(page)
        results["B_migration_from_ocr"] = card_totals(page)
        ctx.close()
        browser.close()
    print(json.dumps(results, indent=2))
    after = results.get("A_after_setting_415", {})
    want = {"Pitts (4)": "$154.88", "Behrends (3)": "$101.76", "Richardsons (4)": "$158.72"}
    missing = [f"{k} got {after.get(k)}" for k, v in want.items() if after.get(k) != v]
    if results.get("header") != "v4":
        missing.append(f"header version {results.get('header')}")
    if missing:
        print("FAIL:", "; ".join(missing), file=sys.stderr)
        sys.exit(1)
    print("PASS: totals match after setting receipt total 415.36")
    b = results.get("B_migration_from_ocr", {})
    if all(b.get(k) == v for k, v in want.items()):
        print("PASS: migration from saved OCR alone produced the correct totals (no user entry)")
    else:
        print("NOTE: migration alone did not fix totals without a printed total/OCR. B got", b)


if __name__ == "__main__":
    main()
