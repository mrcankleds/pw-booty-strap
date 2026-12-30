import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { test as playwrightTest } from '@playwright/test';
import { defineIdentities } from '../../../../auth/define.ts';
import { staticToken } from '../../../../auth/providers/simple/static-token.ts';
import { keepRunningSettings } from '../../../../lib/settings/index.ts';
import type {
    IGraphqlAnswer,
    IGraphqlDefinition,
    IGraphqlErrorDetails,
    IGraphqlSchema,
    ITestDataFixtures,
} from '../../../types/index.ts';
import { GraphqlTestData } from './index.ts';

const DEFINITION = { slug: 'library' } as unknown as IGraphqlDefinition;
const FIXTURES = { api: {} } as unknown as ITestDataFixtures;
const IDENTITIES = defineIdentities(
    { admin: { token: staticToken('a') }, reader: { token: staticToken('r') } },
    { defaultApiIdentity: 'admin' },
);

/** What `skip` was called with. Playwright's own ends the test by throwing, so this does too. */
const skip = mock<(condition: boolean, reason: string) => void>((_condition, reason) => {
    throw new Error(`skipped: ${reason}`);
});

beforeEach(() => {
    spyOn(playwrightTest, 'info').mockReturnValue({
        title: 'library queries query media is answered',
        skip,
    } as unknown as ReturnType<typeof playwrightTest.info>);
});
afterEach(() => {
    mock.restore();
    keepRunningSettings({});
});

/** The class with fields of any name, whose types `tests/api/types.check.ts` checks. */
interface ILooseData {
    readonly args: (
        kind: string,
        field: string,
        sample: () => object,
        needs?: Readonly<Record<string, ((fixtures: ITestDataFixtures) => unknown) | undefined>>,
    ) => (fixtures: ITestDataFixtures) => Promise<unknown>;
    readonly skipUnlessUndone: (field: string) => void;
    readonly takeBack: (field: string, answer: unknown, fixtures: ITestDataFixtures) => void;
}
type TLooseData = ILooseData & Omit<GraphqlTestData<IGraphqlSchema>, keyof ILooseData>;
const dataWith = (given: object): TLooseData =>
    new GraphqlTestData(DEFINITION, given, IDENTITIES) as unknown as TLooseData;

describe('arguments', () => {
    const sample = (): object => ({ input: { title: 'Emma', kind: 'BOOK' } });

    test('of the user go over those from the schema, also inside an input', async () => {
        const data = dataWith({ mutation: { addBook: { args: { input: { title: 'Ulysses' } } } } });
        expect(await data.args('mutation', 'addBook', sample)(FIXTURES)).toEqual({
            input: { title: 'Ulysses', kind: 'BOOK' },
        });
    });

    test('that are missing are looked up, unless the user gives them', async () => {
        const find = mock(async () => Promise.resolve('7'));
        const needs = { 'input.ownerId': find };

        expect(
            await dataWith({}).args('mutation', 'addBook', sample, needs)(FIXTURES),
        ).toMatchObject({ input: { ownerId: '7', title: 'Emma' } });
        const own = dataWith({ mutation: { addBook: { args: { input: { ownerId: '1' } } } } });
        expect(await own.args('mutation', 'addBook', sample, needs)(FIXTURES)).toMatchObject({
            input: { ownerId: '1' },
        });
        expect(find).toHaveBeenCalledTimes(1);
    });

    test('that nothing gives skip the test, and say what to add', async () => {
        const make = dataWith({}).args('query', 'media', () => ({}), { id: undefined });
        await expect(make(FIXTURES)).rejects.toThrow(
            'skipped: The tests found no value for id. Add `query: { media: { args: … } }` with it to test-data.ts of the library API.',
        );
    });

    test('can be made by a function, which tidies up after the test', async () => {
        const after = mock(() => undefined);
        const args = (fixtures: { after: (job: () => unknown) => void }): object => {
            fixtures.after(after);
            return { id: '5' };
        };
        const data = dataWith({ query: { media: { args } } });

        expect(await data.args('query', 'media', () => ({}))(FIXTURES)).toEqual({ id: '5' });
        expect(after).not.toHaveBeenCalled();
        await data.tidyUp();
        await data.tidyUp();
        expect(after).toHaveBeenCalledTimes(1);
    });
});

