// Renders the starter project from the files in `templates/` at the repository root. Each
// template is copied as it is, apart from `{{placeholder}}` markers, which are filled in from the
// chosen options and listed in `placeholders.ts`. To change what gets generated, edit the template
// files rather than this module.
//
// `templates/base/` is always used. Every other folder is an optional layer named after the
// option that turns it on (for example `templates/pom/` for `--pom`), and only adds files.

import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { quote } from '../generate/index.ts';
import { installBrowser } from '../browsers/names.ts';
import { PLAYWRIGHT_CONFIG_NAMES } from '../lib/settings/index.ts';
import { LOGGER } from '../log/index.ts';
import { learningLines, skillFolders } from './ai/index.ts';
import {
    apiConfigLines,
    HTML_REPORTER,
    LIST_REPORTER,
    NO_TRACE,
    OWN_CONFIG_IMPORTS,
    RETRY_TRACE,
    uiConfigLines,
    usesLighthouse,
} from './config-settings.ts';
import {
    DEFAULT_TESTS_DIR,
    PACKAGE_MANAGER_COMMANDS,
    type IScaffoldOptions,
    type TPackageManager,
} from './options.ts';
import {
    LINT_PACKAGES,
    LINT_TYPESCRIPT_RANGE,
    lintRuleLines,
    NEW_TYPESCRIPT,
    newTypescriptRange,
    typecheckCommand,
    TYPESCRIPT_RANGE,
} from './lint/index.ts';
import type { IPlaceholders } from './placeholders.ts';
import { AXE_PACKAGE, LIGHTHOUSE_PACKAGE } from '../lib/optional-packages.ts';

/**
 * A file in a generated project.
 *
 * @internal
 */
export interface IGeneratedFile {
    /** Path relative to the project root, always using forward slashes. */
    readonly path: string;
    /** Complete file contents. */
    readonly content: string;
}

/** The logger for template rendering. */
const LOG = LOGGER.child('templates');

/**
 * Absolute path of the `templates/` directory.
 *
 * @remarks
 * Resolved relative to this module. That works from both `src/scaffold/` and the built
 * `dist/scaffold/`, because each sits two levels below the package root.
 */
const TEMPLATES_DIR = fileURLToPath(new URL('../../templates', import.meta.url));

/** Template folder that every project gets. */
const BASE_LAYER = 'base';

/** Template folder with the project's own tags, for a config whose projects use them. */
const TAGS_LAYER = 'tags';

/**
 * Template folder with a test of the example API, for new projects only. It needs the generated client, so
 * in a project that somebody has already it would fail until they have done every step.
 */
const API_EXAMPLE_LAYER = 'api-example';

/** Template folder with the ESLint config, for `--lint`. */
const LINT_LAYER = 'lint';

/** Template folder with the skill for AI assistants, for `--ai`. */
const AI_LAYER = 'ai';

/**
 * Optional template layers. Each name is both an option in {@link IScaffoldOptions} and a folder
 * in `templates/`, and the layer is added when that option is `true`.
 *
 * @remarks
 * A layer may only add files: it must not reuse a path from the base templates or from another
 * layer. To add a layer, create the folder, add a boolean option and list its name here. Every
 * layer may add dependencies, but all projects use this package for environmental settings.
 *
 * @internal
 */
export const OPTIONAL_LAYERS = [
    'pom',
    'api',
    'auth',
] as const satisfies readonly (keyof IScaffoldOptions)[];

/**
 * The name of an optional template layer.
 *
 * @internal
 */
export type TOptionalLayer = (typeof OPTIONAL_LAYERS)[number];

/**
 * Absolute path of this package's own `package.json`, resolved like {@link TEMPLATES_DIR}.
 */
const PACKAGE_JSON = fileURLToPath(new URL('../../package.json', import.meta.url));

/** The package that generated projects depend on. A generated project must not share this name. */
export const OWN_PACKAGE_NAME = 'pw-booty-strap';

/** Absolute path of this package's root directory. */
const PACKAGE_ROOT = path.dirname(PACKAGE_JSON);

