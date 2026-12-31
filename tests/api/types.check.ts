// Compile-time tests for the typed API surface: `bun run typecheck` fails if any
// `@ts-expect-error` below stops being an error. Nothing here runs.

import type { Page } from '@playwright/test';
import type {
    IApiClientOptions,
    IApiDefinition,
    IApiFixtures,
    TApiClientOf,
    TApiFixture,
    TMockOperation,
} from 'pw-booty-strap/api';
import { BasePage, definePage } from 'pw-booty-strap/pom';
import {
    type IUsersOperations,
    type TUserRequest,
    type TUserResponse,
    USERS_API,
} from './fixtures/users-wrapper.ts';

declare const PAGE: Page;
declare const mockOperation: TMockOperation;
declare const APIS: TApiFixture<{ readonly users: typeof USERS_API }>;

/** An API with an operation that only streams, and one that can also answer at once. */
interface IStreaming {
    readonly watch: {
        readonly request: { readonly url: '/prices' };
        readonly response: unknown;
        readonly security: never;
        readonly stream: { readonly item: { readonly price: number }; readonly isOnly: true };
    };
    readonly ask: {
        readonly request: { readonly url: '/questions'; readonly body: { readonly text: string } };
        readonly response: string;
        readonly security: never;
        readonly stream: { readonly item: string; readonly isOnly: false };
    };
}
declare const STREAMING: TApiClientOf<IApiDefinition<'streaming', IStreaming>>;

/** Reads streams of both kinds. */
export async function readStreams(): Promise<readonly [number, string]> {
    const [first] = await STREAMING.watch.stream().take(1);
    const { data } = await STREAMING.ask({ body: { text: 'Why?' } });
    const last = await STREAMING.ask
        .stream({ body: { text: 'Why?' } })
        .find((event) => event.data === 'x');
    // @ts-expect-error -- an answer that may never end has no plain call
    await STREAMING.watch();
    // @ts-expect-error -- the stream of a POST needs its body too
    STREAMING.ask.stream();
    return [first?.data.price ?? 0, data + last.data];
}

/** A page typed by slug. */
class UsersBySlug extends BasePage<{ api: 'users' }> {
    public readonly path = '/users';

    public async create(): Promise<TUserResponse<'create'>> {
        const { data } = await this.api.createUser({ body: { name: 'Ada' } });
        return data;
    }

    public async list(): Promise<TUserResponse<'list'>> {
        // Every input of listUsers is optional, so the options may be left out.
        return (await this.api.listUsers()).data;
    }

    public async misuse(): Promise<void> {
        // @ts-expect-error -- createUser needs a body
        await this.api.createUser({});
        // @ts-expect-error -- name must be a string
        await this.api.createUser({ body: { name: 1 } });
        // @ts-expect-error -- getUserById needs its path parameters
        await this.api.getUserById();
        // @ts-expect-error -- url is fixed by the operation
        await this.api.listUsers({ url: '/other' });
    }
}

/** A page typed by definition. */
class UsersByDefinition extends BasePage<{ api: typeof USERS_API }> {
    public readonly path = '/users';

    public async read(id: number): Promise<string> {
        return (await this.api.getUserById({ path: { id } })).data.name;
    }
}

/** A page with an untyped API keeps the ApiClient. */
class Untyped extends BasePage<{ apiUrl: string }> {
    public readonly path = '/';

    public get base(): string {
        return this.api.baseUrl;
    }
}

/** A page with neither has no usable api. */
class Plain extends BasePage {
    public readonly path = '/';

    public tryApi(): unknown {
        // @ts-expect-error -- the api of a page without api or apiUrl is unknown
        return this.api.baseUrl;
    }
}

/** An unknown slug is rejected. */
// @ts-expect-error -- "billing" is not a registered slug
class UnknownSlug extends BasePage<{ api: 'billing' }> {
    public readonly path = '/';
}

/** A defined page with an endpoint gets just the methods that the schema declares for it. */
class DefinedUsers extends definePage({ path: '/admin/users', api: 'users', endpoint: '/users' }) {
    public async createAndRead(): Promise<string> {
        const created = await this.api.post({ name: 'Ada' });
        const all: TUserResponse<'list'> = await this.api.get();
        const matching: TUserResponse<'list'> = await this.api.filterBy({ name: 'Ada', id: 1 });
        await this.api.patch(created.id, { name: 'Grace' });
        return (await this.api.get(created.id)).name + String(all.length + matching.length);
    }

