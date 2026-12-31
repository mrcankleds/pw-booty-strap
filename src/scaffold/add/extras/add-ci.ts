// Adds a GitHub Actions workflow to an existing project.

import { messageOf } from '../../../lib/values/index.ts';
import path from 'node:path';
import { installBrowser } from '../../../browsers/names.ts';
import { loadRunSettings, type ILoadedRunSettings } from '../../../generate/index.ts';
import { isInside } from '../../../lib/files/index.ts';
import { LOGGER } from '../../../log/index.ts';
import {
    existingWorkflow,
    fromRoot,
    installationOf,
    renderWorkflow,
    repositoryRoot,
    WORKFLOWS_FOLDER,
    type IWorkflowSettings,
} from '../../ci/index.ts';
import { OptionsError } from '../../options.ts';
import { exists } from '../../scaffold.ts';
import type { TOptionalLayer } from '../../templates.ts';
import type { IAdditionPlace, TPartialAddition } from '../add.ts';
import { NOTHING, ownConfig, slashed } from '../project/index.ts';

/** The logger for reading the config. */
const LOG = LOGGER.child('ci');

/**
 * Finds out what the tests of a project need.
 *
 * @param place - The project.
 * @param layers - The layers that are added too.
 * @returns What its config says, or what the config that `add` writes says. It is `undefined` for a
 * config that does not load.
 * @throws {@link OptionsError} If there is no config, and none is added.
 */
async function runSettings(
    place: IAdditionPlace,
    layers: readonly TOptionalLayer[],
): Promise<ILoadedRunSettings | undefined> {
    const { targetDir, config, options } = place;
    if (config !== undefined) {
        try {
            return await loadRunSettings(path.resolve(targetDir, config));
        } catch (error: unknown) {
            LOG.debug(messageOf(error));
            return undefined;
        }
    }
    if (layers.length === 0) {
        throw new OptionsError(
            `There is no Playwright config in ${targetDir}, so there are no tests to run. Name the folder that has it, as in "add ci packages/e2e", or add a layer too, as in "add pom ci".`,
        );
    }
    return {
        browsers: options.browsers.map(installBrowser),
        // With tokens, the new config has the list reporter.
        report: options.api || options.auth ? undefined : path.join(targetDir, 'playwright-report'),
        hasApis: options.api,
    };
}

/** What to know about a project beside the settings of its workflow. */
interface IWorkflowFacts {
    /** Whether it is in a Git repository. */
    readonly isRepository: boolean;
    /** Whether it has a lockfile. */
    readonly hasLockfile: boolean;
    /** Whether it has an HTML report that can hold tokens, so that the workflow does not keep it. */
    readonly hasSecretReport: boolean;
}

/**
 * Lists what to do before the workflow can pass.
 *
 * @param settings - What the workflow was written for.
 * @param facts - What else to know about the project.
 * @returns One section per subject.
 */
function workflowNotes(
    settings: IWorkflowSettings,
    facts: IWorkflowFacts,
): readonly (readonly string[])[] {
    const { packageManager, lockfile, browsers, pnpmVersion } = settings;
    const { isRepository, hasLockfile, hasSecretReport } = facts;
    const notes: readonly (readonly [applies: boolean, ...lines: string[]])[] = [
        [
            true,
            'The workflow runs your tests on every pull request, and on every push to main or master.',
            'GitHub has to reach your site. If your config reads its address from the environment, set it under env in the workflow. To test your app on the build server itself, start it with webServer in your Playwright config.',
        ],
        [
            browsers.length > 0,
            `It installs ${browsers.join(', ')}, as your Playwright config says. When you change the browsers there, change them in the workflow too.`,
        ],
        [
            browsers.length === 0,
            'Your Playwright config could not be read, so it installs Chromium, Firefox and WebKit. Name only those that you use, to save time.',
        ],
        [
            hasSecretReport,
            'It does not keep the HTML report, because that can store the tokens of your API and sign-in tests.',
        ],
        [
            !hasLockfile,
            `There is no ${lockfile} yet. Install your packages with ${packageManager} and commit it, because the workflow installs what it lists.`,
        ],
        [
            pnpmVersion !== undefined,
            `It installs pnpm ${pnpmVersion ?? ''}. If you use another version, change it in the workflow.`,
        ],
        [
            !isRepository,
            `This folder is in no Git repository yet. GitHub only reads ${WORKFLOWS_FOLDER} in the top folder of one.`,
        ],
    ];
    return notes.filter(([applies]) => applies).map(([, ...lines]) => lines);
}

