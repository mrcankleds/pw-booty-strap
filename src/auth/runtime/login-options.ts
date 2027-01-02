// Works out how a login's browser context is set up: as Playwright sets up the test's own.

import { dirname, resolve } from 'node:path';
import type {
    BrowserContextOptions,
    FullConfig,
    FullProject,
    PlaywrightTestOptions,
} from '@playwright/test';
import { definedOnly } from '../../lib/values/index.ts';
import type { IStorageStateLoginOptions } from '../types.ts';

/** The client certificates of a project, as its `clientCertificates` option holds them. */
type TClientCertificates = NonNullable<BrowserContextOptions['clientCertificates']>;

/**
 * Resolves the files of client certificates against the folder of the Playwright config, as
 * Playwright does for its own `context` fixture.
 *
 * @param certificates - The project's certificates.
 * @param configFile - The path of the Playwright config, if there is one.
 * @returns The certificates with absolute paths, or `undefined` when there are none.
 */
function resolveCertificates(
    certificates: TClientCertificates | undefined,
    configFile: string | undefined,
): TClientCertificates | undefined {
    if (certificates === undefined || certificates.length === 0) {
        return undefined;
    }
    const folder = configFile === undefined ? process.cwd() : dirname(configFile);
    /**
     * Resolves one file.
     *
     * @param path - The path, if the certificate has that file.
     * @returns The absolute path, or `undefined`.
     */
    const absolute = (path: string | undefined): string | undefined =>
        path === undefined ? undefined : resolve(folder, path);
    return certificates.map(({ certPath, keyPath, pfxPath, ...certificate }) => ({
        ...certificate,
        ...definedOnly({
            certPath: absolute(certPath),
            keyPath: absolute(keyPath),
            pfxPath: absolute(pfxPath),
        }),
    }));
}

/** The settings of a test that its logins share. */
interface ILoginSettings
    extends Pick<
        PlaywrightTestOptions,
        'actionTimeout' | 'clientCertificates' | 'contextOptions' | 'navigationTimeout'
    > {
    /**
     * What Playwright gives its own `context` fixture, without the settings that a login ignores.
     * These win over `contextOptions`.
     */
    readonly context: {
        readonly [TKey in keyof BrowserContextOptions]: BrowserContextOptions[TKey] | undefined;
    };
}

/** What a login needs to know of the running test, which is part of Playwright's `TestInfo`. */
interface ILoginTest {
    /** How long the test may take. */
    readonly timeout: number;
    /** The config, whose folder the certificates are in. */
    readonly config: Pick<FullConfig, 'configFile'>;
    /** The project, for the options that an older Playwright does not know. */
    readonly project: Pick<FullProject, 'use'>;
}

/**
 * Builds the options of the logins in a test.
 *
 * @param settings - The test's settings.
 * @param testInfo - The running test.
 * @returns The options for `storageStateFor`.
 */
export function loginOptions(
    settings: ILoginSettings,
    testInfo: ILoginTest,
): IStorageStateLoginOptions {
    const { actionTimeout, navigationTimeout, clientCertificates, contextOptions } = settings;
    // An older Playwright refuses to run with a fixture that asks for these options.
    const { contrast, forcedColors, locateOnlyVisible, reducedMotion, screen } =
        testInfo.project.use;
    return {
        timeout: testInfo.timeout,
        actionTimeout,
        navigationTimeout,
        contextOptions: {
            ...contextOptions,
            ...definedOnly({
                ...settings.context,
                clientCertificates: resolveCertificates(
                    clientCertificates,
                    testInfo.config.configFile,
                ),
                contrast,
                forcedColors,
                locateOnlyVisible,
                reducedMotion,
                screen,
            }),
        },
    };
}
