# Page Objects

Describe each page once, and use what is on it by name in your tests.
[Back to the index](README.md).

The `pw-booty-strap/pom` entry point has `@playwright/test` as a peer dependency
(`^1.57.0`). `--pom` adds a starter and the dependency for you:

```sh
npx pw-booty-strap my-tests --pom --install
```

In an existing project, run `npx pw-booty-strap add pom`: see [Existing Projects](existing-projects.md).

**On this page:** [Your First Page](#your-first-page) · [definePage](#pages-with-definepage) ·
[Several Sites](#several-sites) · [Look Only Inside a Container](#look-only-inside-a-container) ·
[Draft a Page](#draft-a-page-from-your-site) · [Parts of a Page](#parts-of-a-page) ·
[defineComponent](#components-with-definecomponent) · [By Hand](#pages-and-components-by-hand) ·
[Page Object Levels](#page-object-levels) · [`util` Toolkit](#the-util-toolkit) ·
[BaseLocator](#baselocator) · [Fixtures](#fixtures) · [Starter](#starter-with---pom) · [Next](#next)

Ready-made components (dialog, tabs, table and more) are in the [component library](components.md),
which also lists the [method names](components.md#vocabulary) they share and their
[strictness rules](components.md#strictness-rules).

## Your First Page

Say where the page is and what is on it. This is a whole page object:

```ts
// tests/pages/login.page.ts
import { button, definePage, textInput } from 'pw-booty-strap/pom';

export const LoginPage = definePage({
    path: '/login',
    sections: {
        form: {
            email: textInput('Email'),
            submit: button('Sign in'),
        },
    },
});
```

A test opens it, and uses what is on it by name:

```ts
// tests/login.spec.ts
import { test } from 'pw-booty-strap/pom';
import { LoginPage } from './pages/login.page.js';

test('the sign-in form is ready', async ({ web }) => {
    const login = await web.open(LoginPage);
    await login.form.email.fill('ada@example.com');
    await login.form.submit.expectVisible();
});
```

- `path` is a page of the site in your config's `baseURL`: see
  [The Address of Your Site](getting-started.md#the-address-of-your-site)
- `form` is a name that you choose, to group things that belong together. It does not limit where they are
  looked for: that takes [`within`](#look-only-inside-a-container)
- `'Email'` and `'Sign in'` are the names that people see. There is a function for
  [each kind of control](#parts-of-a-page)

There are three ways to get the page object in a test:

| Write                       | When                                                             |
| --------------------------- | ---------------------------------------------------------------- |
| `await web.open(LoginPage)` | Most tests: it also goes to the page                             |
| `web.create(LoginPage)`     | Something comes first, such as a mock. Then `await login.goto()` |
| `new LoginPage(page)`       | Your tests use Playwright's own `test`, which has no `web`       |

To have the page object written for you, [draft it](#draft-a-page-from-your-site) from your running site.

## Pages with `definePage`

When a page has actions of its own, make it a class and write them as methods. `draft` writes a class too,
so that there is a place for them. Group things by **area**, using the names your team already uses:

```ts
// tests/pages/login.page.ts
import { Dialog, button, checkbox, definePage, textInput } from 'pw-booty-strap/pom';

export class LoginPage extends definePage({
    path: '/login',
    sections: {
        form: {
            email: textInput('Email'),
            password: textInput('Password'),
            remember: checkbox('Remember me'),
            submit: button('Sign in'),
            error: (root) => root.getByRole('alert'),
        },
        // A section can also be one whole component.
        cookies: (root) =>
            new Dialog(root.getByRole('dialog', { name: 'Cookies' }), { closeButton: 'Close' }),
    },
}) {
    public async signIn(email: string, password: string): Promise<void> {
        await this.form.email.fill(email);
        await this.form.password.fill(password);
        await this.form.submit.click();
    }
}
```

Each section becomes a property of the page, so a test reads the way you would say it:

```ts
const login = await web.open(LoginPage);
await login.cookies.close();
await login.signIn('ada@example.com', 'wrong-password');
await login.form.error.expectText('Check your password');
```

Your editor completes every name, and a name that does not exist is a compile error. When a page
does not fit this shape, [write it by hand](#pages-and-components-by-hand) instead.

A constant and a class work the same in your tests and in [generated tests](generated-ui-tests.md). They
differ when you need the page object as a type, such as for a parameter: a class is one already, and for a
constant you write `InstanceType<typeof LoginPage>`.

### Choosing Areas

- **Name what a person would point at**: `header`, `form`, `results`, `basket`. Avoid names for
  kinds of control, such as `buttons`
- **One area is fine.** A small page may need only `form`
- **Plain sections look in the whole page.** Use [`within`](#look-only-inside-a-container) when the
  same name appears in different containers
- **Some names are taken.** A section cannot be called `path`, `api`, `page`, `root`, `util`, `goto`
  or `waitUntilReady`, because every page already has those. In a `within` section, the parts also
  need names distinct from the container's properties and methods, such as `root` and `expectVisible`

### Your Own Locators and Methods

The class body is yours. Add a locator there when it is built from another part, or depends on the
test's data:

```ts
// tests/pages/OrdersPage.ts
import type { Locator } from '@playwright/test';
import { Alert, definePage } from 'pw-booty-strap/pom';

export class OrdersPage extends definePage({
    path: '/orders',
    sections: { notice: (root) => new Alert(root.getByRole('status')) },
}) {
    // A part of a ready-made component.
    public readonly orderNumber: Locator = this.notice.root.getByTestId('order-number');

    // Depends on the test's data, so it is a method.
    public order(id: number): Locator {
        return this.page.getByRole('row').filter({ hasText: `#${id}` });
    }
}
```

These are ordinary Playwright locators, so use them with `expect`:
`await expect(orders.orderNumber).toHaveText('1001')`. To get this package's methods, such as
`expectText`, put the part in a section instead.

### Several Sites

A page's `path` is relative to `use.baseURL` in your config. If that address has a path of its own, such
as `https://example.com/shop/`, start yours with a dot: `./login`. For a page of another site, give its
full address:

```ts
// tests/pages/ParcelsPage.ts
import { definePage } from 'pw-booty-strap/pom';

const DELIVERY_URL = process.env['DELIVERY_URL'] ?? 'http://localhost:4000';

export class ParcelsPage extends definePage({ path: `${DELIVERY_URL}/parcels` }) {}
```

`web.open(ParcelsPage)` then works beside the pages of your main site, in the same test if you like.
A saved browser login can cover one site or both: see
[Several APIs or Sites](authentication.md#several-apis-or-sites).

## Look Only Inside a Container

If several places on a page have a **Remove** button, a page-wide locator can fail with a strict
mode error. Use `within` to give all the parts of a section one container. For repeating containers
such as rows or cards, use Playwright's `filter()` to identify the one you want.

```ts
import { button, definePage, within } from 'pw-booty-strap/pom';

export class ShopPage extends definePage({
    path: '/shop',
    sections: {
        basket: within((page) => page.getByRole('region', { name: 'Basket' }), {
            title: (root) => root.getByRole('heading'),
            remove: button('Remove'),
        }),
        apples: within((page) => page.getByRole('listitem').filter({ hasText: 'Apples' }), {
            remove: button('Remove'),
        }),
    },
}) {}

const shop = await web.open(ShopPage);
await shop.basket.expectVisible();
await shop.apples.remove.click();
```

Use any Playwright locator for the container. Generated UI tests can check the container and its
parts, such as `basket.title`. Use [defineComponent](#components-with-definecomponent) when you
reuse the same set of parts or want to give the container its own methods.

## Draft a Page from Your Site

`draft` opens a page of your running site and writes a first page object for it, for you to edit:

```sh
npx pw-booty-strap draft /login
```

In a project made with `--pom`, it writes `tests/pages/login.page.ts`:

```ts
import { button, definePage, textInput } from 'pw-booty-strap/pom';

export class LoginPage extends definePage({
    path: '/login',
    sections: {
        main: {
            title: (root) => root.getByRole('heading', { level: 1 }),
        },
        form: {
            email: textInput('Email'),
            password: textInput('Password'),
            signIn: button('Sign in'),
        },
    },
}) {}
```

Then finish it by hand:
1. Rename the parts to what your team calls them, and delete those that no test needs.
2. **Read the names before you commit the file.** They come from the page, so check that none is private.
3. Add what appears later, such as dialogs and messages. A draft cannot see them.

If you write `tests/pages/index.ts` yourself, also add the `export` line that the command prints. With a
[pattern](generated-ui-tests.md#page-object-files) in your config, as in new projects, there is
no such step.

Last, run the command that `draft` prints to have [its tests written](generated-ui-tests.md). In a project made
with `--pom`, that is `npm run ui:generate`. It repeats your `--config` and `--project`. An `--identity` counts
only for the draft, so if you gave one, first say in `page-data.ts`
[who opens the page](generated-ui-tests.md#pages-behind-a-sign-in).

**Several pages at once.** Give more than one address. If one of the pages cannot be opened, the others
are still written:

```sh
npx pw-booty-strap draft /login /basket /account
```

**Pages you may have forgotten.** `--links` lists the pages of your site that one page links to and that
have no page object yet. Pick the ones you want. It leaves out files, links that sign out, and all but
the first of similar pages, such as `/item/1` and `/item/2`. In CI, it prints the command to run instead:

```sh
npx pw-booty-strap draft --links /
```

**In Python.** `--language python` writes a plain Playwright class, such as `tests/pages/login_page.py`, and
`--tests` adds first tests for `pytest`. They need nothing from this package to run, and no Playwright
config. [Python](python.md) goes from an empty folder to tests behind a sign-in:

```sh
npx pw-booty-strap draft /login --language python --tests --base-url http://localhost:3000
```

**What it does.** It opens the page with your Playwright config, so your `baseURL`, `webServer` and saved
login apply. If you have no `webServer`, start your site first. It only looks: it never clicks or types.
The address goes in the file as you typed it, so leave out anything secret, such as a token after a `?`.
It writes one new file for each page, and stops before opening any if a file or a name is there already. The file is named like your
others: `login.page.ts` beside an `example.page.ts`, and otherwise `LoginPage.ts`.

**What it names.** Buttons, links, fields, headings, dropdowns, and tables with column headers. They are
grouped by the area of the page that they are in. It can write `within` when a single landmark
distinguishes duplicates and contains all the parts of that section.

**What it leaves out,** and counts for you:
- What is inside lists and table rows, because that is data. Links in the header, footer and navigation
  are kept
- Names that look personal or may change, such as emails, prices, dates and "Hello, Sam". For a button
  such as "Basket (2)" it keeps the start: `button(/^Basket/)`. It cannot recognise every private name
- Controls without an accessible name. People who use a screen reader miss that name too
- Names that several things share, and anything after the first 20 in one area

What is typed in a field is never written down. Content in an `<iframe>` is not seen.

| Option                   | Meaning                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| `--name <name>`          | The name of the page object. Default: from the address, so `/login` is `LoginPage`          |
| `--links`                | List the pages that the address links to, and draft those that you pick                     |
| `--language <name>`      | `typescript` or `python`. Default: `typescript`                                             |
| `--folder <path>`        | Python only: the folder for the page objects. Default: beside yours, or `tests/pages`       |
| `--tests`                | Python only: write first tests for `pytest` too                                             |
| `--base-url <url>`       | Python only: where your site is, to open it without a Playwright config                     |
| `--browser <name>`       | With no config: `chromium`, `firefox`, `webkit`, `chrome` or `msedge`. Default: `chromium`  |
| `--storage-state <path>` | With no config: a login that Playwright saved                                               |
| `--identity <name>`      | Who opens the pages: one of your [identities](authentication.md). Default: as in your tests |
| `--project <name>`       | The Playwright project to open the pages in. Default: the first that runs `@ui` tests       |
| `--config <path>`        | The Playwright config. Default: `playwright.config.ts`, or `.js`, `.mts` and so on          |

If the page needs a sign-in and sends the visitor elsewhere, the command says where to and writes
nothing. In Git Bash on Windows, leave out the first slash: `draft login`.

Your config, if you use one, must have `defineConfig` from `pw-booty-strap`, as it does after `--pom` or `add pom`.

## Parts of a Page

Sections, your own components and the `elements` of ready-made components are made of the same parts
(only `elements` cannot hold a whole component):

| Write                                     | For                                                             | You get        |
| ----------------------------------------- | --------------------------------------------------------------- | -------------- |
| `button('Save')`, `textInput('Email')`, … | A control, by its accessible name                               | `Button`, …    |
| `(root) => root.getByTestId('total')`     | Anything else that Playwright can find                          | `Element`      |
| `(root) => new Dialog(…)`                 | A [ready-made component](components.md), or your own            | That component |
| `defineElement(HoldButton, 'Delete')`     | A control with [a class of your own](#your-own-element-classes) | That class     |

There is a short function for each kind of control: `button`, `link`, `textInput`, `checkbox`,
`radio`, `toggleSwitch`, `slider`, `progressBar`, `tab`, `menuItem`, `option`, `treeItem`, `row`,
`cell` and `columnHeader`. Each takes one of these:
- a string, which is the exact accessible name: `button('Save')`;
- a regular expression, for a name that changes: `button(/^Basket/)`;
- a function, when there is no useful name: `button((root) => root.getByTestId('save'))`

`textInput` finds text, password, search and number inputs by name. `slider` also finds a native
`<input type="range">`, and `progressBar` a native `<progress>`.

Every control and `Element` has a `locator` property with the raw Playwright locator, for anything
not covered here: `login.form.email.locator`.

### Your Own Element Classes

Extend an element class to add behaviour, then name it with `defineElement`:

```ts
import { Button, defineElement, definePage } from 'pw-booty-strap/pom';

class HoldButton extends Button {
    public async hold(): Promise<void> {
        await this.locator.click({ delay: 1000 });
    }
}

export class AccountPage extends definePage({
    path: '/account',
    sections: { settings: { deleteAccount: defineElement(HoldButton, 'Hold to delete') } },
}) {}
```

A class finds its name with its static `ROLE`, which `HoldButton` inherits from `Button`. For a
class that extends `Element`, add `public static readonly ROLE: TAriaRole = '...'`, or pass a
function: `defineElement(PriceTag, (root) => root.locator('.price'))`.

## Components with `defineComponent`

Use a component for something that appears more than once, or that has its own behaviour. Name its
parts directly; a component needs no sections:

```ts
import { button, defineComponent, definePage } from 'pw-booty-strap/pom';

class Rating extends defineComponent({
    stars: (root) => root.locator('.stars'),
    rate: button('Rate'),
}) {}

export class ProductCard extends defineComponent({
    price: (root) => root.locator('.price'),
    addToCart: button('Add to cart'),
    rating: (root) => new Rating(root.locator('.rating')),
}) {}

export class ShopPage extends definePage({
    path: '/shop',
    sections: {
        offers: {
            kettle: (root) => new ProductCard(root.locator('[data-sku="kettle"]')),
            toaster: (root) => new ProductCard(root.locator('[data-sku="toaster"]')),
        },
    },
}) {}

const shop = await web.open(ShopPage);
await shop.offers.kettle.addToCart.click();
await shop.offers.kettle.rating.stars.expectText('4');
```

- The constructor takes the component's root, and every part is looked up inside it. That is why the
  two cards above do not get mixed up
- A part cannot be called `root`, `api`, `locators`, `isVisible`, `expectVisible`,
  `expectHidden` or `requireLocator`, because every component already uses those names
- When a component does not fit this shape, [write it by hand](#pages-and-components-by-hand) instead
- To share components between projects as a package, list `pw-booty-strap` in its
  `peerDependencies`, so that each project has one copy of it

## Pages and Components by Hand

For full control, write the classes yourself. A page object extends `BasePage` and declares its `path`. A component extends `BaseComponent` and
searches only inside its own `root` element:

```ts
// tests/pages/home.page.ts
import { BaseComponent, BasePage, TextInput } from 'pw-booty-strap/pom';

class SearchBox extends BaseComponent {
    private readonly input: TextInput = new TextInput(this.root.getByLabel('Search'));

    public async search(term: string): Promise<void> {
        await this.input.fill(term);
        await this.input.press('Enter');
    }
}

export class HomePage extends BasePage {
    public readonly path = '/';
    public readonly searchBox = new SearchBox(this.page.getByRole('search'));
}
```

```ts
// tests/home.spec.ts
import { test } from '@playwright/test';
import { HomePage } from './pages/home.page.js';

test('searches from the home page', async ({ page }) => {
    const home = await new HomePage(page).goto();
    await home.searchBox.search('playwright');
});
```

Use Playwright's `getByRole`, `getByLabel`, `getByText` and `getByTestId` directly on `page` or a
component's `root`. `BasePage` also provides `goto()` and an overridable `waitUntilReady()`.

## Page Object Levels

Page objects come in five levels, from the smallest part of a control up to the pages your tests use.
Everything is imported from `pw-booty-strap/pom`, whichever level it is.

| Level     | What it is                                     | Examples                      |
| --------- | ---------------------------------------------- | ----------------------------- |
| Atoms     | Wraps one control.                             | `Button`, `TextInput`         |
| Molecules | Does one small job.                            | `TextField`, `Select`         |
| Organisms | A region that holds or controls other content. | `Dialog`, `Table`             |
| Templates | What you build pages from.                     | `BasePage`, `definePage`      |
| Pages     | The classes you write.                         | Your own, such as `LoginPage` |

## The `util` Toolkit

Every page has `this.util`, which adds two network helpers to Playwright:
- `util.network.wait.forResponse(url, { status?, timeout? })` waits for a matching response. `url` is
  a regular expression or a string. Playwright matches a string as a glob against the whole URL, not
  as a substring. So use `'**/api/users'`, or a path that resolves against `baseURL`. A query string is part
  of the URL. Start waiting before the action that sends the request
- `util.network.mock.operation(api, id, body)` serves a response validated against a generated API
  schema, and makes the fields that you leave out (see [API Testing](api-testing.md))

For everything else, use Playwright directly, such as `this.page`, `context.cookies()` or
`page.route`.

A page whose options name an API also has `this.api`:
- With `api` and `endpoint`: the methods that the schema declares for that endpoint, typed and
  validated, and `filterBy` (see [Endpoints](api-testing.md#endpoints))
- With `api` alone: every operation of the generated API
- With `apiUrl`, which needs no schema: untyped `get`, `post`, `put`, `patch` and `delete`, which
  take a path, and `url`

A page linked to an endpoint of a generated API:

```ts
import { definePage } from 'pw-booty-strap/pom';
import { test } from './api/index.js';

class UsersPage extends definePage({ path: '/admin/users', api: 'users', endpoint: '/users' }) {}

test('a user can be renamed', async ({ web }) => {
    const users = web.create(UsersPage);
    const ada = await users.api.post({ name: 'Ada' });
    await users.api.put(ada.id, { name: 'Ada Lovelace' });
});
```

`endpoint` may also be an item path such as `'/users/{id}'`. The page's `api` then has only the
methods of one item, and each takes the identifier first.

A page with only an `apiUrl`, when there is no schema:

```ts
import { expect } from '@playwright/test';
import { BasePage } from 'pw-booty-strap/pom';

class UsersPage extends BasePage<{ apiUrl: string }> {
    public readonly path = '/users';

    public async createUser(name: string): Promise<void> {
        const response = await this.api.post('/users', { data: { name } });
        await expect(response).toBeOK();
    }
}

await new UsersPage(page, { apiUrl: 'https://example.com/api' }).goto();
```

## `BaseLocator`

`BaseLocator` wraps one Playwright `Locator`. Its `locator` property gives the raw locator for
anything not covered here.
- Actions: `click`, `press` and `hover`. Specialised wrappers add more: `TextInput` adds `fill`
  and `clear`, and `Checkable` adds `check` (`Checkbox` and `Switch` also add `uncheck`). These take
  Playwright's options for the action, such as `{ timeout }`
- Reading: `text()`, which returns the element's `innerText`
- Assertions, which retry until they pass: `expectVisible`, `expectHidden`, `expectText` (contains),
  `expectExactText`, `expectValue`, `expectCount`, `expectEnabled` and `expectDisabled`. Each takes
  `{ timeout }`

## Fixtures

`import { test, expect } from "pw-booty-strap/pom"` gives four fixtures:
- `web`: `web.create(PageClass, ...options)` creates a page object, and
  `web.open(PageClass, ...options)` also calls `goto()`. Options are type-checked like the
  constructor's (required when the page needs `apiUrl`)
- `http`: an `ApiClient` relative to the `apiUrl` option. Set it with `use: { apiUrl }` in
  `playwright.config.ts` (`defineConfig<IBaseFixtureOptions>` types it) or with
  `test.use({ apiUrl })`. It uses Playwright's `request` fixture, so it launches no browser and
  does not share browser cookies (use a page's `api` for those). It fails with an explanation if
  `apiUrl` is not set
- `accessibility`: `accessibility.check()` checks the page, or one part of it. It needs the
  optional package `@axe-core/playwright`, and set it with `ui.accessibility`.
  See [Accessibility](accessibility.md)
- `lighthouse`: `lighthouse.check()` checks the page with Lighthouse, in Chromium. It needs the optional
  package `lighthouse`, and set it with `ui.lighthouse`. See
  [Lighthouse](lighthouse.md)

```ts
import { expect, test } from 'pw-booty-strap/pom';
import { HomePage } from './pages/home.page.js';

test.use({ apiUrl: 'https://example.com/api' });

test('home page and API', async ({ web, http }) => {
    await web.open(HomePage);
    await expect(await http.get('/health')).toBeOK();
});
```

## Starter with `--pom`

`--pom` adds `tests/pages/example.page.ts` (a page made with `definePage` and a `within` section) and
`tests/example-pom.spec.ts`, and adds `pw-booty-strap`, `@axe-core/playwright` and `lighthouse` to the
generated project's `devDependencies`. The example runs offline: its page is built with
`setContent`.

It also adds `tests/pages/index.ts`, which is generated and exports every page object,
`tests/pages/page-data.ts`, `tests/tags.ts`, the `ui` setting and the `ui:generate` script. Run
that script to get [tests for your page objects](generated-ui-tests.md).

## Next

[Component Library](components.md) · [Generated UI Tests](generated-ui-tests.md) ·
[API Testing](api-testing.md)
