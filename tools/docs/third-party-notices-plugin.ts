import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, sep } from 'node:path';
import type { Plugin } from '@docusaurus/types';

/** Name of the file written to the root of the built site. */
const OUTPUT_FILE = 'third-party-notices.txt';

/** Name under which the webpack hook is registered. */
const HOOK_NAME = 'ThirdPartyNotices';

/** Matches licence, copying and notice files, with or without an extension or suffix. */
const LEGAL_FILE = /^(licen[cs]e|copying|notice)($|[.-])/i;

/** Matches the legal files that only give attributions, so do not count as a licence text. */
const NOTICE_FILE = /^notice/i;

/** Line drawn between two packages in the output. */
const SEPARATOR = '='.repeat(80);

/** A third-party package whose code is part of the built site. */
interface IPackage {
    /** Package name from its manifest. */
    readonly name: string;
    /** Package version from its manifest. */
    readonly version: string;
    /** Folder that holds the manifest. */
    readonly directory: string;
    /** The parsed manifest. */
    readonly manifest: Readonly<Record<string, unknown>>;
}

/** The parts of a webpack module this plugin reads. */
interface IBundledModule {
    /** Kind of module, such as `runtime` for code that webpack writes itself. */
    readonly type: string;
    /** Path of the file behind the module, or `null` when there is none. */
    readonly nameForCondition: () => string | null;
}

/** Narrows parsed JSON to an object whose properties can be read. */
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Reads a manifest entry written either as a string or as an object, such as `author`,
 * `repository` or a licence in its older form.
 */
const readText = (value: unknown, key: string): string | undefined => {
    const text = isRecord(value) ? value[key] : value;
    return typeof text === 'string' && text !== '' ? text : undefined;
};

/** Narrows an entry from a chunk, or from inside a merged module, to a module. */
const isBundledModule = (value: unknown): value is IBundledModule =>
    isRecord(value) &&
    typeof value['type'] === 'string' &&
    typeof value['nameForCondition'] === 'function';

/** The declared licence identifier, including the older `licenses` list. */
const readLicence = (manifest: IPackage['manifest']): string | undefined => {
    const { license, licenses } = manifest;
    const declared: readonly unknown[] = Array.isArray(licenses) ? licenses : [license];
    const identifiers = declared.flatMap((entry) => readText(entry, 'type') ?? []);
    return identifiers.length > 0 ? identifiers.join(' OR ') : undefined;
};

/** The package described by the manifest in a folder, if it has both a name and a version. */
const readPackage = (directory: string): IPackage | undefined => {
    const path = join(directory, 'package.json');
    if (!existsSync(path)) {
        return undefined;
    }
    const manifest: unknown = JSON.parse(readFileSync(path, 'utf8'));
    if (!isRecord(manifest)) {
        return undefined;
    }
    const { name, version } = manifest;
    return typeof name === 'string' && typeof version === 'string'
        ? { name, version, directory, manifest }
        : undefined;
};

/** The nearest package at or above a folder. Nested manifests that only set options are skipped. */
const findPackage = (directory: string): IPackage | undefined => {
    const parent = dirname(directory);
    return readPackage(directory) ?? (parent === directory ? undefined : findPackage(parent));
};

/**
 * The installed packages that own the bundled files, once each, sorted by name then version.
 * Files outside `node_modules` belong to this repository and are left out.
 */
const collectPackages = (files: ReadonlySet<string>): IPackage[] => {
    const packages = new Map<string, IPackage>();
    for (const file of files) {
        // Bun links packages from its own store, so links are followed first.
        const path = existsSync(file) ? realpathSync(file) : undefined;
        if (path?.includes(`${sep}node_modules${sep}`)) {
            const owner = findPackage(dirname(path));
            if (owner) {
                // A space sorts before any character of a name, so this key orders correctly.
                packages.set(`${owner.name} ${owner.version}`, owner);
            }
        }
    }
    return [...packages.keys()].sort().flatMap((key) => packages.get(key) ?? []);
};

