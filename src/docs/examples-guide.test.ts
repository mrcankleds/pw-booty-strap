import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dir, '../..');
const PAGES = ['examples.md', 'examples-api.md'];
const GUIDES = await Promise.all(
    PAGES.map(async (page) => readFile(path.join(ROOT, 'docs', page), 'utf8')),
);
const GUIDE = GUIDES.join('\n');
/** A file heading in the guide, followed by the code block that shows the file. */
const BLOCK_PATTERN = /^### `([^`]+)`\n\n```ts\n([\s\S]*?)^```$/gm;
const BLOCKS = [...GUIDE.matchAll(BLOCK_PATTERN)].map((match) => [match[1] ?? '', match[2] ?? '']);

test('the examples guides show every file they have a heading for', () => {
    expect(BLOCKS.length).toBe(GUIDE.match(/^### /gm)?.length ?? 0);
    expect(BLOCKS.length).toBeGreaterThan(0);
});

test.each(BLOCKS)('guide block %s matches the file in examples/', async (file, block) => {
    expect(block).toBe(await readFile(path.join(ROOT, 'examples', file), 'utf8'));
});
