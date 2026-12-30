import { describe, expect, test } from 'bun:test';
import { parseUiSettings } from './settings.ts';
import type { IAccessibilityOptions } from '../pom/accessibility/index.ts';
import type { ILighthouseOptions } from '../pom/lighthouse/index.ts';

describe('parseUiSettings', () => {
    test('accepts no settings, and every setting', () => {
        const all = {
            pages: 'pages.ts',
            fixtures: 'fixtures.ts',
            accessibility: false,
            lighthouse: false,
            smallScreens: { width: 375 },
            links: { ignore: ['/old/*'] },
            keyboard: false,
            signIn: false,
            apiData: true,
            words: { next: 'Suivant', previous: /retour/iu, last: undefined },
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

    test('takes a file or a simple pattern for `pages`', () => {
        for (const pages of ['tests/pages/index.ts', 'tests/pages/**/*.page.ts']) {
            expect(parseUiSettings({ pages }, 'c.ts')).toEqual({ pages });
        }
        for (const pages of ['', 'tests/*/pages.ts', 3]) {
            expect(() => parseUiSettings({ pages }, 'c.ts')).toThrow('or a pattern with one `*`');
        }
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

    test('takes a width for `smallScreens`, and nothing else', () => {
        for (const smallScreens of [
            375,
            { widths: 375 },
            { width: 0 },
            { width: 37.5 },
            { width: '375' },
        ]) {
            expect(() => parseUiSettings({ smallScreens }, 'c.ts')).toThrow(
                '`ui.smallScreens` must be a boolean, or an object such as `{ width: 375 }`',
            );
        }
        for (const smallScreens of [true, false, {}, { width: 375 }]) {
            expect(parseUiSettings({ smallScreens }, 'c.ts')).toEqual({ smallScreens });
        }
    });

    test('accepts accessibility settings and rejects malformed exceptions', () => {
        const accessibility: IAccessibilityOptions = {
            failOn: 'critical',
            standards: ['wcag22aa'],
            modes: ['dark', 'high-contrast'],
            known: [{ rule: 'color-contrast', target: '.legacy', reason: 'Issue 42' }],
        };
        expect(parseUiSettings({ accessibility }, 'c.ts')).toEqual({ accessibility });
        expect(() =>
            parseUiSettings({ accessibility: { known: [{ rule: 'label' }] } }, 'c.ts'),
        ).toThrow('`ui.accessibility` must be a boolean or an object with');
        expect(() => parseUiSettings({ accessibility: { modes: ['sepia'] } }, 'c.ts')).toThrow(
            '`ui.accessibility` must be a boolean or an object with',
        );
    });

    test('takes a text or a pattern for each of the `words`, and nothing else', () => {
        for (const words of ['Suivant', { nextt: 'Suivant' }, { next: '' }, { next: 1 }]) {
            expect(() => parseUiSettings({ words }, 'c.ts')).toThrow(
                "`ui.words` must be an object such as `{ next: 'Suivant' }`, with a text or a pattern for any of these: previous, next, finish,",
            );
        }
    });

    test('validates each Lighthouse device and explains the replacements for 0.5 scores', () => {
        const lighthouse: ILighthouseOptions = {
            desktop: false,
            mobile: { performance: 40, accessibility: 'report' },
        };
        expect(parseUiSettings({ lighthouse }, 'c.ts')).toEqual({ lighthouse });
        expect(() => parseUiSettings({ lighthouse: { seo: 70 } }, 'c.ts')).toThrow(
            'Move `ui.lighthouse.seo` under both `ui.lighthouse.desktop.seo` and `ui.lighthouse.mobile.seo`',
        );
        expect(() =>
            parseUiSettings({ lighthouse: { desktop: { accessibility: 0 } } }, 'c.ts'),
        ).toThrow("Set `ui.lighthouse.desktop.accessibility` to `'report'`");
        expect(() =>
            parseUiSettings({ lighthouse: { desktop: { performance: true } } }, 'c.ts'),
        ).toThrow('Remove `ui.lighthouse.desktop.performance` to use its default score');
    });

    test('rejects anything but an object', () => {
        expect(() => parseUiSettings(true, 'c.ts')).toThrow('`ui` in c.ts must be an object');
    });
});
