// Compile-time tests for the typed client of a GraphQL API: `bun run typecheck` fails if any
// `@ts-expect-error` below stops being an error. Nothing here runs.

import type {
    IGraphqlDefinition,
    IGraphqlTestData,
    TApiClientOf,
    TApiFixture,
} from 'pw-booty-strap/api';
import { BasePage } from 'pw-booty-strap/pom';

/** The types of a small schema, as `generate-api` writes them. */
interface ITypes {
    readonly Query: {
        name: 'Query';
        fields: {
            version: { type: string };
            orders: { type: ITypes['Order'][]; args: { status?: 'OPEN' | 'SENT' | null } };
            order: { type: ITypes['Order'] | null; args: { id: string } };
            me: { type: ITypes['User'] | null };
            search: { type: ITypes['Found'][]; args: { text: string } };
            media: { type: ITypes['Media'] | null; args: { id: string } };
            page: { type: ITypes['Page']; args: { after?: string | null } };
        };
    };
    readonly Mutation: {
        name: 'Mutation';
        fields: { cancelOrder: { type: boolean; args: { id: string } } };
    };
    readonly User: {
        name: 'User';
        fields: {
            name: { type: string };
            friends: { type: ITypes['User'][]; args: { first: number } };
        };
    };
    readonly Order: {
        name: 'Order';
        fields: {
            id: { type: string };
            note: { type: string | null };
            total: { type: number; args: { currency?: string | null } };
            items: { type: ITypes['Item'][] };
        };
    };
    readonly Item: { name: 'Item'; fields: { name: { type: string } } };
    readonly Book: {
        name: 'Book';
        fields: { id: { type: string }; length: { type: number } };
    };
    readonly Film: {
        name: 'Film';
        fields: { id: { type: string }; length: { type: string } };
    };
    readonly Found: {
        name: 'Book' | 'Film';
        fields: object;
        possible: { Book: ITypes['Book']; Film: ITypes['Film'] };
    };
    readonly Media: {
        name: 'Book' | 'Film';
        fields: { id: { type: string } };
        possible: { Book: ITypes['Book']; Film: ITypes['Film'] };
    };
    readonly Page: {
        name: 'Page';
        fields: { nodes: { type: ITypes['Order'][] | null }; next: { type: string | null } };
    };
}

/** Where the schema starts. */
interface ISchema {
    readonly query: ITypes['Query'];
    readonly mutation: ITypes['Mutation'];
}

/** The definition that `generate-api` would write. */
type TShopApi = IGraphqlDefinition<'shop', ISchema>;
declare const SHOP: TApiClientOf<TShopApi>;
declare const READ_ONLY: TApiClientOf<IGraphqlDefinition<'readOnly', Pick<ISchema, 'query'>>>;
declare const APIS: TApiFixture<{ readonly shop: TShopApi }>;

/** Whether two types take each other's values. */
type TSame<TOne, TOther> = [TOne] extends [TOther]
    ? [TOther] extends [TOne]
        ? unknown
        : never
    : never;

/** Compiles only for a value of exactly the wanted type. */
declare function exactly<TWanted>(): <TGiven>(value: TGiven & TSame<TGiven, TWanted>) => void;

/** An answer has just the fields that were asked for. */
export async function answers(): Promise<void> {
    const orders = await SHOP.query.orders(
        { status: 'OPEN' },
        { id: true, note: true, total: { $: { currency: 'EUR' } }, items: { name: true } },
    );
    exactly<{ id: string; note: string | null; total: number; items: { name: string }[] }[]>()(
        orders,
    );

    const version = await SHOP.query.version();
    exactly<string>()(version);

    const me = await SHOP.query.me({ friends: { $: { first: 2 }, name: true } });
    exactly<{ friends: { name: string }[] } | null>()(me);

    const page = await SHOP.query.page({}, { nodes: { id: true }, next: true });
    exactly<{ nodes: { id: string }[] | null; next: string | null }>()(page);

    const isCancelled = await APIS.shop.mutation.cancelOrder({ id: '1' });
    exactly<boolean>()(isCancelled);

    const answer = await SHOP.send('{ version }', { variables: { a: 1 }, anonymous: true });
    exactly<number>()(answer.status);
}

/** `__typename` tells the members of a union or an interface apart. */
export async function members(): Promise<(number | string)[]> {
    const found = await SHOP.query.search(
        { text: 'a' },
        { $on: { Book: { length: true }, Film: { length: true } } },
    );
    const lengths = found.map((item) =>
        item.__typename === 'Book' ? item.length.toFixed() : item.length.trim(),
    );
    const media = await SHOP.query.media(
        { id: '1' },
        { id: true, $on: { Book: { length: true } } },
    );
    return media?.__typename === 'Book'
        ? [media.length, ...lengths]
        : [media?.id ?? '', ...lengths];
}

/** Every mistake that a schema can tell is found. */
export async function mistakes(): Promise<void> {
    // @ts-expect-error -- orders have no nmae
    await SHOP.query.orders({}, { id: true, nmae: true });
    // @ts-expect-error -- nor have their items
    await SHOP.query.orders({}, { items: { name: true, nmae: true } });
    // @ts-expect-error -- items have fields of their own
    await SHOP.query.orders({}, { items: true });
    // @ts-expect-error -- no such status
    await SHOP.query.orders({ status: 'LOST' }, { id: true });
    // @ts-expect-error -- an order needs its id
    await SHOP.query.order({}, { id: true });
    // @ts-expect-error -- an order has fields to choose from
    await SHOP.query.order({ id: '1' });
    // @ts-expect-error -- friends need `first`
    await SHOP.query.me({ friends: { name: true } });
    // @ts-expect-error -- a total takes a currency
    await SHOP.query.orders({}, { total: { $: { curency: 'EUR' } } });
    // @ts-expect-error -- nothing that is found is a Song
    await SHOP.query.search({ text: 'a' }, { $on: { Song: { length: true } } });
    // @ts-expect-error -- a version has no fields
    await SHOP.query.version({ major: true });
    // @ts-expect-error -- no such query
    const missing: unknown = SHOP.query.oders;
    // @ts-expect-error -- the schema has no mutations
    await READ_ONLY.mutation.cancelOrder({ id: '1' });

    String(missing);

    const [order] = await SHOP.query.orders({}, { id: true });
    // @ts-expect-error -- the note was not asked for
    String(order?.note);
}

/** `raw` takes values that the schema refuses, for the names it has. */
export async function refusals(): Promise<void> {
    await SHOP.query.order.raw({ id: { wrong: true } }, { id: true }, { anonymous: true });
    await SHOP.query.order.raw({}, { id: true });
    // @ts-expect-error -- no such argument
    await SHOP.query.order.raw({ di: 1 }, { id: true });
}

/** A page object can use a GraphQL API too. */
export class OrdersPage extends BasePage<{ api: TShopApi }> {
    public readonly path = '/orders';

    public async firstId(): Promise<string | undefined> {
        return (await this.api.query.orders({}, { id: true }))[0]?.id;
    }
}

/** The values of generated tests are checked against the schema. */
export const TEST_DATA: IGraphqlTestData<TShopApi> = {
    query: { order: { args: { id: '1' } }, orders: { args: async () => Promise.resolve({}) } },
    mutation: { cancelOrder: { undo: false, allowPermanent: true } },
};

/** Mistakes in them are found. */
export const WRONG_TEST_DATA: IGraphqlTestData<TShopApi> = {
    // @ts-expect-error -- an id is a text
    query: { order: { args: { id: 1 } } },
    // @ts-expect-error -- no such mutation
    mutation: { cancelOder: { undo: false } },
};
