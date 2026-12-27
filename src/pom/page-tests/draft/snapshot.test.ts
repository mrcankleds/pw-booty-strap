import { expect, test } from 'bun:test';
import { readSnapshot } from './snapshot.ts';

test('reads roles, names and levels, and what is inside what', () => {
    const text = [
        '- banner:',
        '  - navigation "Main":',
        '    - list:',
        '      - listitem:',
        '        - link "Help":',
        '          - /url: /help',
        '  - button "Go" [disabled]',
        '- heading "Sign in" [level=1]',
    ].join('\n');

    const [banner, heading, ...others] = readSnapshot(text);

    expect(others).toEqual([]);
    expect(heading).toEqual({ role: 'heading', name: 'Sign in', level: 1, children: [] });
    expect(banner?.children.map(({ role, name }) => [role, name])).toEqual([
        ['navigation', 'Main'],
        ['button', 'Go'],
    ]);
    expect(banner?.children[0]?.children[0]?.children[0]?.children).toEqual([
        { role: 'link', name: 'Help', level: undefined, children: [] },
    ]);
});

test.each([
    [String.raw`- 'link "Shop: all"':`, 'Shop: all'],
    [String.raw`- link "It's \"new\"":`, 'It\'s "new"'],
    [String.raw`- 'link "It''s: here"'`, "It's: here"],
    [String.raw`- 'link "Contact\\us #1"':`, String.raw`Contact\us #1`],
    ['- link', ''],
])('reads the name in %s', (line, name) => {
    expect(readSnapshot(line)).toEqual([{ role: 'link', name, level: undefined, children: [] }]);
});

test('never keeps what is typed in a field, or other text', () => {
    const text = [
        '- text: Signed in as Sam',
        '- paragraph: 1 High Street',
        '- textbox "Password": hunter2',
        '- textbox "Notes":',
        '  - text: private',
        '- not a snapshot',
        'nothing',
    ].join('\n');

    const nodes = readSnapshot(text);

    expect(nodes.map(({ role, name }) => [role, name])).toEqual([
        ['paragraph', ''],
        ['textbox', 'Password'],
        ['textbox', 'Notes'],
    ]);
    expect(JSON.stringify(nodes)).not.toMatch(/Sam|High|hunter2|private/u);
});
