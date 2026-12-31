// The generated test of an empty form: which messages belong to a field, and which only look like it.

import type { Page } from '@playwright/test';
import {
    button,
    definePage,
    expect,
    PageTests,
    test,
    type IAnyPageSettings,
} from '../../../src/pom/index.ts';

test.describe.configure({ mode: 'parallel' });

const SITE = 'https://site.test';

class LoginPage extends definePage({
    path: `${SITE}/login`,
    sections: {
        form: {
            email: (root) => root.locator('#email'),
            password: (root) => root.locator('#password'),
            submit: button('Sign in'),
        },
    },
}) {}

const FORM = { submit: 'form.submit', required: ['form.email'] } as const;

/** What a page does when its form is sent: shows the text of `#error`, and marks the field. */
const SHOW_ERROR = `<script>document.querySelector('form').onsubmit = (event) => {
    event.preventDefault();
    setTimeout(() => {
        const error = document.querySelector('#error');
        error.hidden = false;
        error.textContent = 'Enter your email';
        document.querySelector('#email').setAttribute('aria-invalid', 'true');
    }, 100);
}</script>`;

/** Serves a page with this in its form, and gives `sent` when the form is sent to the server. */
async function serve(page: Page, form: string, sent = '<h1>Welcome</h1>'): Promise<void> {
    await page.route(`${SITE}/**`, async (route) =>
        route.fulfill({
            contentType: 'text/html',
            body: `<!doctype html><html lang="en"><title>Sign in</title>${
                route.request().method() === 'POST' ? sent : form
            }</html>`,
        }),
    );
}

/** Runs the test, and gives the message when it fails. */
async function problemOf(
    web: Parameters<PageTests<LoginPage>['open']>[0]['web'],
    settings: IAnyPageSettings = {},
): Promise<string> {
    const error: unknown = await new PageTests('LoginPage', LoginPage, {
        hiddenAtFirst: ['form.password'],
        form: FORM,
        ...settings,
    })
        .expectNamesMissingFields({ web })
        .then(
            () => undefined,
            (reason: unknown) => reason,
        );
    return error instanceof Error ? error.message : '';
}

const SUBMIT = '<button>Sign in</button>';

for (const [what, form] of [
    ['the message of the browser', `<form><input id="email" required>${SUBMIT}</form>`],
    [
        'the message of the browser, in a field that is filled in already',
        `<form><input id="email" value="ada@example.com" required>${SUBMIT}</form>`,
    ],
    [
        'the message of the browser, in a component around the field',
        `<form><div id="email"><input required></div>${SUBMIT}</form>`,
    ],
    [
        'a description that appears',
        `<form novalidate><input id="email" aria-describedby="hint error"><p id="hint">Your work email</p><p id="error" hidden></p>${SUBMIT}</form>${SHOW_ERROR}`,
    ],
    [
        'an error message that appears',
        `<form novalidate><input id="email" aria-errormessage="error"><p id="error" hidden></p>${SUBMIT}</form>${SHOW_ERROR}`,
    ],
    [
        'a text that appears in the label',
        `<form novalidate><label for="email">Email <b id="error" hidden></b></label><input id="email">${SUBMIT}</form>${SHOW_ERROR}`,
    ],
    [
        'a description of the group of a radio button',
        `<form novalidate><fieldset aria-describedby="error"><p id="error" hidden></p><input id="email" type="radio" name="a"><input type="radio" name="a"></fieldset>${SUBMIT}</form>${SHOW_ERROR}`,
    ],
] as const) {
    test(`accepts ${what}`, async ({ page, web }) => {
        await serve(page, form);

        expect(await problemOf(web)).toBe('');
    });
}

test('accepts a description in the page that the server answers with', async ({ page, web }) => {
    await serve(
        page,
        `<form method="post"><input id="email">${SUBMIT}</form>`,
        `<form method="post"><input id="email" aria-describedby="error"><p id="error">Enter your email</p>${SUBMIT}</form>`,
    );

    expect(await problemOf(web)).toBe('');
});

for (const [what, form] of [
    [
        'a message that is only near the field',
        `<form novalidate><input id="email" required><p id="error" role="alert" hidden></p>${SUBMIT}</form>${SHOW_ERROR}`,
    ],
    [
        'a hint that was there before',
        `<form novalidate><input id="email" aria-describedby="hint"><p id="hint">Your work email</p><p id="error" hidden></p>${SUBMIT}</form>${SHOW_ERROR}`,
    ],
    [
        'a message that nobody can see',
        `<form novalidate><input id="email" aria-describedby="error"><div hidden><p id="error"></p></div>${SUBMIT}</form>${SHOW_ERROR}`,
    ],
    [
        'an error message of a field that is not marked as invalid',
        `<form novalidate><input id="email" aria-errormessage="error"><p id="error" hidden></p>${SUBMIT}</form>${SHOW_ERROR.replace("'true'", "'false'")}`,
    ],
    [
        'a message of the browser that the page holds back',
        `<form><input id="email" required>${SUBMIT}</form><script>document.querySelector('#email').addEventListener('invalid', (event) => event.preventDefault())</script>`,
    ],
] as const) {
    test(`refuses ${what}`, async ({ page, web }) => {
        await serve(page, form);

        const problem = await problemOf(web);

        expect(problem).toContain('LoginPage should name each missing field');
        expect(problem).toContain('form.email has no message of its own');
    });
}

test('names each field without a message, and no other', async ({ page, web }) => {
    await serve(
        page,
        `<form novalidate><input id="email" aria-describedby="error"><p id="error" hidden></p><input id="password">${SUBMIT}</form>${SHOW_ERROR}`,
    );

    const problem = await problemOf(web, {
        form: { submit: 'form.submit', required: ['form.email', 'form.password'] },
    });

    expect(problem).toContain('form.password has no message of its own');
    expect(problem).not.toContain('form.email has');
});

test('says that an empty form was accepted', async ({ page, web }) => {
    await serve(page, `<form method="post"><input id="email">${SUBMIT}</form>`);

    expect(await problemOf(web)).toContain('form.email is no longer on the page');
});

test('refuses a button that is disabled while the form is empty', async ({ page, web }) => {
    await serve(page, `<form><input id="email"><button disabled>Sign in</button></form>`);

    expect(await problemOf(web)).toContain('"form.submit" of LoginPage should be enabled');
});

test('says when the page object has no such part', async ({ page, web }) => {
    await serve(page, `<form><input id="email">${SUBMIT}</form>`);

    expect(await problemOf(web, { form: { ...FORM, submit: 'form.send' } })).toContain(
        'LoginPage has no part "form.send"',
    );
});

test('is skipped for a page that does not say how to send its form', async ({ web }) => {
    await expect(
        new PageTests('LoginPage', LoginPage).expectNamesMissingFields({ web }),
    ).rejects.toThrow('It is not known how to send the form.');
    // Skipping marked this test as skipped too.
    test.info().expectedStatus = 'passed';
});
