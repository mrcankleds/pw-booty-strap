import { describe, expect, test } from 'bun:test';
import {
    isTooLow,
    minimumScores,
    neededScores,
    readScores,
    scoreMessage,
    scoresFor,
    scoreSummary,
    type ILighthouseResult,
    type IScore,
} from './scores.ts';
import type { ILighthouseOptions } from './types.ts';

/** A result with one score, made of these audits. */
function resultOf(
    score: number | null,
    audits: ILighthouseResult['audits'] = {},
    weights: Readonly<Record<string, number>> = {},
): ILighthouseResult {
    const auditRefs = Object.keys(audits).map((id) => ({ id, weight: weights[id] ?? 1 }));
    return { categories: { seo: { title: 'SEO', score, auditRefs } }, audits };
}

const SEO = new Map([['seo', 80]]);

describe('minimumScores', () => {
    test('checks everything by default, and only reports accessibility and agentic browsing', () => {
        const usual = [
            ['performance', 50],
            ['accessibility', 0],
            ['best-practices', 80],
            ['seo', 80],
            ['agentic-browsing', 0],
        ];

        expect([...minimumScores({})]).toEqual(usual as [string, number][]);
        expect(
            minimumScores({
                performance: true,
                accessibility: true,
                bestPractices: true,
                seo: true,
                agenticBrowsing: true,
            }),
        ).toEqual(minimumScores({}));
    });

    test('every score can be turned off, or given its own limit', () => {
        expect([...minimumScores({ performance: 90, seo: false, agenticBrowsing: 60 })]).toEqual([
            ['performance', 90],
            ['accessibility', 0],
            ['best-practices', 80],
            ['agentic-browsing', 60],
        ]);
        expect(
            minimumScores({
                performance: false,
                accessibility: false,
                bestPractices: false,
                seo: false,
                agenticBrowsing: false,
            }).size,
        ).toBe(0);
    });

    test.each([0.9, -1, 101, Number.NaN])('refuses %p, which is not a score', (score) => {
        expect(() => minimumScores({ bestPractices: score })).toThrow(
            '`bestPractices` in the Lighthouse settings must be `true`, `false` or a whole number from 0 to 100',
        );
    });
});

describe('scoresFor', () => {
    test.each<[string, ILighthouseOptions[], number | undefined]>([
        [
            'a score for one device wins over the one for both',
            [{ performance: 70, mobile: { performance: 40 } }],
            40,
        ],
        [
            'the other device keeps the one for both',
            [{ performance: 70, desktop: { performance: 90 } }],
            70,
        ],
        ['a check wins over the config', [{ performance: 70 }, { performance: 60 }], 60],
        [
            'also over what the config says about the device',
            [{ mobile: { performance: 40 } }, { performance: 60 }],
            60,
        ],
        [
            'a check keeps what it does not name',
            [{ performance: 70, mobile: { seo: 90 } }, { mobile: { seo: 95 } }],
            70,
        ],
    ])('%s', (_what, settings, performance) => {
        expect(scoresFor('mobile', ...settings)?.performance).toBe(performance);
    });

    test('a device can be turned off, and on again by a check', () => {
        expect(scoresFor('mobile', { mobile: false })).toBeUndefined();
        expect(scoresFor('mobile', { mobile: false }, { performance: 60 })).toBeUndefined();
        expect(scoresFor('mobile', { mobile: true }, { mobile: false })).toBeUndefined();
        expect(scoresFor('desktop', { mobile: false })).toBeDefined();
        expect(scoresFor('mobile', { mobile: false }, { mobile: { seo: 90 } })?.seo).toBe(90);
    });
});

