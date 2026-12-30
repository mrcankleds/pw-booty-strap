import { describe, expect, test } from 'bun:test';
import {
    failingProblems,
    onlyInMode,
    problemMessage,
    safePageUrl,
    safeSelector,
    type IProblem,
} from './problems.ts';

const problem = (
    rule: string,
    impact: string | null,
    knownAs: readonly (readonly number[])[] = [[]],
): IProblem => ({
    rule,
    help: `Help for ${rule}`,
    helpUrl: `https://axe.test/${rule}`,
    impact,
    elements: knownAs.map((known, index) => ({
        target: `#e${String(index)}`,
        knownAs: known,
    })),
});

const rulesOf = (problems: readonly IProblem[]): readonly string[] =>
    problems.map(({ rule }) => rule);

describe('failingProblems', () => {
    const all = [
        problem('a', 'minor'),
        problem('b', 'moderate'),
        problem('c', 'serious'),
        problem('d', 'critical'),
    ];

    test.each([
        ['minor', ['d', 'c', 'b', 'a']],
        ['moderate', ['d', 'c', 'b']],
        ['serious', ['d', 'c']],
        ['critical', ['d']],
        ['never', []],
    ] as const)('failOn: %s', (failOn, rules) => {
        expect(rulesOf(failingProblems(all, failOn))).toEqual([...rules]);
    });

    test('a problem that axe does not rate is not lost', () => {
        expect(rulesOf(failingProblems([problem('x', null)], 'critical'))).toEqual(['x']);
    });

    test('leaves out known elements, and a problem that has no others', () => {
        const [left, ...rest] = failingProblems(
            [problem('a', 'serious', [[0], []]), problem('b', 'serious', [[1]])],
            'serious',
        );
        expect(rest).toEqual([]);
        expect(left?.elements.map(({ target }) => target)).toEqual(['#e1']);
    });
});

describe('problemMessage', () => {
    test('lists each problem with its elements, and counts those that do not fit', () => {
        const many = Array.from({ length: 7 }, () => []);
        expect(problemMessage([problem('label', 'critical', many)], 'https://shop.test/')).toBe(
            [
                '1 accessibility problem on https://shop.test/',
                '',
                '1. Help for label (label, critical)',
                ...[0, 1, 2, 3, 4].map((index) => `   #e${String(index)}`),
                '   and 2 more',
                '   https://axe.test/label',
            ].join('\n'),
        );
    });

    test('says so when axe gives no impact, and names no page without an address', () => {
        const message = problemMessage([problem('a', null)], undefined);
        expect(message).toStartWith('1 accessibility problem\n');
        expect(message).toContain('(a, unrated)');
    });
});

test('onlyInMode leaves out what the usual colours have too, element by element', () => {
    const usual = [problem('a', 'serious'), problem('b', 'serious')];
    const found = [problem('a', 'serious', [[], []]), problem('b', 'serious')];

    const [left, ...rest] = onlyInMode('dark', found, usual);

    expect(rest).toEqual([]);
    expect(left).toMatchObject({ rule: 'a', mode: 'dark', elements: [{ target: '#e1' }] });
});

describe('what reaches a report', () => {
    test.each([
        ['#email', '#email'],
        ['input[type="text"]', 'input[type="text"]'],
        ['div[role="tab"] > a', 'div[role="tab"] > a'],
        ['a[href$="reset?token=SECRET"]', 'a[href$="…"]'],
        ['input[value="SEC\\"RET]"][name="q"]', 'input[value="…"][name="…"]'],
        ['.card[aria-label="Ada Lovelace"] > p', '.card[aria-label="…"] > p'],
    ])('the selector %s becomes %s', (selector, safe) => {
        expect(safeSelector(selector)).toBe(safe);
    });

    test('is an address without what can hold a token, and only of a web page', () => {
        expect(safePageUrl('https://ada:pw@shop.test/basket?token=SECRET#SECRET')).toBe(
            'https://shop.test/basket?[redacted]',
        );
        expect(safePageUrl('data:text/html,SECRET')).toBeUndefined();
        expect(safePageUrl('about:blank')).toBeUndefined();
    });
});
