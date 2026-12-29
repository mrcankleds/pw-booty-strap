// Who may do what with the endpoints of an API, as `permissions` in `test-data.ts` says it.

import type { IIdentity } from '../../../auth/types.ts';
import { isRecord, isUnknownArray } from '../../../lib/values/index.ts';
import { refusalStatuses } from '../../../lib/settings/index.ts';

/** The ending of a name that limits somebody to the records that they created. */
const OWN = ':own';

/**
 * Lists the statuses that refuse somebody.
 *
 * @param slug - The API's slug.
 * @param isKnown - Whether the API knows who they are.
 * @param isHidden - Whether the API may say that what they ask for does not exist.
 * @returns The statuses, each once.
 */
function refusalsOf(slug: string, isKnown: boolean, isHidden: boolean): readonly number[] {
    const { noSignIn = [401], unknownId = [404] } = refusalStatuses(slug);
    return [...new Set([...(isKnown ? [] : noSignIn), 403, ...(isHidden ? unknownId : [])])];
}

/**
 * What the generated tests know about the identities of a project.
 *
 * @typeParam TName - Their names.
 *
 * @public
 */
export interface ITestIdentities<TName extends string = string> {
    /** The identities by name. */
    readonly identities: Readonly<Record<TName, IIdentity>>;
    /** The options of `defineIdentities`. */
    readonly options: {
        /** Who API calls run as by default. */
        readonly defaultApiIdentity?: string | undefined;
    };
}

/**
 * Somebody who tries something in a permission test.
 *
 * @typeParam TName - The names of the project's identities.
 *
 * @public
 */
export interface IPerson<TName extends string = string> {
    /** Their name, as an identity. */
    readonly name: TName;
    /** Their name for the title of a test, such as `shopper (their own)`. */
    readonly title: string;
    /** Whether they try it with a record that they created. */
    readonly isOwner: boolean;
    /** What to send their requests with: as nobody when they cannot sign in to the API. */
    readonly options: {
        /** Whether to send no credentials. */
        readonly anonymous?: true;
    };
    /** The statuses that refuse them. */
    readonly refusals: readonly number[];
    /** What those statuses mean, for a test that fails. */
    readonly hint: string;
}

/**
 * The clients that a permission test chooses from.
 *
 * @typeParam TApi - The typed clients.
 * @typeParam TName - The names of the project's identities.
 *
 * @public
 */
export interface IPermissionFixtures<TApi, TName extends string = string> {
    /** The clients of the default API identity. */
    readonly api: TApi;
    /** Gives the clients of somebody else. */
    readonly apiAs: (name: TName) => TApi;
}

/**
 * Reads the names in one setting.
 *
 * @param setting - The list of names.
 * @returns The names of those who may do it with every record, and with their own.
 */
function namesIn(setting: unknown): {
    readonly full: ReadonlySet<string>;
    readonly own: ReadonlySet<string>;
} {
    const entries = isUnknownArray(setting) ? setting.map(String) : [];
    const full = new Set(entries.filter((entry) => !entry.endsWith(OWN)));
    const own = entries.filter((entry) => entry.endsWith(OWN)).map((e) => e.slice(0, -OWN.length));
    return { full, own: new Set(own.filter((name) => !full.has(name))) };
}

/**
 * Decides who the permission tests of one API run as, and what has to happen.
 *
 * @typeParam TName - The names of the project's identities.
 *
 * @internal
 */
export class Permissions<TName extends string> {
    /** The API's slug. */
    readonly #slug: string;
    /** The `permissions` of each endpoint. */
    readonly #given: ReadonlyMap<string, Readonly<Record<string, unknown>>>;
    /** The project's identities. */
    readonly #identities: ITestIdentities<TName> | undefined;
    /** The names that the API's permissions mention, which it therefore has to know. */
    readonly #known: ReadonlySet<string>;

