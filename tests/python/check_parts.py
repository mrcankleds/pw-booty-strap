"""Checks that each part of a drafted page object is on its page exactly once."""

import sys
from importlib import import_module

from playwright.sync_api import Locator, expect, sync_playwright

base_url, module, name, *login = sys.argv[1:]

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel="chrome")
    page = browser.new_page(
        base_url=base_url, storage_state=login[0] if login else None
    )
    drafted = getattr(import_module(f"pages.{module}"), name)(page)
    drafted.goto()
    parts = [part for part in vars(drafted).values() if isinstance(part, Locator)]
    assert parts, f"{name} has no parts"
    for part in parts:
        expect(part).to_have_count(1)
    print(f"{name}: {len(parts)} parts found")
    browser.close()
