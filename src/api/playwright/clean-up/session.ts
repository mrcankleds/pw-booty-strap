// One test's clean-up: what it records, who deletes it, and when. A `beforeAll` hook has a session
// of its own, whose items are deleted when the worker ends.

import { stat } from 'node:fs/promises';
import type { APIRequestContext, PlaywrightWorkerArgs, TestInfo } from '@playwright/test';
import { CLEAN_UP_ENV } from '../../../lib/settings/index.ts';
import type { IInternalClientOptions } from '../../client/index.ts';
import type { ICleanUp, IApiDefinition, TCleanUpSetting } from '../../types/index.ts';
import { newApiContext, savedLoginIfNeeded, type ILoginNeed } from '../request-context.ts';
import { CreationTracker } from './CreationTracker.ts';
import { ItemRemover } from './ItemRemover.ts';
import {
    CLEAN_UP_TIMEOUT,
    handleLeftovers,
    logOfWorker,
    removeLeftoversBeforeTests,
} from './leftovers.ts';

/** The tests that are running or have run. Hooks that run before the first one are not in it. */
const TESTS = new WeakSet<TestInfo>();

/** Set by the `clean-up` command: `list` to only list what earlier runs left, `remove` to delete it. */
const COMMAND = process.env[CLEAN_UP_ENV];

/** Whether this worker has looked for what earlier runs left behind. */
let leftoversHandled = COMMAND !== undefined;

/**
 * Remembers that a test is running, and not a `beforeAll` hook, which has no automatic fixtures.
 *
 * @param testInfo - The running test.
 */
export function markTest(testInfo: TestInfo): void {
    TESTS.add(testInfo);
}

/** What clean-up needs during one test. */
export interface ICleanUpSession {
    /** Records what the test creates. */
    readonly tracker: CreationTracker;
    /** Deletes it. */
    readonly remover: ItemRemover;
}

/** What a session takes from the test and its worker. */
export interface ISessionOptions extends ILoginNeed {
    /** Who deletes: `true` for whoever created, or the identity that the setting names. */
    readonly setting: Exclude<TCleanUpSetting, false>;
    /** The APIs by slug, with the base URLs that this test uses. */
    readonly definitions: Readonly<Record<string, IApiDefinition>>;
    /** Who tries again when whoever created an item may not delete it, if there is somebody. */
    readonly fallback: string | undefined;
    /** Whether an identity has a saved login. */
    readonly hasSavedLogin: (name: string) => boolean;
    /** The name of the test's own API identity, or an empty string for nobody. */
    readonly own: string;
    /** What the test's own API calls are sent through. */
    readonly ownRequest: APIRequestContext;
    /** Playwright, to open request contexts with. */
    readonly playwright: PlaywrightWorkerArgs['playwright'];
    /** What to do when the worker ends. */
    readonly atEnd: (() => Promise<void>)[];
    /** The request contexts of `beforeAll` hooks, which stay open until the worker ends. */
    readonly hookContexts: Map<string, Promise<APIRequestContext>>;
    /** The settings of the test that Playwright gives to every request context. */
    readonly requestSettings: Readonly<Record<string, unknown>>;
    /** The running test or hook. */
    readonly testInfo: TestInfo;
}

/**
 * Opens a request context that deletes as somebody. Hooks with the same login and settings share
 * one, because Playwright does some work for every open context before and after each test.
 *
 * @param options - What the session takes from the test.
 * @param name - The identity's name, or an empty string for nobody.
 * @returns The context.
 */
async function openFor(options: ISessionOptions, name: string): Promise<APIRequestContext> {
    // The test's own user may have signed in during the test.
    const session =
        name === options.own
            ? await options.ownRequest.storageState()
            : await savedLoginIfNeeded(options, name);
    if (TESTS.has(options.testInfo)) {
        return newApiContext(options.playwright, session);
    }
    // A login that is renewed is saved in the same file.
    const savedAt = typeof session === 'string' ? (await stat(session)).mtimeMs : undefined;
    const key = JSON.stringify([session, savedAt, options.requestSettings]);
    const context = options.hookContexts.get(key) ?? newApiContext(options.playwright, session);
    options.hookContexts.set(key, context);
    return context;
}

