// Generates the typed wrappers for every API in the config: the one entry point of the generator.

import { listOf } from '../../lib/values/index.ts';
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { DEFAULT_IDENTITIES_PATH, parseApiSettings, type IResolvedApiConfig } from '../config.ts';
import { isSystemFile, isMissingPathError, assertWritablePath } from '../../lib/files/index.ts';
import { detectSpecVersion, type TSpecVersion } from './spec/detect-version.ts';
import {
    authVariable,
    renderAuth,
    renderCleanUp,
    renderRegistry,
    renderWrapper,
    resolveSdkNames,
} from './output/emit.ts';
import { CLEAN_UP_FILE, GENERATED_TESTS, TEST_DATA_FILE } from '../../lib/settings/index.ts';
import { writesTests, writeTests, type ITestRun } from './crud-tests/index.ts';
import { LOGGER } from '../../log/index.ts';
import type { ISchemaCredential } from './spec/bundle/index.ts';
import { loadSpec, snapshotPathOf, type ILoadedSpec } from './spec/load.ts';
import { missingGraphqlMessage } from './generator-packages.ts';
import { isGraphqlApi, isGraphqlFile } from './spec/schema-kind.ts';
import { schemaCredentials } from './spec/schema-credentials.ts';
import { describeSchema, schemaUrlOf } from './spec/schema-source.ts';
import type { TJsonObject } from './spec/json.ts';
import { normaliseSpec } from './analyse/normalise/index.ts';
import { safeUrl } from '../../log/format.ts';
import {
    baseUrlCredentialWarning,
    baseUrlOf,
    listOperations,
    securitySchemesOf,
} from './analyse/operations/index.ts';
import { groupEndpoints } from './analyse/endpoints.ts';
import { groupResources } from './analyse/resources.ts';
import { HEY_API_MARKER, runHeyApi } from './hey-api/run-hey-api.ts';
import { FileWriter, importPath } from '../../generate/index.ts';

/**
 * The logger for generation steps.
 *
 * @internal
 */
const LOG = LOGGER.child('generate');

/**
 * The fallback base URL when neither the config nor the spec gives one.
 *
 * @internal
 */
const FALLBACK_BASE_URL = 'http://localhost:3000';

/** The same for a GraphQL API, whose base URL is the one address that everything goes to. */
const FALLBACK_GRAPHQL_URL = `${FALLBACK_BASE_URL}/graphql`;

/**
 * Options for {@link generateApis}.
 *
 * @public
 */
export interface IGenerateOptions {
    /** The project root. Defaults to the current directory. */
    readonly cwd?: string;
    /** Use schema snapshots instead of downloading. */
    readonly offline?: boolean;
    /** Cancels schema loading. A cancelled download does not fall back to a snapshot. */
    readonly signal?: AbortSignal;
    /** The folder of the tests, for `generateTests`. Defaults to `tests`. */
    readonly testDir?: string | undefined;
    /** The file that the settings came from, for messages. Defaults to `playwright.config.ts`. */
    readonly configFile?: string;
}

/**
 * What a generation run did.
 *
 * @public
 */
export interface IGenerateResult {
    /** The files created or changed, relative to the project root. */
    readonly written: readonly string[];
    /** The files deleted because nothing generates them any more, relative to the project root. */
    readonly deleted: readonly string[];
    /** Things the user should know about. */
    readonly warnings: readonly string[];
}

/**
 * Lists the names that hey-api's `types.gen.ts` and `zod.gen.ts` export.
 *
 * @remarks
 * hey-api writes no `zod.gen.ts` when nothing in the spec needs a schema: no parameters, request
 * bodies, response bodies or named schemas. That API is still callable, so the file may be missing.
 *
 * @param directory - The absolute `generated/` folder.
 * @returns The exported names.
 */