/**
 * Whether this copy is a source checkout rather than an install from a registry.
 *
 * @remarks
 * The published package leaves `src/` out. A checkout may be ahead of the registry, so projects
 * created from one install that copy instead.
 */
const IS_CHECKOUT = existsSync(path.join(PACKAGE_ROOT, 'src'));

/** Fallback package name, and the replacement for one that would clash with a dependency. */
const DEFAULT_PACKAGE_NAME = 'playwright-tests';

/** The longest package name that npm accepts. */
const MAX_PACKAGE_NAME_LENGTH = 214;

/**
 * Template file names that differ from the name written to the generated project.
 *
 * @remarks
 * npm leaves `.gitignore` files out of published packages, so that template is stored as
 * `_gitignore`.
 */
const RENAMED_FILES: Readonly<Record<string, string>> = {
    _gitignore: '.gitignore',
    '_env.example': '.env.example',
    '_env.ts.template': 'env.ts',
    '_yarnrc.yml': '.yarnrc.yml',
};

/**
 * Template layers that a package manager needs, added whenever it is chosen.
 *
 * @remarks
 * Yarn 2 and later default to Plug'n'Play, under which TypeScript cannot find installed types, so
 * the `yarn` layer selects `node_modules`. Yarn 1 ignores that file.
 */
const MANAGER_LAYERS: Readonly<Partial<Record<TPackageManager, string>>> = { yarn: 'yarn' };

/**
 * Derives an npm-safe package name from a directory.
 *
 * @remarks
 * Only the final path segment is used. It is lower-cased, runs of unsupported characters become
 * a single hyphen, and leading or trailing separators are removed. The result is cut to npm's
 * 214-character limit.
 *
 * @param dir - The project directory, absolute or relative.
 * @returns The derived name, or `"playwright-tests"` if nothing usable remains or the name would
 * equal this package's own, which the generated project depends on.
 */
function toPackageName(dir: string): string {
    const base = path.basename(path.resolve(dir));
    const name = base
        .toLowerCase()
        // Collapse anything npm would reject (spaces, symbols) into a single hyphen.
        .replace(/[^a-z0-9._-]+/g, '-')
        // npm names must not start or end with a separator.
        .replace(/^[-._]+/, '')
        .slice(0, MAX_PACKAGE_NAME_LENGTH)
        // Cutting to length may leave a trailing separator.
        .replace(/[-._]+$/, '');
    return name === '' || name === OWN_PACKAGE_NAME ? DEFAULT_PACKAGE_NAME : name;
}

/**
 * The optional peers that only `generate-api` loads. `--api` adds them to a project, at the versions
 * in this package's `peerDependencies`.
 *
 * @internal
 */
export const GENERATOR_PACKAGES = [
    '@hey-api/json-schema-ref-parser',
    '@hey-api/openapi-ts',
] as const;

/**
 * The name of a package that only `generate-api` loads.
 *
 * @internal
 */
export type TGeneratorPackage = (typeof GENERATOR_PACKAGES)[number];

/**
 * A `js-yaml` without the advisory of the one that `@hey-api/json-schema-ref-parser` asks for.
 *
 * @remarks
 * Only npm reports it on every install, so only its projects start with it. Others need it written in
 * another way: `docs/troubleshooting.md` shows how. Delete it all when a test says that it is not needed.
 *
 * @internal
 */
export const FIXED_JS_YAML = '^5.6.2';

/**
 * The parts of this package's `package.json` that generated projects are derived from.
 *
 * @internal
 */
export interface IOwnManifest {
    /** The `version` field. */
    readonly version: string;
    /** The `engines.node` range. */
    readonly nodeEngine: string;
    /** The `peerDependencies` range of `@playwright/test`, which starters use as their version. */
    readonly playwrightRange: string;
    /** The `peerDependencies` range of `zod`, used by `--api` starters. */
    readonly zodRange: string;
    /** The exact `peerDependencies` version of each package in {@link GENERATOR_PACKAGES}. */
    readonly generatorVersions: Readonly<Record<TGeneratorPackage, string>>;
    /** The `peerDependencies` range of the package for accessibility checks, used by `--pom` starters. */
    readonly axeRange: string;
    /** The `peerDependencies` range of `graphql`, for projects with a GraphQL API. */
    readonly graphqlRange: string;
    /** The `peerDependencies` range of the package for Lighthouse checks, used by `--pom` starters. */
    readonly lighthouseRange: string;
}

