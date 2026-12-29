import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { rehypeDropContents } from '../../tools/docs/markdown/rehype-drop-contents.mts';
import { rehypeStackedTables } from '../../tools/docs/markdown/rehype-stacked-tables.mts';
import { rehypeWholeFlags } from '../../tools/docs/markdown/rehype-whole-flags.mts';
import { type INode, textOf } from '../../tools/docs/markdown/syntax-tree.mts';
import {
    factList,
    heading,
    joinBlocks,
    nameList,
} from '../../tools/docs/typedoc/render/markdown.mts';

const ROOT = join(import.meta.dir, '../..');

const text = (value: string): INode => ({ type: 'text', value });

/** An element of a page. Words stand for a node of text. */
const element = (tagName: string, ...children: readonly (INode | string)[]): INode => ({
    type: 'element',
    tagName,
    children: children.map((child) => (typeof child === 'string' ? text(child) : child)),
});

/** Every element with this tag name at or below the node. */
const all = (node: INode, tagName: string): readonly INode[] => [
    ...(node.tagName === tagName ? [node] : []),
    ...(node.children ?? []).flatMap((child) => all(child, tagName)),
];

/** A table with one row below its header. */
const tableOf = (headers: readonly string[], cells: readonly (INode | string)[]): INode =>
    element(
        'table',
        element('thead', element('tr', ...headers.map((header) => element('th', header)))),
        element('tbody', element('tr', ...cells.map((cell) => element('td', cell)))),
    );

test('every table gets one panel, also inside a list', () => {
    const page = element(
        'div',
        tableOf(['Flag', 'Meaning'], ['a', 'b']),
        element('ul', element('li', tableOf(['Flag', 'Meaning'], ['a', 'b']))),
    );
    rehypeStackedTables()(page);

    const panels = all(page, 'div').filter(
        ({ properties }) => String(properties?.['className']) === 'table-panel',
    );
    expect(panels.map(({ children = [] }) => children.map(({ tagName }) => tagName))).toEqual([
        ['table'],
        ['table'],
    ]);
});

test('a stacked table stays a table for screen readers', () => {
    const page = element('div', tableOf(['Flag', 'Meaning'], ['a', 'b']));
    rehypeStackedTables()(page);

    const roles = ['table', 'thead', 'tbody', 'tr', 'th', 'td'].map(
        (tagName) => all(page, tagName)[0]?.properties?.['role'],
    );
    expect(roles).toEqual(['table', 'rowgroup', 'rowgroup', 'row', 'columnheader', 'cell']);
});

test('a cell carries the name of its column only where a table has three or more', () => {
    const labelsOf = (headers: readonly string[]): unknown[] => {
        const page = element('div', tableOf(headers, headers));
        rehypeStackedTables()(page);
        return all(page, 'td').map(({ properties }) => properties?.['data-label']);
    };
    expect(labelsOf(['Flag', 'Meaning'])).toEqual([undefined, undefined]);
    // The first cell names the row, so it needs no label.
    expect(labelsOf(['Tag', 'Meaning', 'Default'])).toEqual([undefined, 'Meaning', 'Default']);
});

test('a long message in a table may wrap, and a name may not', () => {
    const page = element(
        'div',
        tableOf(
            ['Message', 'Meaning'],
            [element('code', '--package-manager'), element('code', 'x'.repeat(31))],
        ),
    );
    rehypeStackedTables()(page);
    expect(all(page, 'code').map(({ properties }) => properties?.['className'])).toEqual([
        undefined,
        ['message'],
    ]);
});

test('a flag stays on one line, and other code does not have to', () => {
    const page = element(
        'p',
        ...['--pom', '--url <address>', 'npm'].map((c) => element('code', c)),
    );
    rehypeWholeFlags()(page);
    expect(all(page, 'code').map(({ properties }) => properties?.['className'])).toEqual([
        ['whole'],
        undefined,
        undefined,
    ]);
});

test('the site leaves out the "On this page" links of a guide, and nothing else', () => {
    const page = element(
        'div',
        element('p', element('strong', 'On this page:'), ' links'),
        element('p', element('strong', 'Note:'), ' keep'),
        element('p', 'On this page: keep'),
    );
    rehypeDropContents()(page);
    expect((page.children ?? []).map(textOf)).toEqual(['Note: keep', 'On this page: keep']);
});

