import { describe, expect, test } from 'bun:test';
import { loginError } from './login-error.ts';

/** The message for an error of the identity `web`. */
function messageFor(text: string, values?: readonly string[]): string {
    return loginError('web', new Error(text), values).message;
}

describe('loginError', () => {
    test('keeps the action, the locator and the state of the element, but no typed value', () => {
        const message = messageFor(
            [
                'locator.fill: Timeout 900ms exceeded.',
                'Call log:',
                "\u001B[2m  - waiting for getByLabel('Password')\u001B[22m",
                '    - locator resolved to <input value="TYPED" disabled/>',
                '    - fill("TYPED")',
                '  - attempting fill action',
                '    2 × waiting for element to be visible, enabled and editable',
                '      - element is not enabled',
            ].join('\n'),
        );
        expect(message).toContain('identity "web" failed: locator.fill: Timeout 900ms exceeded.');
        expect(message).toContain("\n  - waiting for getByLabel('Password')\n");
        expect(message).toContain('\n  - element is not enabled\n');
        expect(message).not.toContain('TYPED');
    });

    test('a failed expect names its locator, without the values', () => {
        const message = messageFor(
            [
                'expect(locator).toHaveValue(expected) failed',
                '',
                "Locator:  getByLabel('Password')",
                'Expected: "TYPED"',
                'Received: "TYPED-2"',
                'Timeout:  5000ms',
            ].join('\n'),
        );
        expect(message).toContain("Locator:  getByLabel('Password')");
        expect(message).toContain('Timeout:  5000ms');
        expect(message).not.toContain('TYPED');
    });

    test('drops the query and credentials of addresses, and the argument of press()', () => {
        const message = messageFor(
            'page.goto: net::ERR_FAILED at https://ada:PW@example.test/login?token=SECRET#x',
        );
        expect(message).toContain('at https://example.test/login\n');
        expect(message).not.toMatch(/PW|SECRET/u);
        expect(messageFor('locator.press: Error: Unknown key: "SECRET"')).toContain(
            'locator.press: Error: Unknown key\n',
        );
    });

    test('hides the values that the login was given, wherever they are', () => {
        const values = ['', 'pass word"1', 'ada'];
        const error = new Error(
            [
                String.raw`locator.click: No element for getByText('pass word"1') and "pass word\"1"`,
                "Locator:  getByText('ada')",
                '  - waiting for https://example.test/users/pass%20word%221',
                '    at SECRET',
            ].join('\n'),
        );
        const { message, stack } = loginError('web', error, values);
        expect(message).toContain('locator.click: No element for');
        expect(message).toContain("Locator:  getByText('[hidden]')");
        expect(`${message}${String(stack)}`).not.toMatch(/pass|'ada'|SECRET/u);
    });

    test('leaves out the message of an error that is not from Playwright', () => {
        const message = messageFor('No session for SECRET\nLocator: SECRET');
        expect(message).toContain('it threw an error of its own');
        expect(message).not.toContain('SECRET');
    });

    test('names a failed expect with a message of its own by its call', () => {
        const message = messageFor(
            'SECRET should be shown\n\nexpect(locator).toBeVisible() failed',
        );
        expect(message).toContain('failed: expect(locator).toBeVisible() failed');
        expect(message).not.toContain('SECRET');
    });

    test('keeps the stack frames, has no cause, and survives values that are no Error', () => {
        const original = new Error('page.goto: bad login');
        const explained = loginError('web', original);
        expect(explained.cause).toBeUndefined();
        expect(explained.stack).toContain(
            'The login of the identity "web" failed: page.goto: bad login',
        );
        expect(explained.stack).toContain(original.stack?.split('\n').at(-1)?.trim() ?? 'missing');
        expect(loginError('web', 'SECRET').message).toContain('it threw no Error');
        expect(loginError('web', 'SECRET').message).not.toContain('SECRET');
    });
});
