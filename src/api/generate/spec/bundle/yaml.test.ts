import { expect, test } from 'bun:test';
import { parseYaml, warnAboutMergeKeys } from './yaml.ts';

/** Returns the warnings about a YAML text. */
async function warningsOf(text: string): Promise<readonly string[]> {
    const warnings: string[] = [];
    warnAboutMergeKeys(await parseYaml(text), 'shop.yaml', (message) => warnings.push(message));
    return warnings;
}

test('names the first merge keys, and counts the rest', async () => {
    const uses = ['one', 'two', 'three', 'four', 'five'].map((name) => `${name}: { <<: *base }`);
    const [warning = ''] = await warningsOf(['base: &base { a: 1 }', ...uses].join('\n'));
    expect(warning).toContain('missing at #/one, #/two, #/three and 2 more.');
});

test('finds merge keys with a list, and inside a list', async () => {
    const [warning = ''] = await warningsOf(
        'base: &base { a: 1 }\nlist:\n  - b: 2\n  - <<: [*base, { c: 3 }]\n',
    );
    expect(warning).toContain('missing at #/list/1.');
});

test('says nothing about aliases without a merge, or text that only looks like one', async () => {
    expect(await warningsOf("base: &base { a: 1 }\nuse: *base\n'<<': text\n")).toEqual([]);
});