async function readGeneratedExports(directory: string): Promise<Set<string>> {
    const names = new Set<string>();
    const files = ['types.gen.ts', 'zod.gen.ts'].filter(
        (file) => file !== 'zod.gen.ts' || existsSync(join(directory, file)),
    );
    for (const file of files) {
        const source = await readFile(join(directory, file), 'utf8');
        for (const match of source.matchAll(/^export (?:const|type|interface) (\w+)/gmu)) {
            const name = match[1];
            if (name !== undefined) {
                names.add(name);
            }
        }
    }
    return names;
}

/**
 * Finds the identities file. Without it, no test checks what an identity may do, so a path that the
 * settings name must exist.
 *
 * @param cwd - The absolute project root.
 * @param configured - The path in the settings, if any.
 * @returns The absolute path, or `undefined` when the settings name none and there is none in the
 *   default place.
 * @throws An `Error` when the configured file does not exist, or the file system cannot be read.
 */
async function findIdentities(
    cwd: string,
    configured: string | undefined,
): Promise<string | undefined> {
    const file = resolve(cwd, configured ?? DEFAULT_IDENTITIES_PATH);
    try {
        await stat(file);
        return file;
    } catch (error: unknown) {
        if (!isMissingPathError(error)) {
            throw error;
        }
        if (configured === undefined) {
            return undefined;
        }
        throw new Error(
            `There is no identities file at ${configured}. Correct apiOptions.identities, or remove it if the project has no identities. Nothing was written.`,
            { cause: error },
        );
    }
}

/**
 * Lists the functions that hey-api's `sdk.gen.ts` exports.
 *
 * @param directory - The absolute `generated/` folder.
 * @returns The exported function names.
 */
async function readSdkExports(directory: string): Promise<Set<string>> {
    const source = await readFile(join(directory, 'sdk.gen.ts'), 'utf8');
    return new Set(
        [...source.matchAll(/^export (?:const|function) (\w+)/gmu)].flatMap((match) =>
            match[1] === undefined ? [] : [match[1]],
        ),
    );
}

/**
 * Checks every path that a run could write, before it downloads or writes anything, so that a
 * refusal leaves the project as it was.
 *
 * @remarks
 * `auth.ts` and `test-data.ts` are the user's once they exist and are never written again, so they
 * may be links to existing files. A snapshot is checked only when the run could save one.
 *
 * @param cwd - The absolute project root.
 * @param config - The resolved config.
 * @param offline - Whether snapshots are only read.
 * @param testsFolder - The absolute folder of the generated tests.
 * @throws An `Error` when a path leaves the project or passes through a symbolic link.
 */
async function assertWriteTargets(
    cwd: string,
    config: IResolvedApiConfig,
    offline: boolean,
    testsFolder: string,
): Promise<void> {
    const targets = [join(config.output, 'index.ts')];
    // Old tests are removed from it, also when no new ones are written.
    if (existsSync(testsFolder)) {
        targets.push(testsFolder);
    }
    if (config.cleanUp !== false) {
        targets.push(join(config.output, CLEAN_UP_FILE));
    }
    for (const [slug, api] of Object.entries(config.api)) {
        const folder = join(config.output, slug);
        targets.push(
            join(folder, 'generated'),
            join(folder, 'index.ts'),
            join(folder, 'schema.ts'),
        );
        const hasTests = writesTests(config, api);
        if (hasTests) {
            targets.push(join(testsFolder, slug));
        }
        const ownFiles = listOf('auth.ts', hasTests && TEST_DATA_FILE);
        targets.push(
            ...ownFiles
                .map((file) => join(folder, file))
                .filter((file) => !existsSync(resolve(cwd, file))),
        );
        if (!offline && schemaUrlOf(api.schema) !== undefined) {
            targets.push(snapshotPathOf(slug));
        }
    }
    for (const target of targets) {
        await assertWritablePath(cwd, target);
    }
}

/**
 * The shared state of one generation run.
 *
 * @internal
 */
interface IRunContext extends ITestRun {
    /** Whether to use schema snapshots instead of downloading. */
    readonly offline: boolean;
    /** Cancels schema loading. */
    readonly signal: AbortSignal | undefined;
    /** What to send with the download of each schema that is not public, by slug. */
    readonly credentials: ReadonlyMap<string, ISchemaCredential>;
}

