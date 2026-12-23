import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dir, '..', '..');
const GUIDE = await readFile(path.join(ROOT, 'docs', 'authentication.md'), 'utf8');

/** Returns the body of the guide's TypeScript block whose first line is `// <file>`. */
function guideBlock(file: string): string | undefined {
    const marker = `\`\`\`ts\n// ${file}\n`;
    const start = GUIDE.indexOf(marker);
    if (start < 0) {
        return undefined;
    }
    const bodyStart = start + marker.length;
    return GUIDE.slice(bodyStart, GUIDE.indexOf('```', bodyStart));
}

test.each(['tests/auth/identities.ts', 'tests/auth/example-auth.spec.ts'])(
    'guide snippet %s matches the starter template, so it compiles and runs as copied',
    async (file) => {
        const template = await readFile(path.join(ROOT, 'templates', 'auth', file), 'utf8');
        expect(guideBlock(file)).toBe(template);
    },
);
