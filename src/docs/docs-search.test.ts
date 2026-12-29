import { expect, test } from 'bun:test';
import { globSync } from 'node:fs';
import { join } from 'node:path';
import { GUIDES, searchMetadataOf } from '../../tools/docs/site/search-metadata.mts';

const ROOT = join(import.meta.dir, '../..');

/** A page of the API reference, with these lines below its heading and import. */
const apiPage = (...lines: string[]): string =>
    ['# Class: Button', "```ts\nimport { Button } from 'pw-booty-strap/pom';\n```", ...lines].join(
        '\n\n',
    );

const descriptionOf = (...lines: string[]): string | undefined =>
    searchMetadataOf('/site/docs/api/pom/atoms/button.md', apiPage(...lines))['description'];

test('every guide has a search title and description of its own, short enough to be shown', () => {
    expect(Object.keys(GUIDES).sort()).toEqual(
        globSync('*.md', { cwd: join(ROOT, 'docs') }).sort(),
    );
    const entries = Object.values(GUIDES);
    expect(new Set(entries.map(({ title }) => title)).size).toBe(entries.length);
    expect(new Set(entries.map(({ description }) => description)).size).toBe(entries.length);
    for (const { title, description } of entries) {
        // A result shows about 60 characters, and the name of the package follows the title.
        expect(title.length).toBeLessThanOrEqual(48);
        expect(description.length).toBeLessThanOrEqual(160);
    }
});

test('a guide keeps its short heading in the menu, also on Windows', () => {
    const expected = { ...GUIDES['tags.md'], sidebar_label: 'Tags' };
    expect(searchMetadataOf('/repo/docs/tags.md', '# Tags\n\nText.')).toEqual(expected);
    expect(searchMetadataOf(String.raw`C:\repo\docs\tags.md`, '# Tags\n\nText.')).toEqual(expected);
    expect(searchMetadataOf('/repo/docs/unknown.md', '# Unknown')).toEqual({});
});

test('a reference page is described by its first real paragraph, as plain text', () => {
    expect(
        descriptionOf(
            'Extends [Element](element.md)',
            'A wrapper for a `<button>`,\nsee [Element](element.md).',
            'More.',
        ),
    ).toBe('A wrapper for a <button>, see Element.');
    expect(descriptionOf('## Usage {#usage}', '**Overload 1**', 'Logs in.')).toBe('Logs in.');
    expect(descriptionOf('Extends [Element](element.md)')).toBeUndefined();
    expect(descriptionOf('Extends a `test` with logins.')).toBe('Extends a test with logins.');
});

test('a long description ends after a sentence, or after a word', () => {
    expect(descriptionOf(`Short one. ${'word '.repeat(40)}end.`)).toBe('Short one.');
    const cut = descriptionOf(`${'word '.repeat(40)}end.`) ?? '';
    expect(cut).toEndWith('word…');
    expect(cut.length).toBeLessThanOrEqual(160);
});

test('pages with the same heading have different search titles', () => {
    const titleOf = (page: string): string | undefined =>
        searchMetadataOf(`/site/docs/api/${page}.md`, '# Fixtures\n\nText.')['title'];
    expect(titleOf('api/fixtures')).toBe('Fixtures - API Testing');
    expect(titleOf('auth/fixtures')).toBe('Fixtures - Authentication');
    expect(titleOf('auth/index')).toBe('Fixtures - API Reference');
});
