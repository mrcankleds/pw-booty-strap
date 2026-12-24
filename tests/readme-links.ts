/**
 * Packaging check: every relative link in the shipped README and guides must point at a file
 * that is in the npm tarball, so the links work from an unpacked install. Local only; nothing
 * is published. Also fails if a subfolder of `docs/` or JavaScript source maps (or references to
 * them) are packed: the maps point at TypeScript sources that are not shipped. Unit tests and their
 * helpers must also stay out of dist. Run: bun tests/readme-links.ts
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { capture } from './smoke.ts';

interface IPackReport {
    readonly files: readonly { readonly path: string }[];
}

const REPO_DIR = path.resolve(import.meta.dir, '..');
const LINK_PATTERN = /\]\(([^)\s]+)\)/g;
const EXTERNAL_PATTERN = /^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i;

/** npm 11 and older print a list, and npm 12 an object with the package's name as the key. */
const REPORT = JSON.parse(
    await capture(REPO_DIR, 'npm', 'pack', '--dry-run', '--json', '--silent'),
) as readonly IPackReport[] | Readonly<Record<string, IPackReport>>;
const PACKED = new Set((Object.values(REPORT)[0]?.files ?? []).map((file) => file.path));

const SOURCE_MAP_REFERENCE = /^\/\/# sourceMappingURL=/m;

const LEAKED = [...PACKED].filter(
    (file) =>
        /^docs\/.+\//u.test(file) ||
        file.endsWith('.map') ||
        (file.startsWith('dist/') && (file.includes('/testing/') || file.includes('.test.'))),
);
const MARKDOWN = [...PACKED].filter(
    (file) => file === 'README.md' || (file.startsWith('docs/') && file.endsWith('.md')),
);
const PROBLEMS: string[] = LEAKED.map((file) => `internal file in the tarball: ${file}`);

for (const file of [...PACKED].filter((name) => name.endsWith('.js'))) {
    if (SOURCE_MAP_REFERENCE.test(await readFile(path.join(REPO_DIR, file), 'utf8'))) {
        PROBLEMS.push(`source map reference in the tarball: ${file}`);
    }
}
if (!PACKED.has('README.md')) {
    PROBLEMS.push('README.md is not in the tarball');
}
for (const file of MARKDOWN) {
    const text = await readFile(path.join(REPO_DIR, file), 'utf8');
    for (const match of text.matchAll(LINK_PATTERN)) {
        const target = match[1] ?? '';
        if (EXTERNAL_PATTERN.test(target)) {
            continue;
        }
        const resolved = path.posix.normalize(
            path.posix.join(path.posix.dirname(file), target.split('#')[0] ?? ''),
        );
        if (!PACKED.has(resolved)) {
            PROBLEMS.push(`${file}: link "${target}" has no target in the tarball (${resolved})`);
        }
    }
}

if (PROBLEMS.length > 0) {
    process.stderr.write(`${PROBLEMS.join('\n')}\n`);
    process.exit(1);
}
process.stdout.write(`readme links passed (${MARKDOWN.length} MARKDOWN files checked)\n`);
