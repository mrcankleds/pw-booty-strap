// Adds ESLint to an existing project, or says how its own linter finds a missing `await`.

import path from 'node:path';
import {
    findLinter,
    LINT_PACKAGES,
    LINT_TYPESCRIPT_RANGE,
    LOWEST_ESLINT,
    NEW_TYPESCRIPT,
    newTypescriptRange,
    PLAYWRIGHT_RULES_PACKAGE,
    playwrightConfigLines,
    typecheckCommand,
    TYPESCRIPT_RANGE,
    type ILinter,
} from '../lint/index.ts';
import { exists } from '../scaffold.ts';
import { renderLayers } from '../templates.ts';
import type { IAdditionPlan, IAdditionPlace } from './add.ts';
import { slashed } from './existing-project.ts';
import { comparePackages, listedPackages, lowestVersion } from './listed-packages.ts';
import { lintScript } from './scripts.ts';

/** What a linter adds to the plan of the layers. */
export type TLintAddition = Pick<
    IAdditionPlan,
    'files' | 'dependencies' | 'outdated' | 'scripts' | 'scriptsToRun' | 'notes'
>;

/** An addition that changes nothing. */
const NOTHING: TLintAddition = {
    files: [],
    dependencies: [],
    outdated: [],
    scripts: [],
    scriptsToRun: [],
    notes: [],
};

/** How to convert ESLint's older config. */
const MIGRATION_GUIDE = 'https://eslint.org/docs/latest/use/configure/migration-guide';

/** What to do with the linters that need no package of ours, after the line that names the config. */
const ADVICE: Readonly<Record<Exclude<ILinter['kind'], 'eslint'>, readonly string[]>> = {
    'old-eslint': [
        'ESLint 10 no longer reads that kind of config. Convert it, then run this command again:',
        `  ${MIGRATION_GUIDE}`,
    ],
    biome: [
        'Biome has a rule for a missing `await` before an assertion. Add to its `linter.rules`:',
        '  "correctness": { "noPlaywrightMissingAwait": "error" }',
        'Its noFloatingPromises rule covers every other call. That one is still experimental:',
        '  https://biomejs.dev/linter/rules/no-floating-promises/',
    ],
    oxlint: [
        'Oxlint finds a missing `await` with the types of your code. Install oxlint-tsgolint, then add:',
        '  "options": { "typeAware": true },',
        '  "rules": { "typescript/no-floating-promises": "error" }',
    ],
};

/**
 * Says what to add to the ESLint config that a project has.
 *
 * @param place - The project.
 * @param linter - Its ESLint config.
 * @returns The lines to print and the package they need, or a note that it has the rules already.
 */
function extendEslint(place: IAdditionPlace, linter: ILinter): TLintAddition {
    const { targetDir, project, tests } = place;
    const name = slashed(path.relative(targetDir, linter.file));
    if (linter.text.includes(PLAYWRIGHT_RULES_PACKAGE)) {
        return { ...NOTHING, notes: [[`${name} has the Playwright rules already.`]] };
    }
    const folder = path.dirname(linter.file);
    const files = path.join(
        path.relative(folder, targetDir),
        tests.isProject === true ? '' : tests.folder,
    );
    const lines = playwrightConfigLines(
        slashed(path.join(files, '**')),
        /\bmodule\.exports\b/u.test(linter.text),
    );
    const isBeside = folder === project.manifestDir;
    return {
        ...NOTHING,
        ...(isBeside
            ? comparePackages(
                  [[PLAYWRIGHT_RULES_PACKAGE, LINT_PACKAGES[PLAYWRIGHT_RULES_PACKAGE]]],
                  project.manifest,
              )
            : {}),
        notes: [
            [
                `You have an ESLint config, ${name}, so no other is added. Add the Playwright rules to it:`,
                ...lines,
                ...(isBeside
                    ? []
                    : [`Install ${PLAYWRIGHT_RULES_PACKAGE} in the folder of that config.`]),
            ],
        ],
    };
}

/**
 * Finds the TypeScript that has to move aside for ESLint.
 *
 * @param listed - The project's own range, if it lists TypeScript.
 * @returns The range to install version 7 with, or `undefined` for a project without it.
 */
