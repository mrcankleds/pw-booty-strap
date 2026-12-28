import { describe, expect, test } from 'bun:test';
import { parseUiSettings } from './settings.ts';

describe('parseUiSettings', () => {
    test('accepts no settings, and every setting', () => {
        const all = {
            pages: 'pages.ts',
            fixtures: 'fixtures.ts',
            accessibility: false,
            lighthouse: false,
            smallScreens: true,
            links: { ignore: ['/old/*'] },
            signIn: false,
            apiData: true,
        };

        expect(parseUiSettings(undefined, 'c.ts')).toEqual({});
        expect(parseUiSettings({}, 'c.ts')).toEqual({});
        expect(parseUiSettings(all, 'c.ts')).toEqual(all);
        expect(parseUiSettings({ pages: undefined }, 'c.ts')).toEqual({ pages: undefined });
    });

    test('lists everything that is wrong, and what a misspelt name was meant to be', () => {
        const parse = () => parseUiSettings({ page: 'a.ts', fixtures: '', apiData: 'no' }, 'c.ts');

        expect(parse).toThrow(
            [
                'Invalid settings in c.ts:',
                '  `ui.page` is not a setting. Did you mean `pages`?',
                '  `ui.fixtures` must be a path.',
                '  `ui.apiData` must be a boolean.',
            ].join('\n'),
        );
    });

    test('takes a list of paths for `links`, and nothing else', () => {
        const wrong = [
            'no',
            { ignored: ['/old'] },
            { ignore: '/old' },
            { ignore: ['old'] },
            { ignore: [1] },
        ];

        for (const links of wrong) {
            expect(() => parseUiSettings({ links }, 'c.ts')).toThrow(
                "`ui.links` must be a boolean, or an object such as `{ ignore: ['/old/*'] }`",
            );
        }
        expect(parseUiSettings({ links: {} }, 'c.ts')).toEqual({ links: {} });
        expect(parseUiSettings({ links: false }, 'c.ts')).toEqual({ links: false });
    });

    test('rejects anything but an object', () => {
        expect(() => parseUiSettings(true, 'c.ts')).toThrow('`ui` in c.ts must be an object');
    });
});