    public async misuse(): Promise<unknown[]> {
        // @ts-expect-error -- post needs a body
        await this.api.post();
        // @ts-expect-error -- the id is a number
        await this.api.get('1');
        // @ts-expect-error -- patch needs an id before the body
        await this.api.patch({ name: 'Ada' });
        // @ts-expect-error -- users have no age
        await this.api.filterBy({ age: 1 });
        // @ts-expect-error -- name is a string
        await this.api.filterBy({ name: 1 });
        // @ts-expect-error -- sort is a query parameter, not a field of a user
        await this.api.filterBy({ sort: 'name' });
        // @ts-expect-error -- the schema declares no DELETE for users
        const remove: unknown = this.api.delete;
        // @ts-expect-error -- operations belong to the whole API, not to an endpoint
        const operation: unknown = this.api.createUser;
        return [remove, operation];
    }
}

/** A page's filter mode decides what filterBy accepts. */
class QueriedUsers extends definePage({
    path: '/admin/users',
    api: 'users',
    endpoint: '/users',
    filter: 'query',
}) {
    public async sorted(): Promise<TUserResponse<'list'>> {
        // @ts-expect-error -- id is a field, but not a query parameter
        await this.api.filterBy({ id: 1 });
        return this.api.filterBy({ sort: 'name' });
    }
}

/** A hand-written page can name an endpoint too. */
class EndpointPage extends BasePage<{ api: 'users'; endpoint: '/users' }> {
    public readonly path = '/users';

    public async first(): Promise<string | undefined> {
        return (await this.api.get())[0]?.name;
    }
}

/** The path of an item gives a page only the methods that work on one item. */
class UserPage extends definePage({ path: '/users/1', api: 'users', endpoint: '/users/{id}' }) {
    public async name(): Promise<string> {
        return (await this.api.get(1)).name;
    }
}

/** Creating a user belongs to `/users`, not to one user. */
const USER_PAGE_HAS_POST: 'post' extends keyof UserPage['api'] ? true : false = false;

const BAD_PAGES = [
    // @ts-expect-error -- the parameter has another name
    definePage({ path: '/', api: 'users', endpoint: '/users/{userId}' }),
    // @ts-expect-error -- not an endpoint of the users API
    definePage({ path: '/', api: 'users', endpoint: '/orders' }),
    // @ts-expect-error -- an endpoint needs an api
    definePage({ path: '/', endpoint: '/users' }),
    // @ts-expect-error -- a filter mode needs an endpoint
    definePage({ path: '/', api: 'users', filter: 'local' }),
    // @ts-expect-error -- not a filter mode
    definePage({ path: '/', api: 'users', endpoint: '/users', filter: 'remote' }),
];
const BY_DEFINITION_PAGE = definePage({ path: '/', api: USERS_API, endpoint: '/users' });

// Request and response aliases by CRUD operation.
const PARTIAL: TUserRequest<'partial'> = {};
const NESTED_PARTIAL: TUserResponse<'partial'> = { name: 'Ada' };
// @ts-expect-error -- create needs a name
const MISSING: TUserRequest<'create'> = {};
// @ts-expect-error -- name must be a string
const WRONG: TUserRequest<'create'> = { name: 1 };
// @ts-expect-error -- the users API has no request body for read
type TNoReadBody = TUserRequest<'read'>;

// The auth block is required whenever an operation needs a scheme.
// @ts-expect-error -- auth is missing
const NO_AUTH: IApiDefinition<'users', IUsersOperations> = {
    slug: 'users',
    baseUrl: USERS_API.baseUrl,
    sdk: USERS_API.sdk,
    operations: USERS_API.operations,
};
const PARTIAL_AUTH: IApiDefinition<'users', IUsersOperations> = {
    ...USERS_API,
    // @ts-expect-error -- BearerAuth is missing
    auth: { ApiKeyAuth: () => 'key' },
};

// A typed client is the same through the slug and the definition.
const BY_DEFINITION: TApiClientOf<typeof USERS_API> = new UsersBySlug(PAGE, { api: 'users' }).api;

// Mocks are typed by the operation's response.
const MOCKS = [
    mockOperation('users', 'getUserById', { id: 1, name: 'Ada' }, { status: 200 }),
    mockOperation(USERS_API, 'listUsers', []),
    mockOperation('users', 'getUserById', { name: 'Ada' }),
    mockOperation('users', 'listUsers', [{}, { name: 'Ada' }]),
    mockOperation('users', 'getUserById'),
    // @ts-expect-error -- the id is a number
    mockOperation('users', 'getUserById', { id: '1' }),
    // @ts-expect-error -- the field is called "name"
    mockOperation('users', 'getUserById', { nme: 'Ada' }),
    // @ts-expect-error -- not an operation of the users API
    mockOperation('users', 'deleteEverything', {}),
    // @ts-expect-error -- not a registered slug
    mockOperation('billing', 'getUserById', {}),
];

// A mock says what it serves, with the fields that were left out.
const MOCKED: Promise<TUserResponse<'read'>> = mockOperation('users', 'getUserById');