/**
 * Warns that generated tests use an address that nobody chose for them.
 *
 * @param url - The address, from the schema.
 * @returns The warning.
 */
function testAddressWarning(url: string): string {
    return `no baseUrl is set, so generated tests will create, change and delete data on ${safeUrl(url)}, from the spec. Set baseUrl to a test server.`;
}

/**
 * Warns about a missing server URL or credentials embedded in the one the spec gives.
 *
 * @param api - The API's config.
 * @param specUrl - The server URL from the spec, if any.
 * @param hasSecurity - Whether the spec defines or uses any security scheme.
 * @param hasTests - Whether tests that write data are generated.
 * @param note - Receives each warning.
 */
function noteBaseUrlWarnings(
    api: IResolvedApiConfig['api'][string],
    specUrl: string | undefined,
    hasSecurity: boolean,
    hasTests: boolean,
    note: (message: string) => void,
): void {
    if (api.baseUrl === undefined && specUrl === undefined) {
        note(`the spec has no absolute server URL; using ${FALLBACK_BASE_URL}. Set baseUrl.`);
    }
    const credentialWarning = baseUrlCredentialWarning(
        api.baseUrl === undefined ? specUrl : undefined,
        hasSecurity,
    );
    if (credentialWarning !== undefined) {
        note(credentialWarning);
    }
    if (hasTests && api.baseUrl === undefined && specUrl !== undefined) {
        note(testAddressWarning(specUrl));
    }
}

/**
 * One API of the config, with its schema read.
 *
 * @internal
 */
interface ILoadedApi {
    /** The API's slug. */
    readonly slug: string;
    /** The API's config. */
    readonly api: IResolvedApiConfig['api'][string];
    /** The version of the spec. */
    readonly version: TSpecVersion;
    /** The normalised spec. */
    readonly document: TJsonObject;
    /** Records a warning about the API. */
    readonly note: (message: string) => void;
}

/**
 * Passes on the warnings of a schema that was read, and notes a snapshot that it wrote.
 *
 * @param writer - Records what the run wrote.
 * @param loaded - The schema.
 * @param note - Receives each warning.
 */
function noteLoaded(
    writer: FileWriter,
    loaded: Omit<ILoadedSpec, 'document'>,
    note: (message: string) => void,
): void {
    loaded.warnings.forEach(note);
    if (loaded.snapshotPath !== undefined && loaded.snapshotChanged) {
        writer.record(loaded.snapshotPath);
    }
}

/**
 * Finds the address of a GraphQL API that has no `baseUrl`: the one that was asked for the schema.
 *
 * @param api - The API's config.
 * @param isTested - Whether tests are written that send requests there.
 * @param note - Receives a warning about the address.
 * @returns The address.
 */
function graphqlAddress(
    api: IResolvedApiConfig['api'][string],
    isTested: boolean,
    note: (message: string) => void,
): string {
    const url = schemaUrlOf(api.schema);
    if (url === undefined || isGraphqlFile(new URL(url).pathname)) {
        note(
            `the schema does not give the address of the API; using ${FALLBACK_GRAPHQL_URL}. Set baseUrl.`,
        );
        return FALLBACK_GRAPHQL_URL;
    }
    if (isTested) {
        note(testAddressWarning(url));
    }
    return url;
}

/**
 * Loads the schema of one GraphQL API.
 *
 * @param context - The shared state of the run.
 * @param slug - The API's slug.
 * @param api - The API's config.
 * @param warnings - Receives the API's warnings, prefixed with the slug.
 * @returns A function that writes the API's client and tests.
 * @throws An `Error` when `graphql` is not installed, or the schema cannot be read.
 */
