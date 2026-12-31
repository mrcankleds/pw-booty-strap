// Writes the first drafts of page objects, from what the running pages show.

import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { FileWriter, importPath, quote } from '../../generate/index.ts';
import type { IPageLook } from '../../lib/page-draft.ts';
import { assertWritablePath } from '../../lib/files/index.ts';
import { LOGGER } from '../../log/index.ts';
import { assertIndexIsOurs, pageClasses, writePageIndex } from '../page-index.ts';
import { shownPath, type IUiProject } from '../project-files.ts';
import {
    renderDraft,
    renderPythonDraft,
    renderPythonTests,
    type IPythonTests,
} from './emit/index.ts';
import { lookAt, type ILookOptions } from './look/index.ts';
import { fileNameOf, matchingFileName, pythonFileName } from './naming.ts';

/**
 * The languages that a draft can be in, with what writes it.
 *
 * @internal
 */
export const DRAFT_LANGUAGES = {
    typescript: renderDraft,
    python: renderPythonDraft,
} as const satisfies Record<string, (className: string, look: IPageLook) => string>;

/**
 * A language that a draft can be in.
 *
 * @internal
 */
export type TDraftLanguage = keyof typeof DRAFT_LANGUAGES;

/**
 * A page to draft.
 *
 * @internal
 */
export interface IPageToDraft {
    /** Its address, as the user typed it. */
    readonly address: string;
    /** The name of the page object. */
    readonly className: string;
}

/**
 * One draft.
 *
 * @internal
 */
export interface IDraft {
    /** The file, relative to the project root. */
    readonly file: string;
    /** The file with its tests, relative to the project root, when there is one. */
    readonly testFile: string | undefined;
    /** The line that exports it, or `undefined` when that was written too. */
    readonly exportLine: string | undefined;
    /** How many things were left out, by reason. */
    readonly leftOut: IPageLook['leftOut'];
}

/**
 * What `draft` did.
 *
 * @internal
 */
export interface IDraftResult {
    /** The files written, relative to the project root. */
    readonly written: readonly string[];
    /** The drafts. */
    readonly drafts: readonly IDraft[];
    /** Why other pages have no draft. */
    readonly problems: readonly string[];
    /** The file that exports the page objects, relative to the project root. */
    readonly pages: string;
    /** Whether that file is there. */
    readonly hasPages: boolean;
}

/**
 * What to write for each page.
 *
 * @internal
 */
export interface IDraftFormat {
    /** The language. */
    readonly language: TDraftLanguage;
    /** The tests to write too, in Python only. `generate-ui` writes those in TypeScript. */
    readonly tests: IPythonTests | undefined;
}

/** The files of one draft. Every path is absolute. */
interface IDraftFiles {
    /** The page object. */
    readonly file: string;
    /** Its tests, when they are wanted. */
    readonly testFile: string | undefined;
}

/** Where a new page object would go, or what is in the way of it. */
type TPlace = { readonly file: string } | { readonly problem: string };

/**
 * Finds what is in the way of a new file.
 *
 * @param cwd - The project root.
 * @param file - The file.
 * @param className - The page object that goes there.
 * @returns The place.
 */
function newFile(cwd: string, file: string, className: string): TPlace {
    return existsSync(file)
        ? {
              problem: `${shownPath(cwd, file)} exists already, so nothing was written. ${otherName(className)}`,
          }
        : { file };
}

/**
 * Suggests another name for a page object.
 *
 * @param className - The name that is taken.
 * @returns The sentence.
 */
function otherName(className: string): string {
    return `Choose another name, such as --name New${className}.`;
}

/**
 * Finds where new page objects go, and what is in the way of them.
 *
 * @param files - The project's files.
 * @param language - The language of the page objects.
 * @returns A function that finds the place of one page object, by its name.
 * @throws An `Error` when the file with the exports cannot be written.
 *
 * @internal
 */
export async function findPlaces(
    files: IUiProject,
    language: TDraftLanguage,
): Promise<(className: string) => TPlace> {
    const { cwd, pages, pattern } = files;
    const folder = dirname(pages);
    if (language === 'python') {
        return (className) => newFile(cwd, join(folder, pythonFileName(className)), className);
    }
    const others = existsSync(folder) ? await readdir(folder) : [];
    const exported = existsSync(pages) ? await readFile(pages, 'utf8') : '';
    let classes: ReadonlyMap<string, string> = new Map();
    if (pattern !== undefined) {
        await assertIndexIsOurs({ ...files, pattern });
        classes = await pageClasses({ ...files, pattern });
    }
    return (className) => {
        const name =
            pattern === undefined
                ? fileNameOf(className, others, extname(pages))
                : matchingFileName(className, pattern);
        const place = newFile(cwd, join(folder, name), className);
        if ('problem' in place) {
            return place;
        }
        const isExported = new RegExp(`\\b${className}\\b`, 'u').test(exported);
        const owner = classes.get(className) ?? (isExported ? pages : undefined);
        return owner === undefined
            ? place
            : {
                  problem: `${shownPath(cwd, owner)} has a ${className} already, so nothing was written. ${otherName(className)}`,
              };
    };
}

/**
 * Finds the places for a new page object and its tests.
 *
 * @param cwd - The project root.
 * @param place - The place of the page object.
 * @param className - Its name.
 * @param tests - The tests to write too.
 * @returns The places. The first is that of the page object.
 */