describe('a mutation', () => {
    test('is skipped when nothing takes it back', () => {
        expect(() => {
            dataWith({}).skipUnlessUndone('addBook');
        }).toThrow(
            'skipped: The schema does not say which mutation takes back what this one does.',
        );
    });

    test.each([
        ['undo', { undo: () => undefined }],
        ['no need for one', { undo: false }],
        ['permission to leave it', { allowPermanent: true }],
    ])('runs with %s', (_name, addBook) => {
        expect(() => {
            dataWith({ mutation: { addBook } }).skipUnlessUndone('addBook');
        }).not.toThrow();
    });

    test('is taken back after the test, last one first', async () => {
        const undone: unknown[] = [];
        const undo = ({ id, answer }: { id: string; answer: unknown }): void => {
            undone.push([id, answer]);
        };
        const data = dataWith({ mutation: { addBook: { undo } } });
        data.takeBack('addBook', { id: 1 }, FIXTURES);
        data.takeBack('addBook', { ok: true, book: { id: '2' } }, FIXTURES);
        data.takeBack('addBook', null, FIXTURES);
        data.takeBack('other', { id: '3' }, FIXTURES);

        await data.tidyUp();
        expect(undone).toEqual([
            ['2', { ok: true, book: { id: '2' } }],
            ['1', { id: 1 }],
        ]);
    });

    test('says so when it could not be taken back', async () => {
        const undo = ({ id }: { id: string }): string => id;
        const data = dataWith({ mutation: { addBook: { undo } } });
        data.takeBack('addBook', { ok: true }, FIXTURES);
        await expect(data.tidyUp()).rejects.toThrow(
            /The library API may still have what this test created: .*The answer of addBook has no `id`/u,
        );
    });
});

describe('people', () => {
    const data = dataWith({ query: { media: { permissions: ['admin'] } } });

    test('are allowed or refused as `permissions` says', () => {
        expect(data.refused('query', 'media').map(({ title }) => title)).toEqual(['reader']);
        expect(data.allowed('query', 'media')).toEqual([]);
        expect(data.needsSignIn('query', 'media')).toBe(true);
    });

    test('are not tested without it', () => {
        expect(data.refused('query', 'count')).toEqual([]);
        expect(data.needsSignIn('query', 'count')).toBe(false);
    });
});

test('a test has its own tags and those of the user', () => {
    const data = dataWith({ query: { media: { tags: ['@mine'] } } });
    expect<string[]>(data.tags('query', 'media', '@smoke')).toEqual([
        '@api',
        '@smoke',
        '@generated',
        '@mine',
    ]);
});

test('a listed test is skipped', () => {
    const title = playwrightTest.info().title;
    expect(() => {
        dataWith({ query: { media: { skip: { [title]: 'Broken since May.' } } } }).skipListed();
    }).toThrow('skipped: Broken since May.');
    expect(() => {
        dataWith({ mutation: {} }).skipListed();
    }).not.toThrow();
});

describe('an answer', () => {
    const data = dataWith({});
    const error = (code?: string): IGraphqlErrorDetails => ({
        message: '',
        code,
        path: [],
        extensions: {},
    });
    const answer = (
        status: number,
        given: IGraphqlAnswer['data'],
        ...errors: IGraphqlErrorDetails[]
    ): IGraphqlAnswer => ({ status, headers: new Headers(), data: given, errors });

    test.each([
        ['a 401', answer(401, undefined), true, false],
        ['a 403', answer(403, undefined, error()), true, false],
        ['a code for it', answer(200, null, error('UNAUTHENTICATED')), true, false],
        [
            'a code for it, before anything ran',
            answer(200, undefined, error('ACCESS_DENIED')),
            true,
            true,
        ],
        ['no code, once it had started', answer(200, { media: null }, error()), true, false],
        ['no code, before anything ran', answer(200, undefined, error()), false, true],
        ['a 400', answer(400, undefined, error()), false, true],
        ['a code for wrong input', answer(200, null, error('BAD_USER_INPUT')), false, true],
        ['another code', answer(200, null, error('INTERNAL_SERVER_ERROR')), false, false],
        ['data', answer(200, { media: {} }), false, false],
    ])('with %s tells why it was refused', (_name, given, isKeptOut, isInvalid) => {
        expect(data.keptOut(given)).toBe(isKeptOut);
        expect(data.wasInvalid(given)).toBe(isInvalid);
    });

    test('lists its problems without the messages', () => {
        expect(data.problems(answer(200, null, error('A'), error()))).toEqual([
            'A',
            'an error without a code',
        ]);
        expect(data.problems(answer(500, undefined))).toEqual(['status 500']);
        expect(data.problems(answer(200, { media: null }))).toEqual([]);
    });
});