async function loadGraphqlApi(
    context: IRunContext,
    slug: string,
    api: IResolvedApiConfig['api'][string],
    warnings: string[],
): Promise<() => Promise<void>> {
    const { cwd, offline, resolved, signal, credentials } = context;
    const missing = await missingGraphqlMessage(cwd);
    if (missing !== undefined) {
        throw new Error(missing);
    }
    const note = (message: string): void => {
        warnings.push(`${slug}: ${message}`);
    };
    // Imported here, not at the top: it loads an optional package.
    const { generateGraphql, loadGraphql } = await import('./graphql/index.ts');
    const credential = credentials.get(slug);
    const { schema, ...loaded } = await loadGraphql(slug, api.schema, {
        cwd,
        offline,
        signal,
        credential,
    });
    noteLoaded(context.writer, loaded, note);
    const baseUrl = api.baseUrl ?? graphqlAddress(api, writesTests(resolved, api), note);
    return async () => generateGraphql(context, { slug, api, baseUrl, schema });
}

/**
 * Loads and normalises the schema of one API. Nothing but a downloaded snapshot is written.
 *
 * @param context - The shared state of the run.
 * @param slug - The API's slug.
 * @param api - The API's config.
 * @param warnings - Receives the API's warnings, prefixed with the slug.
 * @returns The API.
 */
async function loadApi(
    context: IRunContext,
    slug: string,
    api: IResolvedApiConfig['api'][string],
    warnings: string[],
): Promise<ILoadedApi> {
    const { cwd, writer, offline, signal, credentials } = context;
    const note = (message: string): void => {
        warnings.push(`${slug}: ${message}`);
    };
    LOG.debug(`${slug}: schema source ${describeSchema(api.schema)}`);
    const loaded = await loadSpec(slug, api.schema, {
        cwd,
        offline,
        signal,
        credential: credentials.get(slug),
    });
    noteLoaded(writer, loaded, note);
    const version = detectSpecVersion(loaded.document);
    LOG.debug(`${slug}: spec version ${version}`);
    const normalised = normaliseSpec(loaded.document, version, api);
    normalised.warnings.forEach(note);
    return { slug, api, version, document: normalised.document, note };
}

/**
 * Reads everything in a folder, to tell whether writing it again changed anything.
 *
 * @param folder - The absolute folder, which may not exist yet.
 * @returns The names and contents of its files as one text.
 */
async function contentsOf(folder: string): Promise<string> {
    if (!existsSync(folder)) {
        return '';
    }
    const entries = await readdir(folder, { recursive: true, withFileTypes: true });
    const files = entries
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name))
        .sort();
    const contents = await Promise.all(files.map(async (file) => readFile(file, 'utf8')));
    return JSON.stringify([files, contents]);
}

/**
 * Tells whether hey-api wrote a file. A file that only quotes the marker belongs to the user.
 *
 * @param content - The content of the file.
 * @returns Whether one of its lines starts with the marker.
 */
function isFromHeyApi(content: string): boolean {
    return content.split('\n').some((line) => line.startsWith(HEY_API_MARKER));
}

/**
 * Checks that the folder of an API's client holds only generated files, because hey-api empties it.
 *
 * @param cwd - The project root.
 * @param folder - The folder, relative to the root. It may not exist yet.
 * @throws An `Error` that names the files somebody else wrote. Nothing has been written by then.
 */
async function assertOnlyGenerated(cwd: string, folder: string): Promise<void> {
    const root = resolve(cwd, folder);
    if (!existsSync(root)) {
        return;
    }
    const own: string[] = [];
    for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
        const file = join(entry.parentPath, entry.name);
        const isKept =
            entry.isDirectory() ||
            isSystemFile(entry.name) ||
            (entry.isFile() && isFromHeyApi(await readFile(file, 'utf8')));
        if (!isKept) {
            own.push(relative(cwd, file));
        }
    }
    if (own.length > 0) {
        throw new Error(
            `${folder} is emptied each time, but it holds files that were not generated:\n${own
                .map((file) => `  - ${file}`)
                .join(
                    '\n',
                )}\nNothing was written. Move them somewhere else, or set apiOptions.output to another folder.`,
        );
    }
}

/**
 * Suggests environment entries when a generated auth file was newly created.
 *
 * @param slug - The API's slug.
 * @param schemes - The names of the security schemes in use.
 * @param note - Reports a suggestion for this API.
 */
