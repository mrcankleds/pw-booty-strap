import { expect, test } from 'bun:test';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const SITE = 'tools/docs';
const GUIDES = 'docusaurus-plugin-content-docs-guides/current';
const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8');
const list = (pattern: string): string[] =>
    globSync(pattern, { cwd: ROOT })
        .map((file) => file.replaceAll('\\', '/'))
        .toSorted();

/** The folders of the languages, such as `es`, and the ones that the menu offers. */
const FOLDERS = list(`${SITE}/i18n/*`).map((folder) => folder.slice(`${SITE}/i18n/`.length));
const OFFERED = [...read(`${SITE}/languages.ts`).matchAll(/^ {4}'?([\w-]+)'?: '/gmu)].map(
    ([, language = '']) => language,
);

/** The names of the texts in a translation file. */
const keysOf = (file: string): string[] => Object.keys(JSON.parse(read(file)) as object).toSorted();

/** The texts that the site's own pages and components mark for translation. */
const TEXTS = list(`${SITE}/src/**/*.tsx`).flatMap((file) => {
    const source = read(file);
    const called = [...source.matchAll(/translate\(\{\s*message:\s*'([^']+)'/gu)];
    const written = [...source.matchAll(/<Translate>([^<{]+)<\/Translate>/gu)];
    // A text with a part to fill in: `<Translate values={…}>{'{start} your tests'}</Translate>`.
    const filled = [...source.matchAll(/>\s*\{\s*'([^']+)'\s*\}\s*<\/Translate>/gu)];
    return [...called, ...written, ...filled].map(([, text = '']) =>
        text.replaceAll(/\s+/gu, ' ').trim(),
    );
});

/** The blocks of code of a guide, and the ids that links to its sections use. */
const codeOf = (guide: string): string[] =>
    [...guide.matchAll(/^ *```[^]*?^ *```$/gmu)].map(([block]) => block);
const idOf = (title: string): string =>
    title
        .toLowerCase()
        .replaceAll(/[^\w -]/gu, '')
        .replaceAll(' ', '-');

test('the menu offers English and every language that has a folder, each with a flag', () => {
    expect(OFFERED.filter((language) => language !== 'en').toSorted()).toEqual(FOLDERS);
    expect(list(`${SITE}/static/img/flags/*`)).toEqual(
        OFFERED.map((language) => `${SITE}/static/img/flags/${language}.svg`).toSorted(),
    );
    expect(FOLDERS.length).toBeGreaterThan(0);
});

for (const language of FOLDERS) {
    const folder = `${SITE}/i18n/${language}`;

    test(`the pages of the site are translated in full: ${language}`, () => {
        const known = keysOf(`${folder}/code.json`);
        expect(TEXTS.length).toBeGreaterThan(30);
        // A changed English text needs its translation again: change the key in `code.json` too.
        expect(TEXTS.filter((text) => !known.includes(text))).toEqual([]);
        expect(known.filter((key) => !key.startsWith('theme.') && !TEXTS.includes(key))).toEqual(
            [],
        );
    });

    test(`the languages have the same texts: ${language}`, () => {
        for (const file of list(`${SITE}/i18n/${FOLDERS[0]}/**/*.json`)) {
            const same = file.replace(`/i18n/${FOLDERS[0]}/`, `/i18n/${language}/`);
            expect(keysOf(same)).toEqual(keysOf(file));
        }
    });

    for (const file of list(`${folder}/${GUIDES}/*.md`)) {
        const name = file.slice(file.lastIndexOf('/') + 1);
        test(`a translated guide has the code and sections of the English one: ${language}/${name}`, () => {
            const [translated, english] = [read(file), read(`docs/${name}`)];
            expect(codeOf(translated)).toEqual(codeOf(english));
            const prose = english.replaceAll(/^ *```[^]*?^ *```$/gmu, '');
            const ids = [...prose.matchAll(/^##+ (.+)$/gmu)].map(([, title = '']) => idOf(title));
            const own = [...translated.matchAll(/^##+ .+ \{#([\w-]+)\}$/gmu)].map(([, id]) => id);
            expect(own).toEqual(ids);
            // The rows of the tables name the same flags and guides.
            const rowsOf = (text: string): number => text.match(/^\|/gmu)?.length ?? 0;
            expect(rowsOf(translated)).toBe(rowsOf(english));
        });
    }
}