/**
 * Reads this package's version, supported Node.js range and peer versions, so that generated
 * projects can depend on the first and declare the others.
 *
 * @returns The fields that generated projects are derived from.
 * @throws `Error` If any of them is missing or not a string.
 *
 * @internal
 */
export async function ownManifest(): Promise<IOwnManifest> {
    const manifest: unknown = JSON.parse(await readFile(PACKAGE_JSON, 'utf8'));
    const textAt = (...keys: readonly string[]): string => {
        const value = valueAt(manifest, keys);
        if (typeof value !== 'string') {
            throw new Error(`${PACKAGE_JSON} needs a string at ${keys.join(' > ')}.`);
        }
        return value;
    };
    return {
        version: textAt('version'),
        nodeEngine: textAt('engines', 'node'),
        playwrightRange: textAt('peerDependencies', '@playwright/test'),
        zodRange: textAt('peerDependencies', 'zod'),
        axeRange: textAt('peerDependencies', AXE_PACKAGE),
        graphqlRange: textAt('peerDependencies', 'graphql'),
        lighthouseRange: textAt('peerDependencies', LIGHTHOUSE_PACKAGE),
        generatorVersions: {
            '@hey-api/json-schema-ref-parser': textAt(
                'peerDependencies',
                '@hey-api/json-schema-ref-parser',
            ),
            '@hey-api/openapi-ts': textAt('peerDependencies', '@hey-api/openapi-ts'),
        },
    };
}

/**
 * Lists the packages that the enabled layers add to a project's `devDependencies`.
 *
 * @param options - Validated options.
 * @param manifest - This package's own manifest, from {@link ownManifest}.
 * @returns Each package's name and version range, in the order to write them.
 */
function extraDevDependencies(
    options: IScaffoldOptions,
    manifest: IOwnManifest,
): readonly (readonly [name: string, range: string])[] {
    return [
        [OWN_PACKAGE_NAME, `^${manifest.version}`],
        ...(options.pom ? [[AXE_PACKAGE, manifest.axeRange] as const] : []),
        ...(usesLighthouse(options)
            ? [[LIGHTHOUSE_PACKAGE, manifest.lighthouseRange] as const]
            : []),
        ...(options.api
            ? [
                  ...GENERATOR_PACKAGES.map(
                      (name) => [name, manifest.generatorVersions[name]] as const,
                  ),
                  ['zod', manifest.zodRange] as const,
              ]
            : []),
        ...(options.lint === undefined ? [] : Object.entries(LINT_PACKAGES)),
    ];
}

/**
 * Lists the TypeScript versions of a new project.
 *
 * @param options - Validated options.
 * @returns Each one's name and range: with ESLint, version 6 for its rules and version 7 for the project.
 */
const typescriptPackages = (
    options: IScaffoldOptions,
): readonly (readonly [name: string, range: string])[] =>
    options.lint === undefined
        ? [['typescript', TYPESCRIPT_RANGE]]
        : [
              ['typescript', LINT_TYPESCRIPT_RANGE],
              [NEW_TYPESCRIPT, newTypescriptRange(TYPESCRIPT_RANGE)],
          ];

/**
 * Reads a nested value from parsed JSON without trusting its shape.
 *
 * @param value - The parsed JSON.
 * @param keys - The property names to follow, outermost first.
 * @returns The value at the end of the path, or `undefined` if any step is missing or is not an
 * object.
 */
function valueAt(value: unknown, keys: readonly string[]): unknown {
    let current = value;
    for (const key of keys) {
        if (typeof current !== 'object' || current === null || !Object.hasOwn(current, key)) {
            return undefined;
        }
        const next: unknown = Reflect.get(current, key);
        current = next;
    }
    return current;
}

