# Python

Write your first Playwright tests in Python from the pages of your own site.
[Back to the index](README.md).

**On this page:** [Supported Features](#supported-features) · [Start a Project](#start-a-project) ·
[Draft a Page](#draft-a-page) · [Run the Tests](#run-the-tests) · [Make It Yours](#make-it-yours) ·
[Pages Behind a Sign-In](#pages-behind-a-sign-in) · [Browsers](#browsers) ·
[Existing Projects](#existing-projects) · [Next Pages and Changes](#next-pages-and-changes) ·
[On a Build Server](#on-a-build-server)

## Supported Features

One command, `draft`, opens a page of your site and writes two files for it: a page object, and tests for
`pytest`. They are plain Playwright code and yours to keep. Your tests need nothing from this package to
run.

| What this package does                                           | In Python             |
| ---------------------------------------------------------------- | --------------------- |
| Page objects from your pages                                     | Yes, as plain classes |
| Tests that a page opens, shows its parts and fits a small screen | Yes, as plain tests   |
| Accessibility and keyboard tests                                 | No                    |
| API clients and API tests                                        | No                    |
| Components, fixtures, sign-in and clean-up                       | No                    |

The rest is a library for TypeScript and JavaScript.

You need:
- Python 3.9 or newer
- [Node.js](https://nodejs.org) 22.18 or newer, only to run `draft`. You need no `package.json`, and
  `npx` comes with Node.js
- Google Chrome, or [another browser](#browsers)

## Start a Project

Make a folder with its own Python environment, and install Playwright's plugin for `pytest`:

```sh
mkdir my-tests
cd my-tests
python3 -m venv .venv
source .venv/bin/activate
pip install pytest-playwright
pip freeze > requirements.txt
```

On Windows, use `py -m venv .venv` and `.venv\Scripts\activate` for the third and fourth lines.

Say where your site is, and which browser to use:

```ini
# pytest.ini
[pytest]
testpaths = tests
base_url = http://localhost:3000
addopts = --browser-channel chrome
```

If you use Git, leave these out of it:

```text
# .gitignore
.venv/
__pycache__/
.pytest_cache/
test-results/
state.json
```

## Draft a Page

Start your site, then name one of its pages:

```sh
npx pw-booty-strap draft /login --language python --tests --browser chrome --base-url http://localhost:3000
```

The command only looks at the page. It never clicks or types. It writes `tests/pages/login_page.py`:

```python
from playwright.sync_api import Page


class LoginPage:
    def __init__(self, page: Page) -> None:
        self.page = page

        # form
        self.email = page.get_by_role("textbox", name="Email", exact=True)
        self.password = page.get_by_role("textbox", name="Password", exact=True)
        self.sign_in = page.get_by_role("button", name="Sign in", exact=True)

    def goto(self) -> None:
        self.page.goto("/login")
```

It also writes `tests/test_login_page.py`, with two tests:
- The page opens and shows each part of the page object
- The page does not scroll sideways on a small screen, 320 pixels wide

**Read the names before you commit the files.** They come from the page, so check that none is private.
What a draft names and what it leaves out is in
[Draft a Page](page-objects.md#draft-a-page-from-your-site), and is the same in each language.

## Run the Tests

```sh
pytest
```

To see the browser, add `--headed`. To keep a [trace](https://playwright.dev/python/docs/trace-viewer) of
each test that fails, add `--tracing retain-on-failure`.

## Make It Yours

The files are written once and never changed again, so edit them as you like. Give the parts the names that
your team uses, and delete those that no test needs. If you rename or delete a part, do the same in its
test.

A draft cannot see what appears later, such as a message, so add that yourself. This is a page object with
a message and a method of its own:

```python
# tests/pages/login_page.py
from playwright.sync_api import Page


class LoginPage:
    def __init__(self, page: Page) -> None:
        self.page = page

        # form
        self.email = page.get_by_role("textbox", name="Email", exact=True)
        self.password = page.get_by_role("textbox", name="Password", exact=True)
        self.sign_in = page.get_by_role("button", name="Sign in", exact=True)
        self.error = page.get_by_role("alert")

    def goto(self) -> None:
        self.page.goto("/login")

    def log_in(self, email: str, password: str) -> None:
        self.email.fill(email)
        self.password.fill(password)
        self.sign_in.click()
```

Then use them in a test:

```python
# tests/test_sign_in.py
from playwright.sync_api import Page, expect

from pages.login_page import LoginPage


def test_a_wrong_password_is_refused(page: Page) -> None:
    login_page = LoginPage(page)
    login_page.goto()

    login_page.log_in("ada@example.com", "wrong")

    expect(login_page.error).to_be_visible()
```

## Pages Behind a Sign-In

Sign in once for each run, and save the login in a file. This uses `log_in` from
[Make It Yours](#make-it-yours):

```python
# tests/conftest.py
import os

import pytest
from playwright.sync_api import Browser

from pages.login_page import LoginPage


@pytest.fixture(scope="session", autouse=True)
def saved_login(browser: Browser, base_url: str) -> None:
    page = browser.new_page(base_url=base_url)
    login_page = LoginPage(page)
    login_page.goto()
    login_page.log_in(os.environ["TEST_EMAIL"], os.environ["TEST_PASSWORD"])

    # The page that people see after they sign in.
    page.wait_for_url("**/account")

    page.context.storage_state(path="state.json")
    page.context.close()
```

Set `TEST_EMAIL` and `TEST_PASSWORD` to an account that is only for tests, and run `pytest` once. It
writes `state.json`. Then draft a page that needs the login:

```sh
npx pw-booty-strap draft /account --language python --tests --browser chrome --base-url http://localhost:3000 --storage-state state.json
```

The tests of that page open it with the same file. The others stay signed out. Run `pytest` in the folder
that has `state.json`.

**Keep `state.json` out of Git.** It lets anybody sign in as that account.

If your site keeps its login in session storage, Playwright does not save it, and this does not work.

## Browsers

`--browser chrome` for `draft` and `--browser-channel chrome` for `pytest` use the Chrome of your computer,
so there is nothing to download. For Edge, write `msedge` in both.

To test in the browsers that come with Playwright, install them for Python, and take `addopts` out of
`pytest.ini`:

```sh
playwright install
pytest --browser chromium --browser firefox --browser webkit
```

Keep `--browser chrome` for `draft`. It has a Playwright of its own, which may need other versions of those
browsers.

## Existing Projects

Run `draft` in the folder that you run `pytest` in. It never replaces a file: if one with the same name is
there, it stops and says so.
- **Another folder.** `--folder e2e/pages` puts the page objects there, and their tests in `e2e`
- **Page objects only.** Leave out `--tests`
- **Type checks.** The files pass `mypy --strict`. Run it in the folder of your tests, as
  `mypy --strict --explicit-package-bases .`
- **Async tests.** The files use Playwright's sync API, as `pytest-playwright` does

## Next Pages and Changes

Draft several pages at once by naming them all. To see which pages you have no page object for yet, use
`--links`, which lists those that a page links to:

```sh
npx pw-booty-strap draft --links / --language python --tests --browser chrome --base-url http://localhost:3000
```

When a page changes, its tests fail until you change its page object. To start again from a new draft, move
the two old files away first.

Every option is in the [command reference](getting-started.md#options).

## On a Build Server

Your tests need no Node.js there. Install what is in `requirements.txt`, and give `pytest` the address of
the site to test, which wins over the one in `pytest.ini`:

```sh
pip install -r requirements.txt
pytest --base-url https://staging.example.com
```

The server needs Chrome too. If it has none, run `playwright install chrome`.

Do you write your tests in Java or C#? Say so on
[the ticket for other languages](https://github.com/mrcankleds/pw-booty-strap/issues/2).
