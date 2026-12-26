# Cleaning Up

Delete what your tests create, even when they fail. [Back to the index](README.md).

**On this page:** [Turn It On](#turn-it-on) · [What Is Deleted](#what-is-deleted) ·
[Tracking Something Yourself](#tracking-something-yourself) · [Who Deletes It](#who-deletes-it) ·
[After a Stopped Run](#after-a-stopped-run) · [Safety](#safety) · [Limits](#limits)

## Turn It On

Test data builds up. When a test fails halfway, its order stays and can make the next run fail. One
setting stops that:

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    api: {
        shop: { schema: 'docs/api-schema/shop.yaml' },
    },
    apiOptions: { cleanUp: true },
});
```

Then run `npx pw-booty-strap generate-api`. It is off by default, and on in projects that you
create with `--api`.

## What Is Deleted

After each test, what it created is deleted, newest first, also when it failed or timed out.
Clean-up sees what you create through `api`, `apiAs` and page objects, and what pages in the
browser create by calling your API.

A creation is a successful `POST` to an endpoint whose items have a `DELETE` in the schema, or a
`PUT` that answers `201`. Mocked responses never count. An item that your test deletes itself is
crossed off.

An answer with a list counts as created records only with status `201`, so a search by `POST`
deletes nothing. An answer that redirects is judged by that first answer, not by the one that it
leads to.

What was created is read from the `Location` header, or else from the body: the property with the
name of the path's parameter, or `id`. When an answer does not clearly say, nothing is deleted and
you get a warning. That is so when:

- the only `id` is inside something that the record refers to, such as the product in
  `{ "quantity": 2, "item": { "id": 5 } }`
- the parameter identifies something else than the endpoint, such as `/members/{userId}`, and the
  body has an `id` but no `userId`
- the status is `202`, whose `id` can be that of a job
- a nested endpoint answers with a list, which can hold older records too

Use [`cleanUp.track`](#tracking-something-yourself) for these.

To leave one API alone, set `cleanUp: false` on it: `shop: { cleanUp: false }`. If you use
[generated tests](generated-tests.md), turn those off for it too:
`shop: { cleanUp: false, generateTests: false }`.

## Tracking Something Yourself

Some things are created where no test can see, such as the parcel that the shop's server creates for
an order. Name them with the `cleanUp` fixture. This fixture finds the parcel and tracks it:

```ts
// tests/fixtures.ts
import { expect, test as base } from './api/index.js';

interface IParcel {
    readonly id: number;
    readonly orderId: number;
}

interface IFixtures {
    readonly parcelOf: (orderId: number) => Promise<IParcel | undefined>;
}

export const test = base.extend<IFixtures>({
    parcelOf: async ({ api, cleanUp }, use) => {
        await use(async (orderId) => {
            const [parcel] = await api.delivery.endpoint('/parcels').filterBy({ orderId });
            if (parcel !== undefined) {
                cleanUp.track('delivery', '/parcels', parcel.id);
            }
            return parcel;
        });
    },
});

export { expect };
```

Use it in every test that places an order:

```ts
// tests/checkout.spec.ts
import { expect, test } from './fixtures.js';
import { CheckoutPage } from './pages/index.js';

test('an order is handed to the delivery company', async ({ web, parcelOf }) => {
    const checkout = await web.open(CheckoutPage);
    await checkout.form.postcode.fill('SW1A 1AA');
    await checkout.form.placeOrder.click();

    const parcel = await parcelOf(await checkout.orderId());

    expect(parcel).toMatchObject({ postcode: 'SW1A 1AA', status: 'ready' });
});
```

`track` takes the API's name, an endpoint whose items can be deleted, and the identifier. For a path
with several parameters, give an object such as `{ userId: 1, orderId: 2 }`. Your editor completes
the names.

## Who Deletes It

Each item is deleted as the identity that created it. When the API refuses that (`401` or `403`), or
their sign-in fails, clean-up tries once more as `defaultApiIdentity`.

To delete everything as one identity, name it: `cleanUp: { identity: 'admin' }`. Then only that
identity is used. See [Authentication](authentication.md) for identities.

## After a Stopped Run

A killed run cannot delete anything. It leaves records in `playwright/.clean-up/`, and the next run
deletes what they name before its first test. That takes at most 15 seconds, and a problem only
gives a warning. You can also do it without running tests:

```sh
npx pw-booty-strap clean-up --dry-run   # list what is left
npx pw-booty-strap clean-up             # delete it
```

Add `--config <path>` to choose a config.

A CI machine that is thrown away takes its records with it. If a job can be cancelled, delete in a
step that always runs. In GitHub Actions, with the same environment variables as your tests:

```yaml
- name: Delete what the tests left behind
  if: always()
  run: npx pw-booty-strap clean-up
```

## Safety

- Only identifiers that a test created, or that you tracked, are deleted. Nothing is searched for by
  name.
- Deletion happens only at an address that your config still uses for that API.
- The records hold the API, address, endpoint, identifier, identity name and time. They never hold
  bodies, tokens or headers. The folder ignores itself in Git.
- `404` and `410` count as gone. Any other refusal keeps the record and prints a warning. It does not
  fail the test.
- A `DELETE` that is redirected is not followed, and counts as refused.
- A `DELETE` without an answer is given up after 10 seconds, and tried again by the next run.

## Limits

- An item needs a `DELETE` in the schema.
- An identifier that is a number beyond `Number.MAX_SAFE_INTEGER` is not used, because JavaScript
  rounds it and the result could be another record's. You are warned, and delete the item by hand.
  An API that also sends a `Location` header is not affected.
- A `POST` that answers `200` with a record that already existed counts as a creation, so that record
  is deleted. [Leave that API alone](#what-is-deleted) to prevent it.
- Tests in `describe.serial` that share data lose it after the first test. Create it in `beforeAll`.
- Playwright's `request` fixture, browser contexts that you open yourself and your own `route.fetch`
  are not seen. Use `cleanUp.track`.
- The browser does not use its cache while clean-up is on.
- In WebKit, a page that leaves before it has read the answer to a save may leave that item behind.
  You are warned.
- Records from another machine or a container are taken over only after 24 hours.