/** The script that writes the API clients, and the command that it runs. */
export const API_GENERATE = {
    script: 'api:generate',
    command: 'pw-booty-strap generate-api',
} as const;

/** The script that writes the tests of the page objects, and the command that it runs. */
export const UI_GENERATE = {
    script: 'ui:generate',
    command: 'pw-booty-strap generate-ui',
} as const;

/** The script that generates everything, in a project with more than one kind of generated file. */
export const GENERATE_ALL_SCRIPT = 'generate';

/**
 * Lists the scripts that generate files.
 *
 * @param options - Validated options.
 * @returns Each script's name and command. The first one does the work of all.
 *
 * @internal
 */
export function generateScripts(
    options: IScaffoldOptions,
): readonly (readonly [name: string, command: string])[] {
    const parts = [
        ...(options.api ? [[API_GENERATE.script, API_GENERATE.command] as const] : []),
        ...(options.pom ? [[UI_GENERATE.script, UI_GENERATE.command] as const] : []),
    ];
    return parts.length > 1 ? [[GENERATE_ALL_SCRIPT, 'pw-booty-strap generate'], ...parts] : parts;
}

/** This copy of the package, as the source of a project's dependency on it. */
interface ILocalPackage {
    /** The package's name. */
    readonly name: string;
    /** The absolute directory to pack. */
    readonly directory: string;
    /** The file name that `npm pack` gives the tarball. */
    readonly tarball: string;
}

/**
 * Finds what a new project must install by hand, because it was created from a checkout.
 *
 * @param options - Validated options.
 * @returns This copy of the package, or `undefined` when the project does not depend on it or this
 * copy came from a registry.
 * @throws `Error` If this package's `package.json` is unreadable or incomplete.
 *
 * @internal
 */
export async function localPackageFor(): Promise<ILocalPackage | undefined> {
    if (!IS_CHECKOUT) {
        return undefined;
    }
    const { version } = await ownManifest();
    return {
        name: OWN_PACKAGE_NAME,
        directory: PACKAGE_ROOT,
        tarball: `${OWN_PACKAGE_NAME}-${version}.tgz`,
    };
}

/**
 * Lists the script that runs ESLint.
 *
 * @param options - Validated options.
 * @returns The script's name and command, or none without `--lint`.
 */
const lintScripts = (
    options: IScaffoldOptions,
): readonly (readonly [name: string, command: string])[] =>
    options.lint === undefined ? [] : [['lint', 'eslint .']];

/**
 * Writes the setting that replaces a dependency of the generator packages.
 *
 * @param options - Validated options.
 * @returns The setting, which follows `devDependencies` and so starts with a comma, or nothing.
 */
function overridesText(options: IScaffoldOptions): string {
    if (!options.api || options.packageManager !== 'npm') {
        return '';
    }
    return `,
  "overrides": {
    "@hey-api/json-schema-ref-parser": {
      "js-yaml": "${FIXED_JS_YAML}"
    }
  }`;
}

/**
 * Works out the placeholders that depend on `--lint`.
 *
 * @param options - Validated options.
 * @returns Their values. Those of the ESLint config are empty without it.
 */
function lintPlaceholders(
    options: IScaffoldOptions,
): Pick<IPlaceholders, 'typescript' | 'typecheck' | 'lintFiles' | 'lintRules'> {
    const { lint } = options;
    return {
        typescript: typescriptPackages(options)
            .map(([name, range]) => `    "${name}": "${range}"`)
            .join(',\n'),
        typecheck: typecheckCommand(lint !== undefined),
        lintFiles: lint?.files ?? '',
        lintRules: lint === undefined ? '' : lintRuleLines(lint).join('\n'),
    };
}

/**
 * Works out the value of every placeholder that the templates may use.
 *
 * @param options - Validated options.
 * @returns Placeholder values, keyed by the name written between `{{` and `}}`.
 */