describe('neededScores', () => {
    test('names the scores that can fail, for the title of a test', () => {
        expect(neededScores('desktop', {})).toBe('performance 50, best practices 80, SEO 80');
        expect(
            neededScores(
                'mobile',
                { performance: 70, seo: false, mobile: { performance: 40 } },
                { bestPractices: 0, accessibility: 95 },
            ),
        ).toBe('performance 40, accessibility 95');
    });

    test('names none for a device that is off, and leaves a wrong value to the check', () => {
        expect(neededScores('mobile', { mobile: false })).toBe('');
        expect(neededScores('mobile', { performance: 0.9 })).toStartWith('performance 0.9, ');
    });
});

describe('readScores', () => {
    test('gives the score from 0 to 100, and what lowers it, the worst first', () => {
        const result = resultOf(
            0.555,
            {
                small: { title: 'Small', score: 0, displayValue: '' },
                large: { title: 'Large', score: 0.5, displayValue: '3 links' },
                good: { title: 'Good', score: 0.9 },
                unused: { title: 'Unused', score: null },
                informative: { title: 'Informative', score: 0 },
            },
            { large: 4, informative: 0 },
        );

        expect(readScores(result, SEO)).toEqual([
            {
                title: 'SEO',
                score: 56,
                minimum: 80,
                findings: [
                    { audit: 'large', title: 'Large', value: '3 links' },
                    { audit: 'small', title: 'Small', value: undefined },
                ],
            },
        ]);
    });

    test('a score that is missing is not lost', () => {
        expect(readScores(resultOf(null), SEO)).toMatchObject([{ title: 'SEO', score: null }]);
        expect(readScores(resultOf(1), new Map([['performance', 50]]))).toEqual([
            { title: 'performance', score: null, minimum: 50, findings: [] },
        ]);
    });
});

test('a score fails below its limit, or when there is none', () => {
    const tooLow = (score: number | null, minimum: number): boolean =>
        isTooLow({ title: 'SEO', score, minimum, findings: [] });

    expect(tooLow(79, 80)).toBe(true);
    expect(tooLow(80, 80)).toBe(false);
    expect(tooLow(null, 80)).toBe(true);
    expect(tooLow(null, 0)).toBe(false);
    expect(tooLow(0, 0)).toBe(false);
});

describe('scoreMessage', () => {
    const findings = Array.from({ length: 6 }, (_, index) => ({
        audit: `audit-${String(index + 1)}`,
        title: `Finding ${String(index + 1)}`,
        value: index === 0 ? '9.1 s' : undefined,
    }));
    const speed: IScore = { title: 'Performance', score: 42, minimum: 50, findings };

    test('names the score, its limit and the worst findings', () => {
        expect(scoreMessage([speed], 'https://shop.test/', 'mobile')).toBe(
            [
                '1 Lighthouse score is too low on https://shop.test/ (mobile)',
                '',
                'Performance: 42, and at least 50 is needed',
                '   Finding 1 (audit-1, 9.1 s)',
                '   Finding 2 (audit-2)',
                '   Finding 3 (audit-3)',
                '   Finding 4 (audit-4)',
                '   Finding 5 (audit-5)',
                '   and 1 more',
            ].join('\n'),
        );
    });

    test('lists several scores, also one that is missing', () => {
        const seo: IScore = { title: 'SEO', score: null, minimum: 80, findings: [] };

        const message = scoreMessage([speed, seo], 'https://shop.test/', 'desktop');

        expect(message).toStartWith('2 Lighthouse scores are too low on');
        expect(message).toEndWith('\n\nSEO: no score, and at least 80 is needed');
    });
});

test('a summary names every score, and the lowest that passes where there is one', () => {
    const scores: IScore[] = [
        { title: 'Performance', score: 62, minimum: 40, findings: [] },
        { title: 'Accessibility', score: 100, minimum: 0, findings: [] },
        { title: 'SEO', score: null, minimum: 80, findings: [] },
    ];

    expect(scoreSummary(scores, 'mobile')).toBe(
        'mobile: Performance 62 (at least 40), Accessibility 100, SEO unknown (at least 80)',
    );
});
