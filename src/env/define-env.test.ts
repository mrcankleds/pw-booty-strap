import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { removeFolder } from '../lib/testing/remove-folder.ts';
import { defineEnv, withDefaultBrowsers } from './define-env.ts';

const NAMES = ['BASE_URL', 'BROWSERS', 'TEST_ENV_OTHER', 'PW_BOOTY_STRAP_PAGES'];
const ORIGINAL = NAMES.map((name) => [name, process.env[name]] as const);

afterEach(() => {
    for (const [name, value] of ORIGINAL) {
        if (value === undefined) {
            Reflect.deleteProperty(process.env, name);
        } else {
            process.env[name] = value;
        }
    }
});

describe('defineEnv', () => {
    test('loads the requested file and puts existing environment values first', async () => {
        const folder = await mkdtemp(join(tmpdir(), 'env with spaces-'));
        const file = join(folder, '.env.test');
        delete process.env['TEST_ENV_OTHER'];
        process.env['BASE_URL'] = 'https://ci.example.test';
        try {
            await writeFile(
                file,
                'BASE_URL=https://file.example.test\nTEST_ENV_OTHER="another setting"\n',
            );
            const values = defineEnv(
                { BASE_URL: 'https://default.example.test', TEST_ENV_OTHER: '' },
                { file: pathToFileURL(file) },
            );
            expect(values).toEqual({
                BASE_URL: 'https://ci.example.test',
                TEST_ENV_OTHER: 'another setting',
            });
            expect(process.env['TEST_ENV_OTHER']).toBe('another setting');
        } finally {
            await removeFolder(folder);
        }
    });

    test('uses defaults for a missing file', async () => {
        const folder = await mkdtemp(join(tmpdir(), 'missing-env-'));
        delete process.env['BASE_URL'];
        try {
            expect(
                defineEnv({ BASE_URL: 'http://localhost' }, { file: join(folder, '.env') }),
            ).toEqual({ BASE_URL: 'http://localhost' });
        } finally {
            await removeFolder(folder);
        }
    });

    const defaults = {
        default: ['chromium'],
        mobile: ['iPhone 15', 'Pixel 7'],
    } as const;

    test('mixes browser lists and single names in selection order', () => {
        process.env['BROWSERS'] = 'mobile, firefox, Pixel 7, default';
        expect(defineEnv({ BROWSERS: defaults }, { file: false }).BROWSERS).toEqual([
            'iPhone 15',
            'Pixel 7',
            'firefox',
            'chromium',
        ]);
    });

    test('uses the defaults for blank variables', () => {
        process.env['BROWSERS'] = '';
        process.env['BASE_URL'] = ' ';
        expect(
            defineEnv({ BASE_URL: 'http://localhost', BROWSERS: defaults }, { file: false }),
        ).toEqual({ BASE_URL: 'http://localhost', BROWSERS: ['chromium'] });
    });

    test('reports the configured lists and the nearest match', () => {
        process.env['BROWSERS'] = 'moblie';
        expect(() => defineEnv({ BROWSERS: defaults }, { file: false })).toThrow(
            'Lists: default, mobile. Did you mean "mobile"?',
        );
    });

    test('uses the default list during config discovery and page reading', () => {
        process.env['BROWSERS'] = 'typo';
        const read = () => defineEnv({ BROWSERS: defaults }, { file: false }).BROWSERS;
        expect(withDefaultBrowsers(read)).toEqual(['chromium']);
        process.env['PW_BOOTY_STRAP_PAGES'] = '{}';
        expect(read()).toEqual(['chromium']);
    });

    test('refuses browser names as aliases', () => {
        expect(() =>
            defineEnv({ BROWSERS: { ...defaults, firefox: ['chromium'] } }, { file: false }),
        ).toThrow('Invalid BROWSERS list name "firefox"');
    });
});
