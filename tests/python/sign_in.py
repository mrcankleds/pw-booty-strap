"""Signs in to the delivery site with its drafted page object, and saves the login."""

import sys

from playwright.sync_api import sync_playwright

from pages.courier_login_page import CourierLoginPage

with sync_playwright() as playwright:
    # The Chrome of the computer, because this Playwright has no browser of its own here.
    browser = playwright.chromium.launch(channel="chrome")
    page = browser.new_page(base_url=sys.argv[1])
    login = CourierLoginPage(page)
    login.goto()
    login.courier_number.fill("C-204")
    login.pin.fill("4821")
    login.start_shift.click()
    page.wait_for_url("**/")
    page.context.storage_state(path="state.json")
    browser.close()
