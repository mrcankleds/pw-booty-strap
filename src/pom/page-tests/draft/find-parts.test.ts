import { expect, test } from 'bun:test';
import { PartFinder } from './find-parts.ts';
import { readSnapshot } from './snapshot.ts';

/** Finds the parts in a snapshot, each as its area and itself. */
function find(...lines: readonly string[]) {
    const { found, leftOut } = new PartFinder(readSnapshot(lines.join('\n')));
    return { parts: found.map(({ area, part }) => [area, part] as const), leftOut };
}

test('groups controls by the innermost area', () => {
    const { parts, leftOut } = find(
        '- button "Accept"',
        '- banner:',
        '  - navigation "Main":',
        '    - list:',
        '      - listitem:',
        '        - link "Help"',
        '  - searchbox "Search"',
        '- region "Sam\'s orders":',
        '  - checkbox "Show old"',
    );

    expect(parts).toEqual([
        [{ role: 'main' }, { role: 'button', name: 'Accept' }],
        [
            { role: 'navigation', name: 'Main' },
            { role: 'link', name: 'Help' },
        ],
        [{ role: 'banner' }, { role: 'searchbox', name: 'Search' }],
        // The name of the area is private, so only its role is kept.
        [{ role: 'region' }, { role: 'checkbox', name: 'Show old' }],
    ]);
    expect(leftOut).toEqual({});
});

test('leaves out what is in lists, tables and one of several articles', () => {
    const { parts, leftOut } = find(
        '- main:',
        '  - list:',
        '    - listitem:',
        '      - link "Blue mug"',
        '      - region "More":',
        '        - button "Buy"',
        '  - article:',
        '    - heading "First" [level=2]',
        '  - article:',
        '    - heading "Second" [level=2]',
        '  - grid:',
        '    - table "Inner"',
    );

    expect(parts).toEqual([]);
    expect(leftOut).toEqual({ repeated: 5 });
});

test('a single article is the page itself', () => {
    expect(find('- article:', '  - heading "Terms" [level=2]').parts).toEqual([
        [{ role: 'main' }, { role: 'heading', name: 'Terms' }],
    ]);
});

test('takes the main heading without its text', () => {
    expect(find('- heading "Blue mug" [level=1]').parts).toEqual([
        [{ role: 'main' }, { role: 'heading', level: 1 }],
    ]);
});

test('counts what has no name, or a name that is not for a file', () => {
    expect(
        find('- button', '- link "sam@example.com"', '- textbox', '- button "\uF007"').leftOut,
    ).toEqual({
        unnamed: 3,
        changing: 1,
    });
});

test('takes the columns of a table, but not its rows', () => {
    const table = (name: string): readonly string[] => [
        `- table${name}:`,
        '  - rowgroup:',
        '    - row "Name Price 2026":',
        '      - columnheader "Name"',
        '      - columnheader "Price"',
        '      - columnheader "Price"',
        '      - columnheader "2026"',
        '      - columnheader',
        '  - rowgroup:',
        '    - row "Mug":',
        '      - cell "Mug":',
        '        - button "Add"',
    ];

    expect(find(...table(' "Products"'))).toEqual({
        parts: [[{ role: 'main' }, { role: 'table', name: 'Products', items: ['Name', 'Price'] }]],
        leftOut: { repeated: 1 },
    });
    expect(find(...table('')).parts).toEqual([
        [{ role: 'main' }, { role: 'table', items: ['Name', 'Price'] }],
    ]);
    expect(find(...table(' "Orders of sam@example.com"')).leftOut).toEqual({
        changing: 1,
        repeated: 1,
    });
    expect(find('- table "Layout":', '  - row "x":', '    - cell "x"')).toEqual({
        parts: [],
        leftOut: {},
    });
});

test('takes the options of a dropdown only when all of them can be written down', () => {
    const optionsOf = (...names: readonly string[]): readonly string[] | undefined =>
        find('- combobox "Delivery":', ...names.map((name) => `  - option "${name}"`)).parts[0]?.[1]
            .items;
    const many = Array.from('ABCDEFGHIJK');

    expect(optionsOf('Standard', 'Next day')).toEqual(['Standard', 'Next day']);
    expect(optionsOf('Standard', 'Next day (£4.95)')).toBeUndefined();
    expect(optionsOf('Same', 'Same')).toBeUndefined();
    expect(optionsOf(...many)).toBeUndefined();
    expect(optionsOf()).toBeUndefined();
});
