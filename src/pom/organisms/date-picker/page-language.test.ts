import { describe, expect, test } from 'bun:test';
import { comparable, dayNumbers, languagesFrom, monthNames } from './page-language.ts';

const DATE = new Date(2020, 1, 14);

/** Whether a calendar in this language may have this heading. */
const isHeading = (language: string, heading: string): boolean =>
    monthNames(DATE, [language]).map(comparable).includes(comparable(heading));

test.each([
    ['fr', ['fr', 'en-US']],
    [' pt_br ', ['pt-BR', 'en-US']],
    ['en-US', ['en-US']],
    ['', ['en-US']],
    ['not a language', ['en-US']],
])('a page that declares "%s" may have a calendar in %j', (declared, languages) => {
    expect(languagesFrom(declared)).toEqual(languages);
});

describe('monthNames', () => {
    test.each([
        ['en-US', 'FEBRUARY\u00a02020'],
        ['fr', 'Février 2020'],
        ['es', 'febrero de 2020'],
        ['es', 'Febrero 2020'],
        ['ru', 'Февраль 2020'],
        ['ar-EG', 'فبراير ٢٠٢٠'],
        ['ar-EG', '\u200fفبراير 2020'],
        ['ja', '2020年 2月'],
        // The Buddhist year.
        ['th', 'กุมภาพันธ์ 2563'],
        // The months of the Persian calendar begin on other days.
        ['fa', 'فوریه ۲۰۲۰'],
    ])('in %s, a heading may be "%s"', (language, heading) => {
        expect(isHeading(language, heading)).toBe(true);
    });

    test('is one month only', () => {
        expect(isHeading('fr', 'Mars 2020')).toBe(false);
        expect(isHeading('fr', 'Février 2021')).toBe(false);
    });
});

test('dayNumbers starts with the plain number, and has that of the language', () => {
    expect(dayNumbers(DATE, ['en-US'])).toEqual(['14']);
    expect(dayNumbers(DATE, ['ja', 'en-US'])).toEqual(['14', '14日']);
    expect(dayNumbers(DATE, ['ar-EG'])).toEqual(['14', '١٤']);
});
