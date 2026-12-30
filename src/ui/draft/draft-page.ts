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
import { renderDraft } from './emit-draft.ts';
import { lookAt, type ILookOptions } from './look.ts';
import { fileNameOf, matchingFileName } from './naming.ts';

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

/** Where a new page object would go, or what is in the way of it. */
type TPlace = { readonly file: string } | { readonly problem: string };

/**
 * Finds where new page objects go, and what is in the way of them.
 *
 * @param files - The project's files.
 * @returns A function that finds the place of one page object, by its name.
 * @throws An `Error` when the file with the exports cannot be written.
 *
 * @internal
 */
export async function findPlaces(files: IUiProject): Promise<(className: string) => TPlace> {
    const { cwd, pages, pattern } = files;
    const folder = dirname(pages);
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
        const file = join(folder, name);
        const other = `Choose another name, such as --name New${className}.`;
        if (existsSync(file)) {
            return {
                problem: `${shownPath(cwd, file)} exists already, so nothing was written. ${other}`,
            };
        }
        const isExported = new RegExp(`\\b${className}\\b`, 'u').test(exported);
        const owner = classes.get(className) ?? (isExported ? pages : undefined);
        return owner === undefined
            ? { file }
            : {
                  problem: `${shownPath(cwd, owner)} has a ${className} already, so nothing was written. ${other}`,
              };
    };
}

/**
 * Checks that nothing is in the way of the new page objects, before any page is opened.
 *
 * @param files - The project's files.
 * @param wanted - The pages to draft.
 * @returns The absolute path of the file of each, in the same order.
 * @throws An `Error` that lists everything that is in the way.
 */
async function freeFiles(
    files: IUiProject,
    wanted: readonly IPageToDraft[],
): Promise<readonly string[]> {
    const placeOf = await findPlaces(files);
    const byName = new Map<string, string>();
    const problems: string[] = [];
    const free: string[] = [];
    for (const { address, className } of wanted) {
        const place = placeOf(className);
        const same = byName.get(className);
        byName.set(className, address);
        if (same !== undefined) {
            problems.push(
                `${same} and ${address} would both be called ${className}. Draft one of them on its own, with --name.`,
            );
        } else if ('problem' in place) {
            problems.push(place.problem);
        } else {
            await assertWritablePath(files.cwd, place.file);
            free.push(place.file);
        }
    }
    if (problems.length > 0) {
        throw new Error(problems.join('\n'));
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
 * Writes the first drafts of page objects. A page that cannot be seen does not stop the others.
 *
 * @param files - The project's files.
 * @param options - How to open the pages.
 * @param wanted - The pages.
 * @returns What was written, and what is left to do.
 * @throws An `Error` when something is in the way, or Playwright cannot open any page.
 *
 * @internal
 */
export async function draftPages(
    files: IUiProject,
    options: ILookOptions,
    wanted: readonly IPageToDraft[],
): Promise<IDraftResult> {
    const { cwd, pages, pattern } = files;
    const free = await freeFiles(files, wanted);
    const addresses = wanted.map(({ address }) => address);
    LOGGER.info(
        `Opening ${addresses.join(', ')} to see what is on ${wanted.length === 1 ? 'it' : 'them'}…`,
    );
    const looks = await lookAt(files, options, addresses);
    const hasPages = existsSync(pages);
    const exported = hasPages ? await readFile(pages, 'utf8') : '';
    const writer = new FileWriter(cwd);
    const drafts: IDraft[] = [];
    const problems: string[] = [];
    for (const [index, { className }] of wanted.entries()) {
        const look = looks[index];
        const file = free[index];
        if (file === undefined || look === undefined) {
            continue;
        }
        if (typeof look === 'string') {
            problems.push(look);
            continue;
        }
        await writer.writeOnce(file, renderDraft(className, look));
        drafts.push({
            file: shownPath(cwd, file),
            exportLine:
                pattern === undefined
                    ? exportLineOf(className, importPath(dirname(pages), file), exported)
                    : undefined,
            leftOut: look.leftOut,
        });
    }
    if (pattern !== undefined && drafts.length > 0) {
        await writePageIndex({ ...files, pattern }, writer);
    }
    return {
        written: writer.written.map((file) => shownPath(cwd, resolve(cwd, file))),
        drafts,
        problems,
        pages: shownPath(cwd, pages),
        hasPages,
    };
}
