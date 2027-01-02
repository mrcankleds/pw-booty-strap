# Page Object Model (`src/pom`)

This folder holds the building blocks for organising browser tests in a clear, reusable way. You import it as `pw-booty-strap/pom`.

The idea is simple. Describe each page, and each part of a page, once. Then write your tests in terms of what a user sees and does, without repeating selectors and clicks.

## Contents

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

## Structure

1. A **page** describes one screen of your app, grouped into sections such as `header` or `form`.
2. A **component** describes a reusable region on that screen, and looks only inside its own root.
3. An **element** wraps a single control, such as a button, and knows how to find and use it.
4. **Utilities** and **fixtures** provide shared help, so tests stay short.

## Usage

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

This needs the `web` fixture that `generate-api` writes for your APIs. See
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

- Keep each file focused on one job, and document public code with TSDoc comments
- A molecule does one small job; an organism is a region that holds or controls other content. Molecules must not import from `organisms/`, and atoms must import neither
- What a component's `index.ts` exports is public, and that file is the only place that names it. Every public name, types included, is in the snapshot of `src/package/public-names.test.ts`, which is where a change to them is reviewed. Run `bun test src/package/public-names.test.ts -u` after a change that you meant
- `base/` and `utilities/` also hold what only this package uses, so `index.ts` lists their public names itself
- Make a name public only when other people need it. The [code style](../../CONTRIBUTING.md#code-style) says when that is

## Adding a Component

Use [`Card`](molecules/card/Card.ts) and [its spec](../../tests/pom/molecules/card.spec.ts) as the model.
1. Create `molecules/<name>/` or `organisms/<name>/` with the folder in `kebab-case` and the class named after it, as in `date-picker/DatePicker.ts`. Add `types.ts` and an `index.ts` that re-exports the class and its public types.
2. Choose the base class from `base/`:

   | Base class                 | Use it for                                                                |
   | -------------------------- | ------------------------------------------------------------------------- |
   | `BaseComponent`            | Anything without the behaviour below                                      |
   | `OpenableComponent`        | Open while its root is visible; you write `close()`                       |
   | `ExpandableComponent`      | A `control` that expands a `popup`                                        |
   | `ExpandableItemsComponent` | Named items that expand and collapse; you supply `names` and `item(name)` |

3. In `types.ts`, follow [`card/types.ts`](molecules/card/types.ts): `I<Name>Config` (extending `IElementsConfig`, which adds `elements`) and `T<Name>Locators`.
4. In the class, type the `config` parameter with `TInferableConfig`, so that names are inferred and unknown options fail to compile. If every option is optional, add the `root`-only overload with `TRootOnly` and give `TConfig` the default `TUnnamedConfig<I<Name>Config>`. Build `elements` with `createExtraElements`, list the component's own locators with `ownLocators`, and pass both through `joinLocators` to `super`, which also checks that no name is used twice.
5. Use the shared method names (`select`, `expectSelected`, `next`, `previous`, `goTo`) and option types (`TActionOptions`, `TAssertionOptions`). Text assertions are partial (`expectTitle`, using `expectPartialText`) and have an exact twin (`expectExactTitle`, using `expectExactText`).
6. Apply the missing-widget rule: an assertion that could pass when the widget is not on the page, such as "nothing is selected" or a count of zero, must first require the root to exist. See `expectOnPage` in [`Breadcrumb`](molecules/breadcrumb/Breadcrumb.ts). Assertions never change the page. A `close()` on a component with no trigger of its own starts with `requireOpen('<Name>')`; one that can reopen itself does nothing when already closed.
7. Write `tests/pom/<level>/<name>.spec.ts` with `page.setContent` markup, importing from the component's `index.ts`. Cover each method, a missing widget (with a short `timeout`), duplicate names, and compile-time mistakes with `@ts-expect-error` and a reason.
8. Add the folder to `molecules/index.ts` or `organisms/index.ts`, which makes all its names public. Run `bun test src/package/public-names.test.ts -u` and check that the snapshot has your names and no others. Add a sample to `COMPONENT_SAMPLES` in `tests/page-object-library.ts`, which checks that the component can be used in a published library.
9. Add the component to [the guide](../../docs/components.md). Its [API Reference page](../../tools/docs/README.md#api-reference-generation) is made from the folder. A second class in the same folder also needs an entry in `COMPANIONS` in `tools/docs/typedoc/pages/page-objects.ts`.

To add an option to a component that exists, add it to `I<Name>Config` in its `types.ts` with a comment, use it in the class, test it in the component's spec and mention it in [the guide](../../docs/components.md).

Check it with `bun run test:pom <name>`, `bun run lint`, `bun run typecheck` and `bun test src/pom`.
