import { expect, test, type Locator } from '@playwright/test';
import { TextField } from '../../../src/pom/molecules/text-field/index.ts';

const HTML = `
<div data-testid="email-field">
  <label for="email">Email</label>
  <input id="email" type="email" required aria-describedby="email-hint" />
  <p id="email-hint">We never share it.</p>
  <p class="err" role="alert" hidden>Enter a valid email</p>
  <i class="note">note</i>
</div>
<script>
  const input = document.getElementById('email');
  const err = document.querySelector('.err');
  input.addEventListener('input', () => {
    const bad = !input.value.includes('@');
    err.hidden = !bad;
    input.setAttribute('aria-invalid', String(bad));
  });
</script>`;

test.describe('text field component', () => {
    test('fills, clears and reports label, description and requirement', async ({ page }) => {
        await page.setContent(HTML);
        const field = new TextField(page.getByTestId('email-field'), {
            description: (root) => root.locator('#email-hint'),
            error: (root) => root.getByRole('alert'),
            elements: { note: (root) => root.locator('.note') },
        });
        await field.expectLabel('Email');
        await field.expectDescription('We never share it.');
        await field.expectRequired();
        await field.expectNoError();
        await field.fill('nope');
        await field.expectValue('nope');
        await field.expectError('Enter a valid email');
        await field.fill('a@b.co');
        await field.expectNoError();
        await field.clear();
        await field.input.expectEmpty();
        await expect(field.locators.description).toBeVisible();
        await expect(field.locators.error).toBeVisible();
        await field.elements.note.expectText('note');
    });

    test('works with an empty config and throws for a missing part', async ({ page }) => {
        await page.setContent(HTML);
        const field = new TextField(page.getByTestId('email-field'), {});
        await field.fill('x@y.z');
        await field.expectValue('x@y.z');
        await field.expectDescription('We never share it.');
        await field.expectNoError();
        // @ts-expect-error `error` is not configured, so `expectError` is unavailable to typed callers
        await expect(field.expectError()).rejects.toThrow(/needs the `error` part/);
        // @ts-expect-error `error` is not configured, so it is not a definite `Locator`
        const error: Locator = field.locators.error;
        expect(error).toBeUndefined();
    });

    test('exposes a configured error locator as definite', async ({ page }) => {
        await page.setContent(HTML);
        const field = new TextField(page.getByTestId('email-field'), {
            error: (root) => root.getByRole('alert'),
        });
        // Definite type: assignable to `Locator` without a guard or non-null assertion.
        const error: Locator = field.locators.error;
        expect(error).toBeDefined();
        await expect(field.locators.error).toBeHidden();
        await field.fill('nope');
        await expect(field.locators.error).toBeVisible();
        await field.expectError();
        expect('description' in field.locators).toBe(false);
    });

    test('matches part of a message or description, with exact twins', async ({ page }) => {
        await page.setContent(HTML);
        const field = new TextField(page.getByTestId('email-field'), {
            error: (root) => root.getByRole('alert'),
        });
        await field.fill('nope');
        await field.expectError('valid   email');
        await field.expectExactError('Enter a valid email');
        await field.expectDescription('never share');
        await field.expectDescription(/share it/u);
        await field.expectExactDescription('We never share it.');
        const quick = { timeout: 200 };
        await expect(field.expectExactError('valid email', quick)).rejects.toThrow();
        await expect(field.expectExactDescription('never share', quick)).rejects.toThrow();
        await expect(field.expectNoError(quick)).rejects.toThrow();
    });

    test('fails every assertion that needs a field which is not on the page', async ({ page }) => {
        await page.setContent(HTML);
        const field = new TextField(page.getByTestId('missing'), {
            error: (root) => root.getByRole('alert'),
        });
        await expect(field.expectNoError({ timeout: 200 })).rejects.toThrow(
            /TextField is not on the page/u,
        );
    });

    test('works with no configuration, for any kind of text input', async ({ page }) => {
        await page.setContent(`<div id="search"><input type="search" aria-label="Find" /></div>
            <div id="age"><input type="number" aria-label="Age" /></div>`);
        const search = new TextField(page.locator('#search'));
        const age = new TextField(page.locator('#age'));
        await search.fill('shoes');
        await search.expectValue('shoes');
        await search.clear();
        await search.expectValue('');
        await age.fill('42');
        await age.expectValue('42');
        await age.expectLabel('Age');
        await age.expectNoError();
        // @ts-expect-error no `error` part, so it is not a definite `Locator`
        const error: Locator = search.locators.error;
        expect(error).toBeUndefined();
    });

    test('rejects a duplicate locator name', ({ page }) => {
        expect(
            () =>
                new TextField(page.locator('body'), {
                    elements: { error: (root) => root.locator('i') },
                    error: (root) => root.locator('p'),
                }),
        ).toThrow(/locator "error" is defined more than once/);
    });

    test('infers nested resolvers without annotations', ({ page }) => {
        const field = new TextField(page.locator('body'), {
            elements: { hint: (root) => root.locator('i') },
        });
        expect(field.locators.hint).toBeDefined();
    });
});

/** Never called: it only proves a declared elements map is required at compile time. */
export function missingElements(root: Locator): unknown {
    // @ts-expect-error the declared elements map is missing
    return new TextField<{ elements: { hint: Locator } }>(root, {});
}

/** Never called: it only proves an unconfigured `description` locator is not exposed. */
export function missingDescription(root: Locator): unknown {
    const field = new TextField(root, { error: (part) => part.getByRole('alert') });
    // @ts-expect-error `description` is not configured, so the locator is not exposed
    return field.locators.description;
}
