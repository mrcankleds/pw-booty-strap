// Keeps the file that exports the page objects up to date, for projects that say with a pattern where
// they are. Everything else reads that file, whoever wrote it.

import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import {
    GENERATED_MARKER,
    importPath,
    isGenerated,
    quote,
    type FileWriter,
} from '../generate/index.ts';
import { assertWritablePath } from '../lib/files/index.ts';
import { matchesPattern, type IPagePattern } from './page-pattern.ts';
import { shownPath, type IUiProject } from './project-files.ts';

/** Files that a wide pattern, such as `*.ts`, finds beside page objects. */
const OTHER_FILES = /^(?:index|page-data)\.\w+$|\.(?:d|spec|test)\.\w+$/u;

/** What follows the name of a constant that is a page object: `definePage`, or a class. */
const PAGE_VALUE = String.raw`\s*(?::[^=]+)?=\s*(?:(?:[\w$]+\.)?definePage|class)\b`;

/** A class, or a constant that holds one. */
const CLASS = String.raw`(?:(?:abstract\s+)?class|const(?=\s+[\w$]+${PAGE_VALUE}))\s+(?<name>[\w$]+)`;

/** Finds the classes that a module exports by name, or declares when it is CommonJS. */
const CLASSES = {
    commonJs: new RegExp(`^${CLASS}`, 'gmu'),
    module: new RegExp(String.raw`^export\s+${CLASS}`, 'gmu'),
} as const;

/** The parts of a project that this module uses. */
type TIndexedProject = Pick<IUiProject, 'cwd' | 'pages'> & {
    /** Which files hold the page objects. */
    readonly pattern: IPagePattern;
};

/** A file with page objects. */
interface IPageFile {
    /** Its absolute path. */
    readonly path: string;
    /** The names of the classes that it exports. */
    readonly classes: readonly string[];
    /** Whether it exports them with `module.exports`. */
    readonly isCommonJs: boolean;
}

/**
 * Reads the files that a pattern finds.
 *
 * @param project - The project's files.
 * @returns The files, in the order of their paths.
 */
async function pageFiles(project: TIndexedProject): Promise<readonly IPageFile[]> {
    const { pages, pattern } = project;
    const folder = dirname(pages);
    const entries = existsSync(folder)
        ? await readdir(folder, { recursive: pattern.isDeep, withFileTypes: true })
        : [];
    const paths = entries
        .filter(
            (entry) =>
                entry.isFile() &&
                matchesPattern(pattern, entry.name) &&
                !OTHER_FILES.test(entry.name),
        )
        .map((entry) => join(entry.parentPath, entry.name))
        .sort();
    return Promise.all(
        paths.map(async (path) => {
            const text = await readFile(path, 'utf8');
            const isCommonJs = extname(path) === '.cjs' || /\bmodule\.exports\b/u.test(text);
            const found = text.matchAll(isCommonJs ? CLASSES.commonJs : CLASSES.module);
            const classes = [...found].flatMap(({ groups }) => groups?.['name'] ?? []);
            return { path, classes, isCommonJs };
        }),
    );
}

/**
 * Finds where each page object is.
 *
 * @param project - The project's files.
 * @returns The absolute path of the file of each class, by the name of the class.
 * @throws An `Error` when two files export the same name, because only one of them could be used.
 *
 * @internal
 */
export async function pageClasses(project: TIndexedProject): Promise<ReadonlyMap<string, string>> {
    const found = new Map<string, string>();
    for (const { path, classes } of await pageFiles(project)) {
        for (const name of classes) {
            const other = found.get(name);
            if (other !== undefined) {
                throw new Error(
                    `${shownPath(project.cwd, other)} and ${shownPath(project.cwd, path)} both export ${name}. Rename one of them.`,
                );
            }
            found.set(name, path);
        }
    }
    return found;
}

/**
 * Checks that the file with the exports may be written.
 *
 * @param project - The project's files.
 * @throws An `Error` when the user wrote it.
 *
 * @internal
 */
export async function assertIndexIsOurs(project: TIndexedProject): Promise<void> {
    const { cwd, pages, pattern } = project;
    await assertWritablePath(cwd, pages);
    if (existsSync(pages) && !isGenerated(await readFile(pages, 'utf8'))) {
        const file = shownPath(cwd, pages);
        throw new Error(
            `${file} is yours, so it was left alone, but \`ui.pages\` is a pattern, which needs to write it. Use \`pages: '${file}'\` to keep it, or delete it to have it written from ${pattern.text}.`,
        );
    }
}

/**
 * Writes the file that exports every page object that the pattern finds.
 *
 * @param project - The project's files.
 * @param writer - Writes the file.
 * @returns Whether it finds any. Without one, nothing is written.
 * @throws An `Error` when two files export the same name, or the file is the user's.
 *
 * @internal
 */
export async function writePageIndex(
    project: TIndexedProject,
    writer: FileWriter,
): Promise<boolean> {
    const { pages } = project;
    await assertIndexIsOurs(project);
    const files = await pageFiles(project);
    if (files.length === 0) {
        return false;
    }
    await pageClasses(project);
    const imports = files.map(({ path }) => quote(importPath(dirname(pages), path)));
    const isCommonJs = extname(pages) === '.cjs' || files.some((file) => file.isCommonJs);
    await writer.writeGenerated(
        pages,
        [
            GENERATED_MARKER,
            ...(isCommonJs
                ? ['module.exports = {', ...imports.map((path) => `    ...require(${path}),`), '};']
                : imports.map((path) => `export * from ${path};`)),
            '',
        ].join('\n'),
    );
    return true;
}
