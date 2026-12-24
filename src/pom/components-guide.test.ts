import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const GUIDE = readFileSync(new URL('../../docs/components.md', import.meta.url), 'utf8');
/** Runs in a process of its own, so that loading every page object does not count towards the coverage. */
const RUNNER = `import(process.argv[1]).then((pom) => {
    const components = Object.entries(pom).filter(([, value]) =>
        value.prototype instanceof pom.BaseComponent || value.prototype instanceof pom.Element);
    process.stdout.write(components.map(([name]) => name).join(' '));
});`;

test('docs/components.md names every component', () => {
    const file = new URL('index.ts', import.meta.url).href;
    const run = spawnSync(process.execPath, ['-e', RUNNER, file], { encoding: 'utf8' });
    expect(run.stderr).toBe('');
    const components = run.stdout
        .split(' ')
        .filter((name) => !/^(?:Base|Openable|Expandable)/u.test(name));
    expect(components).toContain('Checkbox');
    expect(components.filter((name) => !new RegExp(`\\b${name}\\b`, 'u').test(GUIDE))).toEqual([]);
}, 60_000);