function suggestAuthVariables(
    slug: string,
    schemes: readonly string[],
    note: (message: string) => void,
): void {
    const missing = schemes
        .map((scheme) => authVariable(slug, scheme))
        .filter((name) => process.env[name] === undefined);
    for (const name of missing) {
        note(
            `if this client reads its credential from the environment, add \`${name}=\` to .env.example and set it in your private environment.`,
        );
    }
}

/**
 * Generates the output of one API of the config.
 *
 * @param context - The shared state of the run.
 * @param loaded - The API.
 */
async function generateOneApi(context: IRunContext, loaded: ILoadedApi): Promise<void> {
    const { cwd, resolved, writer } = context;
    const { slug, api, version, document, note } = loaded;

    const operations = listOperations(document, version);
    if (operations.length === 0) {
        note('the spec has no operations, so its client has no methods. Check the schema file.');
    }
    const { endpoints, warnings: endpointWarnings } = groupEndpoints(document, version, operations);
    endpointWarnings.forEach(note);
    const singles = endpoints.filter(({ isSingle }) => isSingle).map(({ path }) => path);
    const grouping = groupResources(operations, api.resources, new Set(singles));
    grouping.warnings.forEach(note);

    const specUrl = baseUrlOf(document, version);
    const securitySchemes = securitySchemesOf(document, version);
    const schemes = [...new Set(operations.flatMap((operation) => operation.security.flat()))];
    const hasSecurity = schemes.length > 0 || Object.keys(securitySchemes).length > 0;
    noteBaseUrlWarnings(api, specUrl, hasSecurity, writesTests(resolved, api), note);

    const directory = resolve(cwd, resolved.output, slug);
    const generated = join(directory, 'generated');
    LOG.debug(`${slug}: running hey-api into ${relative(cwd, generated)}`);
    const before = await contentsOf(generated);
    await runHeyApi(document, generated);
    if ((await contentsOf(generated)) !== before) {
        writer.record(`${relative(cwd, generated)}${sep}`);
    }

    const sdkNames = resolveSdkNames(operations, await readSdkExports(generated));
    const generatedExports = await readGeneratedExports(generated);
    await writer.writeGenerated(
        join(directory, 'index.ts'),
        renderWrapper({
            slug,
            baseUrl: api.baseUrl ?? specUrl ?? FALLBACK_BASE_URL,
            operations,
            groups: grouping.groups,
            endpoints,
            filter: api.filter ?? resolved.filter,
            includeErrorBody: api.includeErrorBody ?? resolved.includeErrorBody,
            cleanUp: api.cleanUp,
            sdkNames,
            generatedExports,
            securitySchemes,
        }),
    );
    if (schemes.length > 0) {
        const auth = join(directory, 'auth.ts');
        await writer.writeOnce(auth, renderAuth(slug, schemes, securitySchemes));
        if (writer.written.includes(relative(cwd, auth))) {
            suggestAuthVariables(slug, schemes, note);
        }
    }
    await writeTests(context, slug, {
        settings: api,
        document,
        version,
        endpoints,
        generatedExports,
    });
}

/**
 * Finds the client folders of APIs that the config no longer has. They are never deleted, because
 * they can hold the user's own test data.
 *
 * @param cwd - The project root.
 * @param output - The folder of the generated files, relative to the root.
 * @param slugs - The names of the APIs in the config.
 * @returns A warning for each such folder.
 */
async function warnAboutOldClients(
    cwd: string,
    output: string,
    slugs: readonly string[],
): Promise<readonly string[]> {
    return (await readdir(resolve(cwd, output)))
        .filter(
            (name) =>
                !slugs.includes(name) &&
                ['generated/sdk.gen.ts', 'schema.ts'].some((file) =>
                    existsSync(resolve(cwd, output, name, file)),
                ),
        )
        .map(
            (name) =>
                `${join(output, name)} belongs to an API that is no longer in the config. Move what you wrote there, then delete the folder.`,
        );
}

