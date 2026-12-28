# Page Object Model (`src/pom`)

This folder holds the building blocks for organising browser tests in a clear, reusable way. You import it as `pw-booty-strap/pom`.

The idea is simple. Describe each page, and each part of a page, once. Then write your tests in terms of what a user sees and does, without repeating selectors and clicks.

## What Is in Here

| Folder or file   | What it is for                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `templates/`     | Base classes for a whole page: `BasePage` and `definePage`. The pages your tests use extend these (for example, a login page or a checkout page). |
| `molecules/`     | Reusable parts of a page that do one small job, such as a text field, a select or an alert. Each one has its own folder.                          |
| `organisms/`     | Reusable regions that hold or control other content, such as a menu, a tab set, a date picker or a table. Each one has its own folder.            |
| `atoms/`         | Wrappers for single controls, such as a button, a link, a checkbox or a text input.                                                               |
| `base/`          | Base classes for components (`BaseComponent`, `defineComponent`) and the types they share.                                                        |
| `fixtures/`      | Shared setup that Playwright Test gives to each test, so pages and utilities are ready to use.                                                    |
| `accessibility/` | The accessibility check: the `accessibility` fixture and its settings.                                                                            |
| `lighthouse/`    | The Lighthouse check: the `lighthouse` fixture and its settings.                                                                                  |
| `page-tests/`    | What the generated UI tests call.                                                                                                                 |
| `utilities/`     | Network helpers: waiting for a response, typed mocks, and an untyped API client.                                                                  |
| `BaseLocator.ts` | The base class that finds elements on the page.                                                                                                   |
| `index.ts`       | The public entry point. Everything you import from the package is exported here.                                                                  |

## How the Pieces Fit Together

1. A **page** describes one screen of your app, grouped into sections such as `header` or `form`.
2. A **component** describes a reusable region on that screen, and looks only inside its own root.
3. An **element** wraps a single control, such as a button, and knows how to find and use it.
4. **Utilities** and **fixtures** provide shared help, so tests stay short.

## Using It

Start with `BasePage` for a page, add `BaseComponent` for reusable regions, and use `BaseLocator` for a single element. Import everything from the package entry point (`index.ts`), not from individual files.

This folder needs `@playwright/test` installed alongside it.

### Linking a Page to an API Endpoint

Name a generated API and one of its endpoints, and the page's `api` has the methods that the schema
declares for it, plus `filterBy`:

```ts
class UsersPage extends definePage({ path: '/admin/users', api: 'users', endpoint: '/users' }) {}

const users = await web.open(UsersPage);
const ada = await users.api.post({ name: 'Ada' });
await users.api.filterBy({ name: 'Ada' });
```

This needs the `web` fixture from the generated `tests/api/index.ts`. See
[API Testing](../../docs/api-testing.md#endpoints).

### Typed Page Options

Without a schema, give the page an `apiUrl` for an untyped client.

A page class from `definePage` has a generic constructor, so options such as `apiUrl` are typed
and reach `api`. Pass them to `new Screen(page, { apiUrl })` or `web.open(Screen, { apiUrl })`:

```ts
const Screen = definePage({ path: '/' });
const screen = new Screen(page, { apiUrl: 'https://api.example.test' });
const client: ApiClient = screen.api;
```

Limit: a plain `class X extends definePage(...)` keeps the default options, so `api` is
untyped. To type it, pass the options as a type argument to the base class, which then requires
them: `class X extends definePage({ path: '/' })<{ apiUrl: string }> {}`.

## Rules for Contributors

- Keep each file focused on one job.
- Put a new component in its own folder under `molecules/` or `organisms/`. List its class and public types in that folder's `index.ts`, the only place that names them, and add the folder to the `index.ts` of its level.
- Choose by what it does: a molecule does one small job; an organism is a region that holds or controls other content.
- Molecules must not import from `organisms/`, and atoms must import neither.
- What a component's `index.ts` exports is public. Every public name, types included, is in the snapshot of `src/public-names.test.ts`, which is where a change to them is reviewed. Run `bun test src/public-names.test.ts -u` after a change that you meant.
- `base/` and `utilities/` also hold what only this package uses, so `index.ts` lists their public names itself.
- Make a name public only when other people need it. The [code style](../../CONTRIBUTING.md#code-style) says when that is.
- Document public code with TSDoc comments.