async function placeholderValues(options: IScaffoldOptions): Promise<IPlaceholders> {
    const manifest = await ownManifest();
    const { nodeEngine, playwrightRange } = manifest;
    const { exec } = PACKAGE_MANAGER_COMMANDS[options.packageManager];
    const sendsCredentials = options.api || options.auth;
    return {
        name: toPackageName(options.targetDir),
        nodeEngine,
        playwrightRange,
        exec,
        testsDir: options.testsDir,
        // Rendered straight after the last setting, so each one starts with a new line.
        settings: [
            ...(options.api ? [apiConfigLines(options.testsDir)] : []),
            ...(options.pom ? [uiConfigLines(options)] : []),
        ]
            .map((lines) => `\n\n${lines.join('\n')}`)
            .join(''),
        // The generated `test` has the APIs too, so that `open` and `findRecord` can use them.
        pageDataImports: options.api
            ? "import type { TPageData } from 'pw-booty-strap/pom';\nimport type { test } from '../api/index.js';"
            : "import type { TPageData, test } from 'pw-booty-strap/pom';",
        reporter: sendsCredentials ? LIST_REPORTER : HTML_REPORTER,
        trace: sendsCredentials ? NO_TRACE : RETRY_TRACE,
        browsers: [...new Set(options.browsers.map(installBrowser))].join(' '),
        baseUrlDefault: quote(options.url ?? 'http://localhost:3000'),
        browserDefaults: options.browsers.map(quote).join(', '),
        authEnv: options.auth
            ? '\n# OAuth client secret, read only when the service identity is used.\nEXAMPLE_CLIENT_SECRET=\n'
            : '',
        // Rendered straight after the comma of the previous entry, so each one ends with a comma.
        extraDevDependencies: extraDevDependencies(options, manifest)
            .map(([name, range]) => `\n    "${name}": "${range}",`)
            .join(''),
        // Rendered straight after the previous script, so it starts with a comma.
        extraScripts: [...lintScripts(options), ...generateScripts(options)]
            .map(([name, command]) => `,\n    "${name}": "${command}"`)
            .join(''),
        overrides: overridesText(options),
        ...lintPlaceholders(options),
        learning: learningLines(options.ai?.isLearning === true),
    };
}

/**
 * Replaces every `{{placeholder}}` in a template.
 *
 * @param template - The template contents.
 * @param values - Placeholder values, from {@link placeholderValues}.
 * @param file - The template's path, used in the error message.
 * @returns The filled-in contents.
 * @throws `Error` If the template uses a placeholder that is not in {@link IPlaceholders}.
 */
function fillPlaceholders(template: string, values: IPlaceholders, file: string): string {
    const isKnown = (key: string): key is keyof IPlaceholders => Object.hasOwn(values, key);
    return template.replace(/\{\{(\w+)\}\}/g, (_marker, key: string) => {
        if (!isKnown(key)) {
            throw new Error(`Unknown placeholder {{${key}}} in ${file}.`);
        }
        return values[key];
    });
}

/**
 * Lists every template file in one directory.
 *
 * @param dir - The absolute directory to search.
 * @returns Paths relative to `dir`, using forward slashes, in sorted order.
 */
async function listTemplates(dir: string): Promise<string[]> {
    const entries = await readdir(dir, { recursive: true, withFileTypes: true });
    return (
        entries
            .filter((entry) => entry.isFile())
            .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
            // Normalise Windows separators so that paths are the same on every platform.
            .map((file) => file.split(path.sep).join('/'))
            // Sorting keeps the output in the same order whatever order the file system uses.
            .sort()
    );
}

/**
 * Finds the project folder that a template folder becomes.
 *
 * @param folder - The folder in a layer, such as `tests/pages`.
 * @param testsDir - The project's folder for tests.
 * @returns The folder, with `testsDir` in place of the templates' own `tests`.
 */
function outputFolder(folder: string, testsDir: string): string {
    const [first, ...rest] = folder.split('/');
    return first === DEFAULT_TESTS_DIR ? [testsDir, ...rest].join('/') : folder;
}

/**
 * Renders every file of the starter project without writing anything.
 *
 * @remarks
 * The output depends only on `options` and the template files, so the same input always gives
 * identical files. Use {@link scaffoldProject} to write them to disk.
 *
 * @param options - Validated options, for example from {@link resolveOptions}.
 * @returns The files to create, with paths relative to the project root.
 *
 * @internal
 */