/**
 * Loads the schema of every API, of either kind.
 *
 * @param context - The shared state of the run.
 * @param warnings - Receives the warnings, prefixed with the slug of their API.
 * @returns For each API, a function that writes its client and tests.
 */
async function loadAll(
    context: IRunContext,
    warnings: string[],
): Promise<readonly (() => Promise<void>)[]> {
    const writeAll: (() => Promise<void>)[] = [];
    for (const [slug, api] of Object.entries(context.resolved.api)) {
        if (await isGraphqlApi(slug, api, context.cwd)) {
            writeAll.push(await loadGraphqlApi(context, slug, api, warnings));
        } else {
            const loaded = await loadApi(context, slug, api, warnings);
            writeAll.push(async () => generateOneApi(context, loaded));
        }
    }
    return writeAll;
}

/**
 * Generates types, Zod schemas, an SDK and a wrapper for every API in the config.
 *
 * @remarks
 * Writes only below the configured output folder, to the snapshot paths and, with `generateTests`,
 * below `generated/api/` in the folder of the tests. `auth.ts` and `test-data.ts` are created once
 * and never overwritten, and a file the generator did not write is
 * left alone with a warning. A file of yours in a client's `generated/` folder, or a symbolic link anywhere on a path it would write stops the run
 * before anything is written. The project root itself may be a link. Runs on Node 22.18 or
 * newer, and on Bun.
 *
 * @param settings - `api` and `apiOptions`, as given to `defineConfig`. They are validated here.
 * @param options - The project root and offline mode.
 * @returns The written files and warnings.
 * @throws An `Error` when the config is invalid, `identities` names a missing file, a schema names an identity that cannot download it, a path to be written passes through a symbolic
 *   link, a `generated/` folder holds a file of yours, or a schema cannot be loaded or is unsupported.
 *
 * @public
 */
export async function generateApis(
    settings: unknown,
    options: IGenerateOptions = {},
): Promise<IGenerateResult> {
    const resolved = parseApiSettings(settings, options.configFile);
    const cwd = resolve(options.cwd ?? process.cwd());
    const writer = new FileWriter(cwd);
    const warnings: string[] = [];
    const slugs = Object.keys(resolved.api);
    const offline = options.offline ?? false;
    const testsFolder = resolve(cwd, options.testDir ?? 'tests', GENERATED_TESTS);
    const identities = await findIdentities(cwd, resolved.identities);
    await assertWriteTargets(cwd, resolved, offline, testsFolder);
    for (const slug of slugs) {
        await assertOnlyGenerated(cwd, join(resolved.output, slug, 'generated'));
    }

    const context: IRunContext = {
        cwd,
        resolved,
        identities,
        writer,
        offline,
        signal: options.signal,
        credentials: await schemaCredentials(resolved.api, identities, { cwd, offline }),
        testsFolder,
    };
    // Every schema is read first, so that one that fails leaves no API half written.
    for (const write of await loadAll(context, warnings)) {
        await write();
    }

    // Also when `generateTests` is off, so that tests from an earlier run do not go on running.
    const folders = new Set(
        Object.entries(resolved.api)
            .filter(([, api]) => writesTests(resolved, api))
            .map(([slug]) => join(testsFolder, slug)),
    );
    await writer.removeStale(testsFolder, (path) => folders.has(path));
    await writer.writeGenerated(
        join(cwd, resolved.output, 'index.ts'),
        renderRegistry(
            slugs,
            identities === undefined
                ? undefined
                : importPath(resolve(cwd, resolved.output), identities),
            resolved.cleanUp,
        ),
    );
    if (resolved.cleanUp !== false) {
        await writer.writeGenerated(join(cwd, resolved.output, CLEAN_UP_FILE), renderCleanUp());
    }
    return {
        written: writer.written,
        deleted: writer.deleted,
        warnings: [
            ...warnings,
            ...writer.warnings,
            ...(await warnAboutOldClients(cwd, resolved.output, slugs)),
        ],
    };
}
