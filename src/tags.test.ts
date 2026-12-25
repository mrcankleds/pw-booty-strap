import { describe, expect, test } from 'bun:test';
import { defineTags, TAGS, withTag, type TTag, type TTagList } from './tags.ts';

const LIST: TTagList = TAGS;

/** Every built-in tag, by where it is, such as `run.smoke`. */
const BUILT_IN = new Map<string, TTag>(
    Object.entries(LIST).flatMap(([name, value]) =>
        typeof value === 'string'
            ? [[name, value] as const]
            : Object.entries(value).map(([child, tag]) => [`${name}.${child}`, tag] as const),
    ),
);

describe('TAGS', () => {
    test('no tag is the start of another, because --grep finds parts of words', () => {
        const tags = [...BUILT_IN.values()];
        // Below a tag, as in `@crud/create`, being found by `--grep @crud` is the purpose.
        const clashes = tags.flatMap((tag) =>
            tags.filter(
                (other) => other !== tag && other.startsWith(tag) && !other.startsWith(`${tag}/`),
            ),
        );
        expect(clashes).toEqual([]);
    });

    test('each tag follows from its name', () => {
        for (const [place, tag] of BUILT_IN) {
            const [group = '', name = group] = place.split('.');
            const own = name.replaceAll(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`);
            const parent = BUILT_IN.get(`${group}.any`);
            const below = parent === undefined ? `@${own}` : `${parent}/${own}`;
            expect<string>(tag).toBe(name === 'any' ? `@${group}` : below);
        }
    });
});

describe('defineTags', () => {
    test("adds a project's own tags to the built-in ones", () => {
        const tags = defineTags({ checkout: '@checkout', teamBlue: '@team-blue' });

        const checkout: '@checkout' = tags.checkout;
        const smoke: '@smoke' = tags.run.smoke;
        expect([checkout, smoke, tags.teamBlue]).toEqual(['@checkout', '@smoke', '@team-blue']);
        expect(TAGS).not.toHaveProperty('checkout');
    });

    test('refuses a name that is built in', () => {
        // @ts-expect-error -- the compiler says so too
        expect(() => defineTags({ run: '@our-run' })).toThrow(
            '"run" is a built-in name. Choose another one.',
        );
        // @ts-expect-error -- a group would replace the built-in one
        expect(() => defineTags({ run: { nightly: '@nightly' } })).toThrow('"run" is a built-in');
    });

    test('takes groups, with and without a tag for the whole group', () => {
        const tags = defineTags({
            payment: { any: '@payment', card: '@payment/card' },
            team: { blue: '@blue', red: '@red' },
        });

        const card: '@payment/card' = tags.payment.card;
        const blue: '@blue' = tags.team.blue;
        expect([tags.payment.any, card, blue]).toEqual(['@payment', '@payment/card', '@blue']);
    });

    test('refuses a tag that the tag of its group would not find', () => {
        expect(() =>
            // @ts-expect-error -- the compiler says so too
            defineTags({ payment: { any: '@payment', card: '@card' } }),
        ).toThrow('The tag "@card" (payment.card) must start with "@payment/"');
    });

    test('refuses a tag that is used twice', () => {
        expect(() => defineTags({ quick: '@smoke' })).toThrow(
            '"quick" and "run.smoke" are both @smoke. Give each its own tag.',
        );
        expect(() => defineTags({ basket: '@shop', shop: '@shop' })).toThrow(
            '"shop" and "basket" are both @shop.',
        );
        expect(() => defineTags({ basket: '@shop', team: { shop: '@shop' } })).toThrow(
            '"team.shop" and "basket" are both @shop.',
        );
    });

    test.each(['@', '@two words', '@@double', '@a@b'] as const)('refuses "%s"', (tag) => {
        expect(() => defineTags({ mine: tag })).toThrow('must be "@" and one word');
    });

    test('refuses a tag without "@"', () => {
        // @ts-expect-error -- the compiler says so too
        expect(() => defineTags({ mine: 'checkout' })).toThrow('must be "@" and one word');
    });
});

describe('withTag', () => {
    test('finds whole tags only', () => {
        const api = withTag('@api');

        expect(api.test('chromium a.spec.ts lists users @generated @api @read')).toBe(true);
        expect(api.test('chromium a.spec.ts lists users @api')).toBe(true);
        expect(api.test('chromium a.spec.ts lists users @api-shop')).toBe(false);
        expect(api.test('chromium a.spec.ts mails me@api now')).toBe(false);
    });

    test('finds the tags below a tag, but not the other way round', () => {
        expect(withTag(TAGS.crud.any).test(`x ${TAGS.crud.create} @api`)).toBe(true);
        expect(withTag(TAGS.crud.create).test(`x ${TAGS.crud.any}`)).toBe(false);
        expect(withTag(TAGS.crud.create).test(`x ${TAGS.crud.create}`)).toBe(true);
    });

    test('leaves out a file in a folder that is named like a tag', () => {
        const api = withTag('@api');

        expect(api.test('chromium @api/users.spec.ts lists users')).toBe(false);
        expect(api.test('chromium @api/users.spec.ts lists users @api')).toBe(true);
        expect(api.test('chromium a.spec.ts lists users @api/v1.2')).toBe(true);
    });

    test('finds any of several tags', () => {
        const either = withTag(TAGS.layer.api, '@a.b');

        expect(either.test('x @api')).toBe(true);
        expect(either.test('x @a.b')).toBe(true);
        expect(either.test('x @aXb')).toBe(false);
    });

    test('needs a tag', () => {
        // @ts-expect-error -- without a tag, it would match everything
        withTag();
    });
});