/**
 * Records what a test creates while it runs, and deletes it afterwards. What a `beforeAll` hook
 * created is deleted when the worker ends.
 *
 * @param options - What the session takes from the test.
 * @param use - Runs the test or hook with the session.
 */
export async function runSession(
    options: ISessionOptions,
    use: (session: ICleanUpSession) => Promise<void>,
): Promise<void> {
    const { setting, definitions } = options;
    const remover = new ItemRemover({
        definitions,
        deleteAs: setting === true ? undefined : setting.identity,
        fallback: options.fallback,
        handle: (name) => options.identities.handle(name),
        hasSavedLogin: options.hasSavedLogin,
        open: async (name) => openFor(options, name),
    });
    const tracker = new CreationTracker(await logOfWorker(), definitions);
    if (!leftoversHandled) {
        leftoversHandled = true;
        await removeLeftoversBeforeTests(remover.remove.bind(remover));
    }
    await use({ tracker, remover });
    /** Deletes what is left of the test. */
    const finish = async (): Promise<void> => {
        // Well before the fixture's own timeout, which would fail the test.
        const deadline = Date.now() + (CLEAN_UP_TIMEOUT * 2) / 3;
        await tracker.removeAll(remover.remove.bind(remover), deadline);
    };
    if (TESTS.has(options.testInfo)) {
        try {
            await finish();
        } finally {
            await remover.dispose();
        }
    } else {
        // What a `beforeAll` hook created is for the tests that have yet to run. `finish` is queued
        // before `prepare`, so that a failure still cleans up.
        options.atEnd.push(finish);
        await remover.prepare(tracker.open);
    }
}

/**
 * Lets the clients of a test tell its session what they send.
 *
 * @param session - The session, when clean-up is on.
 * @param identity - The name of who the clients call as, or an empty string for nobody.
 * @returns The observer of the clients, or `undefined` when clean-up is off.
 */
export function observerOf(
    session: ICleanUpSession | undefined,
    identity: string,
): IInternalClientOptions['observer'] {
    return session === undefined
        ? undefined
        : (method, url) => session.tracker.start(method, url, identity);
}

/**
 * Makes the `cleanUp` fixture.
 *
 * @typeParam TRegistry - The generated registry.
 * @param session - The test's session, when clean-up is on.
 * @param identity - The name of the test's API identity, or an empty string for nobody.
 * @param testInfo - The running test.
 * @returns The fixture.
 */
export function cleanUpFixture<TRegistry extends Readonly<Record<string, IApiDefinition>>>(
    session: ICleanUpSession | undefined,
    identity: string,
    testInfo: TestInfo,
): ICleanUp<TRegistry> {
    return {
        track: (api, endpoint, identifier) => {
            if (session === undefined) {
                throw new Error(
                    'cleanUp.track() needs clean-up to be on. Set `apiOptions: { cleanUp: true }` in playwright.config.ts, then run `pw-booty-strap generate-api`.',
                );
            }
            session.tracker.track(api, endpoint, identifier, identity);
        },
        leftovers: async () => {
            if (session !== undefined) {
                // There can be more than fit in the time of one test.
                testInfo.setTimeout(0);
                const { remover } = session;
                // The command runs a project for each set of addresses, one after another. Only the
                // last one can tell that no project uses an item's address.
                const isLast = testInfo.project.name === testInfo.config.projects.at(-1)?.name;
                await handleLeftovers(
                    COMMAND === 'list',
                    remover.remove.bind(remover),
                    (creation) => !isLast && !remover.isAtAddressInUse(creation),
                );
            }
        },
    };
}
