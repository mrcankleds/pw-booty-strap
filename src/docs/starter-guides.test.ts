import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dir, '..', '..');

/** Reads a file of this repository. */
const read = async (...names: readonly string[]): Promise<string> =>
    readFile(path.join(ROOT, ...names), 'utf8');

/** Returns the body of a guide's TypeScript block whose first line is `// <file>`, without its indent. */
function guideBlock(guide: string, file: string): string | undefined {
    const [, indent = '', body] =
        new RegExp(
            `^( *)\`\`\`ts\\n *// ${RegExp.escape(file)}\\n([\\s\\S]*?)^ *\`\`\`$`,
            'mu',
        ).exec(guide) ?? [];
    return body?.replace(new RegExp(`^${indent}`, 'gmu'), '');
}

test.each([
    ['authentication.md', 'auth', 'tests/auth/identities.ts'],
    ['authentication.md', 'auth', 'tests/auth/example-auth.spec.ts'],
    ['api-testing.md', 'api-example', 'tests/example-api.spec.ts'],
])('the snippet in %s is the starter template %s/%s, so it runs as copied', async (...names) => {
    const [guide, layer, file] = names;
    expect(guideBlock(await read('docs', guide), file)).toBe(await read('templates', layer, file));
});