/** One package's entry: its details followed by the full text of its legal files. */
const describePackage = ({ name, version, directory, manifest }: IPackage): string => {
    const files = readdirSync(directory, { withFileTypes: true })
        .filter((entry) => entry.isFile() && LEGAL_FILE.test(entry.name))
        .map((entry) => entry.name)
        .sort();
    const licence = readLicence(manifest);
    const hasLicenceFile = files.some((file) => !NOTICE_FILE.test(file));
    if (licence === undefined && !hasLicenceFile) {
        throw new Error(
            `Third-party notices: ${name}@${version} is bundled into the site but declares no ` +
                `licence and ships no licence file (${directory}). Find out its terms before ` +
                'publishing, or stop using it.',
        );
    }
    const repository = readText(manifest['repository'], 'url');
    const homepage = readText(manifest['homepage'], 'url');
    const author = readText(manifest['author'], 'name');
    const details = [
        `${name} ${version}`,
        `Licence: ${licence ?? 'not declared (see the text below)'}`,
        ...(repository === undefined ? [] : [`Repository: ${repository}`]),
        ...(homepage === undefined ? [] : [`Homepage: ${homepage}`]),
        ...(hasLicenceFile
            ? []
            : [
                  ...(author === undefined ? [] : [`Author: ${author}`]),
                  'This package ships no licence file.',
              ]),
    ];
    const texts = files.map((file) =>
        readFileSync(join(directory, file), 'utf8').replaceAll('\r\n', '\n').trim(),
    );
    return [details.join('\n'), ...texts].join('\n\n');
};

/** The whole notices file. It holds no paths or dates, so equal builds give equal files. */
const renderNotices = (packages: readonly IPackage[]): string => {
    const heading =
        'Third-party notices\n\nThis site includes code from the packages listed below.';
    return `${[heading, ...packages.map(describePackage)].join(`\n\n${SEPARATOR}\n\n`)}\n`;
};

/**
 * The folder of the webpack that Docusaurus builds with. Its runtime code is written into the
 * bundle without appearing as a module file, and this workspace does not depend on it directly.
 */
const findWebpack = (): string =>
    createRequire(require.resolve('@docusaurus/core/package.json')).resolve('webpack/package.json');

/** Adds the files behind one module of a chunk to the set. */
const addFiles = (entry: unknown, files: Set<string>): void => {
    // Scope hoisting merges several modules into one, which then lists them.
    const parts: readonly unknown[] =
        isRecord(entry) && Array.isArray(entry['modules']) ? entry['modules'] : [entry];
    for (const part of parts.filter(isBundledModule)) {
        const file = part.nameForCondition();
        if (file !== null) {
            files.add(file);
        } else if (part.type === 'runtime') {
            files.add(findWebpack());
        }
    }
};

/**
 * Docusaurus plugin: writes the copyright and licence notices of every package bundled into the
 * site to `third-party-notices.txt`.
 *
 * @remarks
 * The minifier keeps only the comments marked as licences, so most bundled packages would
 * otherwise be redistributed without their notices. The packages are taken from the client
 * build's chunks, because that is the code visitors download.
 *
 * @returns The plugin. The build fails if a bundled package has neither a declared licence nor a
 * licence file.
 */
export const thirdPartyNoticesPlugin = (): Plugin => {
    /** Files behind the modules in the client build's chunks. */
    const files = new Set<string>();

    return {
        name: 'third-party-notices',
        configureWebpack: (_config, isServer) => ({
            plugins: isServer
                ? []
                : [
                      {
                          apply: (compiler) => {
                              compiler.hooks.afterEmit.tap(HOOK_NAME, ({ chunks, chunkGraph }) => {
                                  files.clear();
                                  for (const chunk of chunks) {
                                      for (const entry of chunkGraph.getChunkModulesIterable(
                                          chunk,
                                      )) {
                                          addFiles(entry, files);
                                      }
                                  }
                              });
                          },
                      },
                  ],
        }),
        postBuild: async ({ outDir }) => {
            const packages = collectPackages(files);
            if (packages.length === 0) {
                throw new Error('Third-party notices: no bundled packages were found.');
            }
            writeFileSync(join(outDir, OUTPUT_FILE), renderNotices(packages));
            return Promise.resolve();
        },
    };
};