// The api fixture has one typed client per registered slug.
const CREATED = APIS.users.createUser({ body: { name: 'Ada' } });
const LISTED = APIS.users.listUsers();
const SAME_CLIENT: TApiClientOf<'users'> = APIS.users;
const ENDPOINT_LIST: Promise<TUserResponse<'list'>> = APIS.users.endpoint('/users').get();
const ENDPOINT_QUERY = APIS.users
    .endpoint('/users', { filter: 'query' })
    .filterBy({ sort: 'name' }, { signal: AbortSignal.timeout(1000) });
const USERS = APIS.users.endpoint('/users');
const USER = APIS.users.endpoint('/users/{id}');
const WITH_RESPONSE: Promise<{ data: TUserResponse<'read'>; response: Response }> =
    USERS.get.withResponse(1);
const LIST_WITH_RESPONSE: Promise<{ data: TUserResponse<'list'>; response: Response }> =
    USERS.get.withResponse({ query: { sort: 'name' } });
const ITEM: Promise<TUserResponse<'read'>> = USER.get(1);
const RAW: Promise<{ status: number; headers: Headers; body: unknown }>[] = [
    USERS.get.raw('not a number', { anonymous: true }),
    USERS.get.raw({ query: { sort: 1, unknown: true } }),
    USERS.post.raw({ nme: 1 }, { headers: { 'x-any': 'thing' } }),
    USERS.post.raw(),
    USER.patch.raw('x', null, { signal: AbortSignal.timeout(1000) }),
];
const ENDPOINT_MISUSE = [
    // Each error must be on the line of the mistake, not on the call or its first argument.
    USERS.get({
        query: {
            // @ts-expect-error -- the parameter is called "sort"
            srt: 'name',
        },
    }),
    USERS.get.withResponse({
        query: {
            // @ts-expect-error -- the parameter is called "sort"
            srt: 'name',
        },
    }),
    USERS.get.raw({
        // @ts-expect-error -- the option is called "anonymous"
        anonymus: true,
    }),
    // @ts-expect-error -- withResponse checks its input as the plain call does
    USERS.post.withResponse({ name: 1 }),
    // @ts-expect-error -- raw needs the identifier of a method that only works on an item
    USERS.patch.raw(),
    // @ts-expect-error -- the id is a number
    USER.get('1'),
    // @ts-expect-error -- the path of an item does not list
    USER.get(),
    // @ts-expect-error -- users are created on the endpoint, not on an item
    USER.post,
    // @ts-expect-error -- filterBy lists, so an item does not have it
    USER.filterBy,
    // @ts-expect-error -- the parameter is called "id" in the schema
    APIS.users.endpoint('/users/{userId}'),
];
const MISUSE = [
    // @ts-expect-error -- createUser needs a body
    APIS.users.createUser(),
    // @ts-expect-error -- "billing" is not a registered slug
    APIS.billing,
    // @ts-expect-error -- not an endpoint of the users API
    APIS.users.endpoint('/orders'),
];

export const CHECKED = [
    CREATED,
    LISTED,
    MOCKED,
    SAME_CLIENT,
    ENDPOINT_LIST,
    ENDPOINT_QUERY,
    BAD_PAGES,
    BY_DEFINITION_PAGE,
    WITH_RESPONSE,
    LIST_WITH_RESPONSE,
    ITEM,
    RAW,
    ENDPOINT_MISUSE,
    MISUSE,
    DefinedUsers,
    QueriedUsers,
    EndpointPage,
    UserPage,
    USER_PAGE_HAS_POST,
    UsersByDefinition,
    Untyped,
    Plain,
    UnknownSlug,
    PARTIAL,
    NESTED_PARTIAL,
    MISSING,
    WRONG,
    NO_AUTH,
    PARTIAL_AUTH,
    BY_DEFINITION,
    MOCKS,
] as const;
declare const FIXTURES: IApiFixtures<{ readonly users: typeof USERS_API }>;
const VALID_OVERRIDE: IApiFixtures<{ readonly users: typeof USERS_API }>['apiBaseUrls'] = {
    users: 'https://intended.example',
};
const TYPO_OVERRIDE: IApiFixtures<{ readonly users: typeof USERS_API }>['apiBaseUrls'] = {
    // @ts-expect-error -- "usres" is not a slug of the registry
    usres: 'https://intended.example',
};
/** The settings that only this package's fixtures pass to a client are not offered to users. */
const INTERNAL_OPTIONS: readonly IApiClientOptions[] = [
    // @ts-expect-error -- observer is internal
    { observer: undefined },
    // @ts-expect-error -- hasSavedLogin is internal
    { hasSavedLogin: true },
];
export { FIXTURES, INTERNAL_OPTIONS, TYPO_OVERRIDE, VALID_OVERRIDE };
export type { TNoReadBody };