export async function renderProject(options: IScaffoldOptions): Promise<IGeneratedFile[]> {
    // The base templates always apply; each enabled layer adds its own folder.
    const managerLayer = MANAGER_LAYERS[options.packageManager];
    const layers = [
        BASE_LAYER,
        ...(managerLayer === undefined ? [] : [managerLayer]),
        ...(options.pom || options.api ? [TAGS_LAYER] : []),
        ...OPTIONAL_LAYERS.filter((layer) => options[layer]),
        ...(options.api ? [API_EXAMPLE_LAYER] : []),
        ...(options.lint === undefined ? [] : [LINT_LAYER]),
    ];
    return [...(await renderLayers(options, layers)), ...(await renderSkills(options))];
}

/**
 * Renders the skill that tells AI assistants how to use this package, once for each folder that they
 * read.
 *
 * @param options - Validated options.
 * @returns The files, with paths relative to the project root, or none without `--ai`.
 *
 * @internal
 */
export async function renderSkills(options: IScaffoldOptions): Promise<IGeneratedFile[]> {
    if (options.ai === undefined) {
        return [];
    }
    const skill = await renderLayers(options, [AI_LAYER]);
    return skillFolders(options.ai).flatMap((folder) =>
        skill.map((file) => ({ ...file, path: `${folder}/${file.path}` })),
    );
}

/**
 * Renders the Playwright config of a new project, and its tags if the config imports them.
 *
 * @param options - Validated options, which decide the settings.
 * @param preserveEnv - Whether to use literal settings so existing environment files are left alone.
 * @returns The files, with paths relative to the project root.
 *
 * @internal
 */
export async function renderConfig(
    options: IScaffoldOptions,
    preserveEnv = false,
): Promise<IGeneratedFile[]> {
    const base = await renderLayers(options, [BASE_LAYER]);
    return [
        ...base
            .filter((file) => file.path === PLAYWRIGHT_CONFIG_NAMES[0])
            .map((file) =>
                preserveEnv
                    ? {
                          ...file,
                          content: file.content
                              .replace(
                                  `${OWN_CONFIG_IMPORTS}\n`,
                                  "import { defineConfig } from 'pw-booty-strap';\n",
                              )
                              .replace(
                                  'ENV.BASE_URL',
                                  quote(options.url ?? 'http://localhost:3000'),
                              )
                              .replace(
                                  'ENV.BROWSERS',
                                  `[${options.browsers.map(quote).join(', ')}]`,
                              ),
                      }
                    : file,
            ),
        ...(options.pom || options.api ? await renderLayers(options, [TAGS_LAYER]) : []),
    ];
}

/**
 * Renders the files of some template layers.
 *
 * @param options - Validated options, which fill in the placeholders.
 * @param layers - Folder names in `templates/`.
 * @returns The files of those layers, sorted by path.
 * @throws `Error` If two layers hold the same path, or a template uses an unknown placeholder.
 *
 * @internal
 */
export async function renderLayers(
    options: IScaffoldOptions,
    layers: readonly string[],
): Promise<IGeneratedFile[]> {
    const values = await placeholderValues(options);
    LOG.debug(`layers: ${layers.join(', ')}`);
    const dirs = layers.map((layer) => path.join(TEMPLATES_DIR, layer));
    const files = new Map<string, IGeneratedFile>();
    for (const dir of dirs) {
        for (const template of await listTemplates(dir)) {
            const content = await readFile(path.join(dir, template), 'utf8');
            const name = path.posix.basename(template);
            const output = path.posix.join(
                outputFolder(path.posix.dirname(template), options.testsDir),
                RENAMED_FILES[name] ?? name,
            );
            if (files.has(output)) {
                throw new Error(`Template layer file ${output} collides with an existing file.`);
            }
            LOG.debug(`file ${output} from layer ${path.basename(dir)}`);
            files.set(output, {
                path: output,
                content: fillPlaceholders(content, values, template),
            });
        }
    }
    return [...files.values()].sort((a, b) => a.path.localeCompare(b.path));
}