/** Runs the plugin for JavaScript in Node, because Bun has no `stripTypeScriptTypes`. */
const inJavaScript = (page: INode, options = {}): INode => {
    const script = `
        import { remarkJavaScript } from './tools/docs/markdown/remark-javascript.mts';
        const page = ${JSON.stringify(page)};
        await remarkJavaScript(${JSON.stringify(options)})(page);
        process.stdout.write(JSON.stringify(page));`;
    const output = execFileSync(
        'node',
        ['--disable-warning=ExperimentalWarning', '--input-type=module', '--eval', script],
        { cwd: ROOT, encoding: 'utf8' },
    );
    return JSON.parse(output) as INode;
};

const sample = (value: string): INode => ({ type: 'code', lang: 'ts', value });

test('a typed sample gets a JavaScript version, and one without types stays alone', () => {
    const page = inJavaScript({
        type: 'root',
        children: [
            sample("// login.spec.ts\nconst name: string = 'Ada';"),
            sample("const name = 'Ada';"),
            // The package writes this file, and always in TypeScript.
            sample('// tests/pages/page-data.ts\nconst name: string = "Ada";'),
            sample('type TName = string;'),
        ],
    });
    const [typed, ...others] = page.children ?? [];
    expect(typed?.name).toBe('CodeLanguage');
    expect(typed?.children?.map(({ lang }) => lang)).toEqual(['ts', 'ts']);
    expect(typed?.children?.[1]?.value).toBe("// login.spec.js\nconst name = 'Ada';");
    expect(others.map(({ type }) => type)).toEqual(['code', 'code', 'code']);
});

test('a sample that differs only in the names of files is shown once, and names both', () => {
    const page = inJavaScript({
        type: 'root',
        children: [
            sample("// playwright.config.ts\nexport default defineConfig({ testDir: './tests' });"),
            sample("// playwright.config.ts\nconst ui = { pages: 'tests/pages/index.ts' };"),
        ],
    });
    expect(page.children?.map(({ value }) => value)).toEqual([
        "// playwright.config.(js|ts)\nexport default defineConfig({ testDir: './tests' });",
        // The path still works when it is copied.
        "// playwright.config.(js|ts)\n// .ts or .js\nconst ui = { pages: 'tests/pages/index.ts' };",
    ]);
});

test('a sample written in JavaScript has the same colours as the others', () => {
    const page = inJavaScript({
        type: 'root',
        children: [{ ...sample("const name = 'Ada';"), lang: 'js' }],
    });
    expect(page.children).toEqual([sample("const name = 'Ada';")]);
});

test('in the API reference, only examples get a JavaScript version', () => {
    const headingNode = (value: string): INode => ({ type: 'heading', children: [text(value)] });
    const typed = sample('const count: number = 1;');
    const page = inJavaScript(
        {
            type: 'root',
            children: [
                headingNode('Usage'),
                typed,
                headingNode('Example'),
                typed,
                sample('const = broken: string'),
            ],
        },
        { examplesOnly: true },
    );
    expect(page.children?.map(({ type }) => type)).toEqual([
        'heading',
        'code',
        'heading',
        'mdxJsxFlowElement',
        'code',
    ]);
});

test('the panel about a member leaves out what its comment does not say', () => {
    const list = factList([
        { title: 'Description', content: 'Clicks it.' },
        { title: 'Remarks', content: '' },
    ]);
    expect(list).toBe(
        '<dl className="facts">\n<dt>Description</dt>\n<dd>\n\nClicks it.\n\n</dd>\n</dl>',
    );
    expect(factList([{ title: 'Remarks', content: '' }])).toBe('');
});

test('a parameter without a description is still listed beside one that has it', () => {
    const names = nameList([
        { name: 'root', description: 'The element.' },
        { name: 'config', description: '' },
    ]);
    expect(names).toContain('<dt>`config`</dt>\n<dd>\n\n–\n\n</dd>');
    expect(nameList([{ name: 'config', description: '' }])).toBe('');
});

test('a heading of the reference is plain text with a fixed id, and empty parts leave no gap', () => {
    expect(joinBlocks([heading(3, 'get<T>()', 'get'), undefined, ' ', 'Reads it.'])).toBe(
        '### get\\<T\\>() {#get}\n\nReads it.',
    );
});