/**
 * Tells whether the tests of a project send tokens, which its HTML report can store.
 *
 * @param place - The project.
 * @param loaded - What its config says.
 * @returns `true` with APIs or identities, also when they are only added now.
 * @throws Any file system error other than "not found".
 */
async function sendsTokens(
    place: IAdditionPlace,
    loaded: ILoadedRunSettings | undefined,
): Promise<boolean> {
    const { targetDir, tests, options } = place;
    return (
        options.api ||
        options.auth ||
        loaded?.hasApis === true ||
        (await exists(path.join(targetDir, tests.folder, 'auth/identities.ts')))
    );
}

/**
 * Writes the workflow of a project that has none.
 *
 * @param place - The project.
 * @param root - The absolute folder that gets the workflow.
 * @param loaded - What the project's config says, if it could be read.
 * @returns The workflow, and what to know.
 * @throws Any file system error other than "not found".
 */
async function newWorkflow(
    place: IAdditionPlace,
    root: string,
    loaded: ILoadedRunSettings | undefined,
): Promise<TPartialAddition> {
    const { targetDir, project, config, options } = place;
    const { packageManager, url } = options;
    const { hasLockfile, ...installation } = await installationOf(
        { ...project, targetDir, packageManager },
        root,
    );
    const isSecret = await sendsTokens(place, loaded);
    const { browsers, report, hasApis } = loaded ?? { browsers: [], hasApis: false };
    const folder = fromRoot(root, targetDir);
    const settings: IWorkflowSettings = {
        ...installation,
        packageManager,
        folder,
        browsers,
        config: ownConfig(config),
        hasApis: hasApis || options.api,
        report:
            report === undefined || isSecret || !isInside(root, report)
                ? undefined
                : fromRoot(root, report),
        url: url ?? 'https://staging.example.com',
    };
    const file = folder === '.' ? 'e2e.yml' : `e2e-${path.basename(targetDir)}.yml`;
    return {
        ...NOTHING,
        files: [
            {
                path: slashed(path.relative(targetDir, path.join(root, WORKFLOWS_FOLDER, file))),
                content: renderWorkflow(settings),
            },
        ],
        notes: workflowNotes(settings, {
            isRepository: repositoryRoot(targetDir) !== undefined,
            hasLockfile,
            hasSecretReport: report !== undefined && isSecret,
        }),
    };
}

/**
 * Works out what `add ci` does in a project.
 *
 * @param place - The project.
 * @param layers - The layers that are added too.
 * @returns The workflow and what to know or, for a project that has one, only a note.
 * @throws {@link OptionsError} If the project has no tests to run.
 * @throws Any file system error other than "not found".
 *
 * @internal
 */
export async function planCi(
    place: IAdditionPlace,
    layers: readonly TOptionalLayer[],
): Promise<TPartialAddition> {
    const { targetDir, project } = place;
    const root = repositoryRoot(targetDir) ?? project.manifestDir;
    const loaded = await runSettings(place, layers);
    const existing = await existingWorkflow(root, fromRoot(root, targetDir));
    return existing === undefined
        ? newWorkflow(place, root, loaded)
        : {
              ...NOTHING,
              notes: [
                  [
                      `You have a workflow for Playwright, ${existing}, so no other is added.`,
                      'To get this one instead, move yours away and run the command again.',
                  ],
              ],
          };
}