function placesOf(
    cwd: string,
    place: TPlace,
    className: string,
    tests: IPythonTests | undefined,
): readonly TPlace[] {
    return tests === undefined
        ? [place]
        : [place, newFile(cwd, join(tests.folder, `test_${pythonFileName(className)}`), className)];
}

/**
 * Checks that nothing is in the way of the new files, before any page is opened.
 *
 * @param files - The project's files.
 * @param wanted - The pages to draft.
 * @param format - What to write for each.
 * @returns The files of each, in the same order.
 * @throws An `Error` that lists everything that is in the way.
 */
async function freeFiles(
    files: IUiProject,
    wanted: readonly IPageToDraft[],
    format: IDraftFormat,
): Promise<readonly IDraftFiles[]> {
    const { cwd } = files;
    const placeOf = await findPlaces(files, format.language);
    const byName = new Map<string, string>();
    const problems: string[] = [];
    const free: IDraftFiles[] = [];
    for (const { address, className } of wanted) {
        const same = byName.get(className);
        byName.set(className, address);
        if (same !== undefined) {
            problems.push(
                `${same} and ${address} would both be called ${className}. Draft one of them on its own, with --name.`,
            );
            continue;
        }
        const places = placesOf(cwd, placeOf(className), className, format.tests);
        problems.push(...places.flatMap((place) => ('problem' in place ? [place.problem] : [])));
        const [file, testFile] = places.flatMap((place) => ('file' in place ? [place.file] : []));
        if (file !== undefined) {
            free.push({ file, testFile });
        }
    }
    if (problems.length > 0) {
        throw new Error(problems.join('\n'));
    }
    for (const file of free.flatMap((each) => [each.file, each.testFile ?? each.file])) {
        await assertWritablePath(cwd, file);
    }
    return free;
}

/**
 * Writes the line that exports a new page object, in the way that the project's other ones are.
 *
 * @param className - The page object.
 * @param path - The import path of its file.
 * @param pages - What the file with the exports has so far.
 * @returns The line.
 */
function exportLineOf(className: string, path: string, pages: string): string {
    return /\bmodule\.exports\b/u.test(pages)
        ? `module.exports.${className} = require(${quote(path)}).${className};`
        : `export { ${className} } from ${quote(path)};`;
}

/**
 * Prepares the lines that export new page objects.
 *
 * @param files - The project's files.
 * @param language - The language of the page objects.
 * @returns A function that writes the line of one, or `undefined` when the user has none to add: the
 * file with the exports is generated, or the language has no such file.
 */
async function findExportLines(
    files: IUiProject,
    language: TDraftLanguage,
): Promise<(className: string, file: string) => string | undefined> {
    const { pages, pattern } = files;
    if (language !== 'typescript' || pattern !== undefined) {
        return () => undefined;
    }
    const exported = existsSync(pages) ? await readFile(pages, 'utf8') : '';
    return (className, file) => exportLineOf(className, importPath(dirname(pages), file), exported);
}

/**
 * Writes one page object, and its tests when they are wanted.
 *
 * @param writer - What writes the files.
 * @param place - Where they go.
 * @param className - The name of the page object.
 * @param look - What was on the page.
 * @param format - What to write.
 */
async function writeDraft(
    writer: FileWriter,
    place: IDraftFiles,
    className: string,
    look: IPageLook,
    format: IDraftFormat,
): Promise<void> {
    const { language, tests } = format;
    await writer.writeOnce(place.file, DRAFT_LANGUAGES[language](className, look));
    if (tests !== undefined && place.testFile !== undefined) {
        await writer.writeOnce(place.testFile, renderPythonTests(className, look, tests));
    }
}

/**
 * Writes the first drafts of page objects. A page that cannot be seen does not stop the others.
 *
 * @param files - The project's files.
 * @param options - How to open the pages.
 * @param wanted - The pages.
 * @param format - What to write for each.
 * @returns What was written, and what is left to do.
 * @throws An `Error` when something is in the way, or Playwright cannot open any page.
 *
 * @internal
 */
export async function draftPages(
    files: IUiProject,
    options: ILookOptions,
    wanted: readonly IPageToDraft[],
    format: IDraftFormat,
): Promise<IDraftResult> {
    const { cwd, pages, pattern } = files;
    const { language } = format;
    const free = await freeFiles(files, wanted, format);
    const addresses = wanted.map(({ address }) => address);
    LOGGER.info(
        `Opening ${addresses.join(', ')} to see what is on ${wanted.length === 1 ? 'it' : 'them'}…`,
    );
    const looks = await lookAt(files, options, addresses);
    const exportLine = await findExportLines(files, language);
    const writer = new FileWriter(cwd);
    const drafts: IDraft[] = [];
    const problems: string[] = [];
    for (const [index, { className }] of wanted.entries()) {
        const look = looks[index];
        const place = free[index];
        if (place === undefined || look === undefined) {
            continue;
        }
        if (typeof look === 'string') {
            problems.push(look);
            continue;
        }
        const { file, testFile } = place;
        await writeDraft(writer, place, className, look, format);
        drafts.push({
            file: shownPath(cwd, file),
            testFile: testFile === undefined ? undefined : shownPath(cwd, testFile),
            exportLine: exportLine(className, file),
            leftOut: look.leftOut,
        });
    }
    if (language === 'typescript' && pattern !== undefined && drafts.length > 0) {
        await writePageIndex({ ...files, pattern }, writer);
    }
    return {
        written: writer.written.map((file) => shownPath(cwd, resolve(cwd, file))),
        drafts,
        problems,
        pages: shownPath(cwd, pages),
        hasPages: existsSync(pages),
    };
}
