// Creates the typed clients of a test, so that `api`, `apiAs` and pages call the APIs alike.

import { identitySides, type IIdentitySides } from '../../auth/runtime/identity-sides.ts';
import type {
    IIdentities,
    IIdentityChoice,
    IIdentityHandle,
    IIdentityManager,
} from '../../auth/types.ts';
import { openClient, type IInternalClientOptions, type TRequestSource } from '../client/index.ts';
import { observerOf, type ICleanUpSession } from './clean-up/index.ts';
import {
    withBaseUrls,
    type TApiDefinitions,
    type TApiFixture,
    type TBaseUrlOverrides,
} from './page-registry.ts';

/**
 * Knows the APIs and identities of a generated `test`, and creates clients for them.
 *
 * @typeParam TRegistry - The generated registry.
 */
export class ApiTestClients<TRegistry extends TApiDefinitions> {
    /** Every generated API by slug. */
    readonly #registry: TRegistry;
    /** Who tests can run as. */
    readonly #declared: IIdentities;
    /** What every client does with a `401` and with an error's body. */
    readonly #settings: Pick<IInternalClientOptions, 'includeErrorBody' | 'retryOnUnauthorized'>;

    /**
     * Remembers what the clients share.
     *
     * @param registry - Every generated API by slug.
     * @param declared - Who tests can run as.
     * @param settings - The `401` retry switch and the error body switch.
     */
    public constructor(
        registry: TRegistry,
        declared: IIdentities,
        settings: Pick<IInternalClientOptions, 'includeErrorBody' | 'retryOnUnauthorized'>,
    ) {
        this.#registry = registry;
        this.#declared = declared;
        this.#settings = settings;
    }

    /**
     * Works out who a test runs as.
     *
     * @param identity - The test's `identity` option.
     * @returns The names for API calls and for the browser, with the defaults applied.
     */
    public sidesOf(identity: IIdentityChoice): IIdentitySides {
        return identitySides(identity, this.#declared.options);
    }

    /**
     * Finds who a test's API calls run as.
     *
     * @param identity - The test's `identity` option.
     * @param manager - The worker's identities.
     * @returns The identity's handle, or `undefined` for nobody.
     */
    public callerOf(
        identity: IIdentityChoice,
        manager: IIdentityManager,
    ): IIdentityHandle | undefined {
        const { api } = this.sidesOf(identity);
        return api === undefined ? undefined : manager.handle(api);
    }

    /**
     * Whether an identity can sign in to a site, so that its cookies can take the place of a token.
     *
     * @param name - The identity's name, or an empty string for nobody.
     * @returns `true` when it has a `storageState`.
     */
    public hasSavedLogin(name: string): boolean {
        return this.#declared.identities[name]?.storageState !== undefined;
    }

    /**
     * Builds the options of every client in a test, so that `api`, `apiAs` and pages agree.
     *
     * @param caller - Who the clients call as, or `undefined`.
     * @param session - Records what the clients create, when clean-up is on.
     * @returns The client options.
     */
    public optionsFor(
        caller: IIdentityHandle | undefined,
        session: ICleanUpSession | undefined,
    ): IInternalClientOptions {
        const name = caller?.name ?? '';
        return {
            credentialContext: { identity: caller, forceRefresh: false },
            retryOnUnauthorized: this.#settings.retryOnUnauthorized,
            includeErrorBody: this.#settings.includeErrorBody,
            hasSavedLogin: this.hasSavedLogin(name),
            observer: observerOf(session, name),
        };
    }

    /**
     * Creates one client per registered API.
     *
     * @param requestFor - Finds what the requests to an API are sent through, by its slug.
     * @param overrides - The `apiBaseUrls` option.
     * @param caller - Who the clients call as, or `undefined`.
     * @param session - Records what the clients create, when clean-up is on.
     * @returns The typed clients.
     */
    public open(
        requestFor: (slug: string) => TRequestSource,
        overrides: TBaseUrlOverrides<TRegistry> | undefined,
        caller: IIdentityHandle | undefined,
        session: ICleanUpSession | undefined,
    ): TApiFixture<TRegistry> {
        const api = Object.fromEntries(
            Object.entries(withBaseUrls(this.#registry, overrides)).map(([slug, definition]) => [
                slug,
                openClient(definition, requestFor(slug), this.optionsFor(caller, session)),
            ]),
        );
        // `Object.fromEntries` widens the keys to `string`. Every slug of the registry gets
        // exactly one client built from its own definition, so this restores `TApiFixture`.
        return api as TApiFixture<TRegistry>;
    }
}
