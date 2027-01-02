import { describe, expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { loginOptions } from './login-options.ts';

const CONFIG_FILE = resolve('shop', 'playwright.config.ts');
const SETTINGS = {
    actionTimeout: 1000,
    navigationTimeout: 2000,
    clientCertificates: undefined,
    contextOptions: {},
    context: {},
};

/** Describes a running test whose project has some options. */
function running(use: object = {}): Parameters<typeof loginOptions>[1] {
    return { timeout: 30_000, config: { configFile: CONFIG_FILE }, project: { use } };
}

describe('the options of a login', () => {
    test('take the times of the test and its project', () => {
        expect(loginOptions(SETTINGS, running())).toEqual({
            timeout: 30_000,
            actionTimeout: 1000,
            navigationTimeout: 2000,
            contextOptions: {},
        });
    });

    test('prefer a setting of its own to one in `contextOptions`, but only when it is set', () => {
        const { contextOptions } = loginOptions(
            {
                ...SETTINGS,
                contextOptions: { locale: 'en-GB', timezoneId: 'Europe/London' },
                context: { locale: 'de-DE', timezoneId: undefined },
            },
            running(),
        );
        expect(contextOptions).toEqual({ locale: 'de-DE', timezoneId: 'Europe/London' });
    });

    test('read what an older Playwright does not know from the project', () => {
        const { contextOptions } = loginOptions(SETTINGS, running({ reducedMotion: 'reduce' }));
        expect(contextOptions).toEqual({ reducedMotion: 'reduce' });
    });

    test('find the files of a client certificate from the folder of the config', () => {
        const origin = 'https://shop.example';
        const elsewhere = resolve('elsewhere', 'client.key');
        const { contextOptions } = loginOptions(
            {
                ...SETTINGS,
                clientCertificates: [
                    { origin, certPath: 'certs/client.pem', keyPath: elsewhere, passphrase: 'x' },
                ],
            },
            running(),
        );
        expect(contextOptions?.clientCertificates).toEqual([
            {
                origin,
                certPath: resolve('shop', 'certs', 'client.pem'),
                keyPath: elsewhere,
                passphrase: 'x',
            },
        ]);
    });
});