    /**
     * Reads the permissions of an API.
     *
     * @param slug - The API's slug.
     * @param given - `TEST_DATA` from `test-data.ts`.
     * @param identities - The project's identities, if it has any.
     */
    public constructor(
        slug: string,
        given: Readonly<Record<string, unknown>>,
        identities: ITestIdentities<TName> | undefined,
    ) {
        this.#slug = slug;
        this.#identities = identities;
        this.#given = new Map(
            Object.entries(given).flatMap(([endpoint, data]) => {
                const permissions = isRecord(data) ? data['permissions'] : undefined;
                return isRecord(permissions) ? [[endpoint, permissions]] : [];
            }),
        );
        this.#known = new Set(
            [...this.#given.values()].flatMap(Object.values).flatMap((setting) => {
                const { full, own } = namesIn(setting);
                return [...full, ...own];
            }),
        );
    }

    /**
     * Lists who has to be allowed to do something. The default API identity is left out, because the
     * CRUD tests already run as it.
     *
     * @param endpoint - The endpoint's path.
     * @param action - The action.
     * @returns The people, or none when the action has no setting.
     */
    public allowed(endpoint: string, action: string): readonly IPerson<TName>[] {
        const { full, own } = this.#namesFor(endpoint, action);
        const isList = action === 'list';
        return this.#others(({ name }) => full.has(name) || own.has(name)).map(
            ([name, identity]) => {
                const isOwner = !isList && own.has(name);
                return this.#person(
                    name,
                    identity,
                    isOwner ? 'their own' : undefined,
                    endpoint,
                    action,
                );
            },
        );
    }

    /**
     * Lists who has to be refused: everybody whom the setting does not name, and for one record
     * also those who may only use their own.
     *
     * @param endpoint - The endpoint's path.
     * @param action - The action.
     * @returns The people, or none when the action has no setting.
     */
    public refused(endpoint: string, action: string): readonly IPerson<TName>[] {
        const permissions = this.#given.get(endpoint);
        if (permissions?.[action] === undefined) {
            return [];
        }
        const { full, own } = this.#namesFor(endpoint, action);
        const strangers = this.#everybody().filter(([name]) => !full.has(name) && !own.has(name));
        const owners = action === 'list' ? [] : this.#others(({ name }) => own.has(name));
        return [
            ...strangers.map(([name, identity]) =>
                this.#person(name, identity, undefined, endpoint, action),
            ),
            ...owners.map(([name, identity]) =>
                this.#person(name, identity, "somebody else's", endpoint, action),
            ),
        ];
    }

    /**
     * Lists who may see a list, but only their own records in it.
     *
     * @param endpoint - The endpoint's path.
     * @returns The people.
     */
    public limited(endpoint: string): readonly IPerson<TName>[] {
        const { own } = this.#namesFor(endpoint, 'list');
        return this.#others(({ name }) => own.has(name)).map(([name, identity]) =>
            this.#person(name, identity, undefined, endpoint, 'list'),
        );
    }

    /**
     * Whether somebody can have a record of their own.
     *
     * @param endpoint - The endpoint's path.
     * @param name - The name of the identity.
     * @returns `false` when the setting of `post` leaves them out.
     */
    public mayCreate(endpoint: string, name: string): boolean {
        const setting = this.#given.get(endpoint)?.['post'];
        return setting === undefined || namesIn(setting).full.has(name);
    }

    /**
     * Reads who may do something.
     *
     * @param endpoint - The endpoint's path.
     * @param action - The action.
     * @returns The names.
     */
    #namesFor(endpoint: string, action: string): ReturnType<typeof namesIn> {
        return namesIn(this.#given.get(endpoint)?.[action]);
    }

    /**
     * Lists every identity.
     *
     * @returns Each name with its identity.
     */
    #everybody(): readonly (readonly [name: TName, identity: IIdentity])[] {
        const { identities } = this.#identities ?? {};
        // `Object.entries` widens the keys to `string`. These are the names that it was given.
        return identities === undefined
            ? []
            : (Object.entries<IIdentity>(identities) as [TName, IIdentity][]);
    }

    /**
     * Lists the identities that match, without the default API identity. That one creates the
     * records, and the CRUD tests show what it may do.
     *
     * @param matches - Whether one belongs in the list.
     * @returns Each name with its identity.
     */
    #others(
        matches: (candidate: { readonly name: string }) => boolean,
    ): readonly (readonly [name: TName, identity: IIdentity])[] {
        const standard = this.#identities?.options.defaultApiIdentity;
        return this.#everybody().filter(([name]) => name !== standard && matches({ name }));
    }

    /**
     * Whether somebody has anything to show the API.
     *
     * @param identity - The identity.
     * @returns `true` with a token for this API or a saved login.
     */
    #canSignIn(identity: IIdentity): boolean {
        const { credentials = {}, storageState, token } = identity;
        return (
            token !== undefined ||
            storageState !== undefined ||
            Object.hasOwn(credentials, this.#slug)
        );
    }

    /**
     * Describes somebody.
     *
     * @param name - The name.
     * @param identity - The identity.
     * @param whose - Whose record they use, when that matters.
     * @param endpoint - The endpoint's path.
     * @param action - What they try.
     * @returns The person.
     */
    #person(
        name: TName,
        identity: IIdentity,
        whose: string | undefined,
        endpoint: string,
        action: string,
    ): IPerson<TName> {
        const canSignIn = this.#canSignIn(identity);
        const isKnown = canSignIn && this.#known.has(name);
        // Many APIs do not tell that something exists to those who may not see it.
        const isHidden = endpoint.includes('{') || (action !== 'list' && action !== 'post');
        const refusals = refusalsOf(this.#slug, isKnown, isHidden);
        const meaning = isKnown
            ? ' A 401 means that the API does not know who they are, so their sign-in did not work.'
            : '';
        return {
            name,
            title: whose === undefined ? name : `${name} (${whose})`,
            isOwner: whose === 'their own',
            options: canSignIn ? {} : { anonymous: true },
            refusals,
            hint: `${name} should be refused with ${refusals.join(' or ')}.${meaning}`,
        };
    }
}
