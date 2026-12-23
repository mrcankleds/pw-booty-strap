// Reference fixture for the 5d emitter: a hand-written copy of what `generate-api` emits for a
// small "users" API. Section 1 stands in for hey-api's `generated/` folder; sections 2 and 3 are
// exactly the shape of the emitted `tests/api/users/index.ts` and `tests/api/index.ts`, including
// the "pw-booty-strap/api" import.

import * as z from 'zod';
import type { IApiDefinition, TApiAuth, TCrudShapes } from 'pw-booty-strap/api';

// --- 1. Stand-in for generated/{types,zod,sdk}.gen.ts (hey-api 0.99.0 shapes) ---------------

/* eslint-disable @typescript-eslint/consistent-type-definitions -- hey-api emits type aliases */
type TUser = { id: number; name: string; email?: string | null };
type TNewUser = { name: string; email?: string };

type TListUsersRequest = {
    body?: never;
    path?: never;
    query?: { name?: string; sort?: string };
    url: '/users';
};
type TListUsersResponse = TUser[];
type TGetUserByIdRequest = {
    body?: never;
    path: { id: number };
    query?: never;
    url: '/users/{id}';
};
type TGetUserByIdResponse = TUser;
type TCreateUserRequest = { body: TNewUser; path?: never; query?: never; url: '/users' };
type TCreateUserResponse = TUser;
type TPatchUserRequest = {
    body: TNewUser;
    path: { id: number };
    query?: never;
    url: '/users/{id}';
};
type TPatchUserResponse = TUser;

/* eslint-enable @typescript-eslint/consistent-type-definitions */

const Z_USER = z.object({ id: z.int(), name: z.string(), email: z.email().nullish() });

/** hey-api's SDK functions are generic in `ThrowOnError`; mimic that so assignability is real. */
type THeyApiFunction<TRequest, TResponse> = <TThrowOnError extends boolean = false>(
    options: Omit<TRequest, 'url'> & { throwOnError?: TThrowOnError },
) => Promise<{ data: TResponse; request: Request; response: Response }>;

declare const SDK: {
    listUsers: THeyApiFunction<TListUsersRequest, TListUsersResponse>;
    getUserById: THeyApiFunction<TGetUserByIdRequest, TGetUserByIdResponse>;
    createUser: THeyApiFunction<TCreateUserRequest, TCreateUserResponse>;
    patchUser: THeyApiFunction<TPatchUserRequest, TPatchUserResponse>;
};

// --- 2. tests/api/users/index.ts (emitted; regenerated on every run) -----------------------

/** Every operation of the users API: inputs, successful response and security schemes. */
export interface IUsersOperations {
    listUsers: { request: TListUsersRequest; response: TListUsersResponse; security: never };
    getUserById: { request: TGetUserByIdRequest; response: TGetUserByIdResponse; security: never };
    createUser: {
        request: TCreateUserRequest;
        response: TCreateUserResponse;
        security: 'ApiKeyAuth';
    };
    patchUser: { request: TPatchUserRequest; response: TPatchUserResponse; security: 'BearerAuth' };
}

/** Request bodies of the User resource, by CRUD operation. */
type TUserRequests = TCrudShapes<
    { create: TCreateUserRequest['body']; update: TPatchUserRequest['body'] },
    'create'
>;

/** Response bodies of the User resource, by CRUD operation. */
type TUserResponses = TCrudShapes<
    {
        create: TCreateUserResponse;
        read: TGetUserByIdResponse;
        list: TListUsersResponse;
        update: TPatchUserResponse;
    },
    'read'
>;

/** A User request body for one CRUD operation; `partial` is a deep-partial `create`. */
export type TUserRequest<TOperation extends keyof TUserRequests> = TUserRequests[TOperation];

/** A User response body for one CRUD operation; `partial` is a deep-partial `read`. */
export type TUserResponse<TOperation extends keyof TUserResponses> = TUserResponses[TOperation];

/** Credentials, from the user-editable `auth.ts` that the generator creates once. */
const AUTH: TApiAuth<'ApiKeyAuth' | 'BearerAuth'> = {
    ApiKeyAuth: () => process.env['USERS_API_KEY'] ?? '',
    BearerAuth: () => process.env['USERS_API_TOKEN'] ?? '',
};

/** The users API's endpoints: the operation behind each HTTP method. */
const ENDPOINTS = {
    '/users': {
        methods: {
            get: { collection: 'listUsers', item: 'getUserById' },
            post: { collection: 'createUser' },
            patch: { item: 'patchUser' },
        },
        list: { query: ['name'] },
    },
} as const;

/** The users API: pass it to a page as `{ api: USERS_API }`, or use the slug `'users'`. */
export const USERS_API: IApiDefinition<'users', IUsersOperations, typeof ENDPOINTS, 'auto'> = {
    slug: 'users',
    baseUrl: 'http://127.0.0.1:3000',
    sdk: SDK,
    operations: {
        listUsers: { method: 'GET', path: '/users', security: [], response: z.array(Z_USER) },
        getUserById: { method: 'GET', path: '/users/{id}', security: [], response: Z_USER },
        createUser: {
            method: 'POST',
            path: '/users',
            security: [['ApiKeyAuth']],
            hasBody: true,
            response: Z_USER,
        },
        patchUser: {
            method: 'PATCH',
            path: '/users/{id}',
            security: [['BearerAuth']],
            hasBody: true,
            response: Z_USER,
        },
    },
    endpoints: ENDPOINTS,
    filter: 'auto',
    auth: AUTH,
};

// --- 3. tests/api/index.ts (emitted registry) ---------------------------------------------

declare module 'pw-booty-strap/api' {
    /** Registers every generated API by slug. */
    interface IApiRegistry {
        users: typeof USERS_API;
    }
}