function newTypescript(listed: string | undefined): string | undefined {
    if (listed === undefined) {
        return undefined;
    }
    const major = lowestVersion(listed)?.[0];
    if (major !== undefined) {
        return major >= 7 ? listed : undefined;
    }
    // These all install the newest version.
    return /^(?:latest$|\*$|>=)/u.test(listed) ? TYPESCRIPT_RANGE : undefined;
}

/**
 * Lists the packages that ESLint needs.
 *
 * @param manifest - The project's parsed `package.json`.
 * @returns The packages to install, those listed at a version that does not work, and what to know
 * about TypeScript.
 */
function lintPackages(
    manifest: unknown,
): Pick<TLintAddition, 'dependencies' | 'outdated' | 'notes'> {
    const { dependencies, outdated } = comparePackages(
        Object.entries(LINT_PACKAGES),
        manifest,
        new Map([['eslint', LOWEST_ESLINT]]),
    );
    const listed = listedPackages(manifest).get('typescript');
    const newer = newTypescript(listed);
    if (listed === undefined || newer === undefined) {
        const missing = [['typescript', LINT_TYPESCRIPT_RANGE]] as const;
        return {
            dependencies: [...dependencies, ...(listed === undefined ? missing : [])],
            outdated,
            notes: [],
        };
    }
    return {
        dependencies: [
            ...dependencies,
            ['typescript', LINT_TYPESCRIPT_RANGE],
            [NEW_TYPESCRIPT, newTypescriptRange(newer)],
        ],
        outdated: [...outdated, { name: 'typescript', listed, needed: LINT_TYPESCRIPT_RANGE }],
        notes: [
            [
                `The ESLint rules do not work with TypeScript 7 yet. You keep it, as ${NEW_TYPESCRIPT}, with version 6 beside it for ESLint.`,
                'In each script that runs tsc, name the version 7 one, as in:',
                `  "typecheck": "${typecheckCommand(true)}",`,
            ],
        ],
    };
}

/**
 * Tells whether ESLint can read the types of the tests.
 *
 * @param place - The project.
 * @returns `true` if the project has a `tsconfig.json`, and its Playwright config is not JavaScript.
 */
async function hasTypes(place: IAdditionPlace): Promise<boolean> {
    const { targetDir, project, config, tests } = place;
    if (config !== undefined && /\.[cm]?js$/u.test(config)) {
        return false;
    }
    const folders = [path.join(targetDir, tests.folder), targetDir, project.manifestDir];
    const found = await Promise.all(
        folders.map(async (folder) => await exists(path.join(folder, 'tsconfig.json'))),
    );
    return found.includes(true);
}

/**
 * Works out what `add lint` does in a project.
 *
 * @param place - The project.
 * @returns A new ESLint config with its packages and script or, for a project that has a linter, what
 * to change in it.
 * @throws Any file system error other than "not found".
 *
 * @internal
 */
export async function planLint(place: IAdditionPlace): Promise<TLintAddition> {
    const { targetDir, project, options, tests } = place;
    const linter = await findLinter(targetDir);
    if (linter?.kind === 'eslint') {
        return extendEslint(place, linter);
    }
    if (linter !== undefined) {
        const name = slashed(path.relative(targetDir, linter.file));
        return {
            ...NOTHING,
            notes: [
                [
                    `You have a linter, set up in ${name}, so no other is added.`,
                    ...ADVICE[linter.kind],
                ],
            ],
        };
    }
    const isTyped = await hasTypes(place);
    const folder = tests.isProject === true ? '.' : tests.folder;
    const settings = {
        files: path.posix.join(folder, isTyped ? '**/*.ts' : '**/*.{js,mjs,cjs,ts}'),
        hasTypes: isTyped,
    };
    const { dependencies, outdated, notes } = lintPackages(project.manifest);
    return {
        files: await renderLayers({ ...options, lint: settings }, ['lint']),
        dependencies,
        outdated,
        ...lintScript(targetDir, project, folder),
        notes: [
            [
                `ESLint checks ${settings.files}. If you keep page objects elsewhere, add their folder to eslint.config.mjs and to the script.`,
                ...(isTyped
                    ? ['It reads their types, so your tsconfig.json has to include these files.']
                    : []),
            ],
            ...notes,
        ],
    };
}
