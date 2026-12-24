import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as pom from './index.ts';

const GUIDE = readFileSync(path.resolve(import.meta.dir, '../../docs/components.md'), 'utf8');

test('docs/components.md names every component', () => {
    const components = Object.entries(pom)
        .filter(
            ([name, value]) =>
                !/^(?:Base|Openable|Expandable)/u.test(name) &&
                typeof value === 'function' &&
                (value.prototype instanceof pom.BaseComponent ||
                    value.prototype instanceof pom.Element),
        )
        .map(([name]) => name);
    expect(components.length).toBeGreaterThan(0);
    expect(components.filter((name) => !new RegExp(`\\b${name}\\b`, 'u').test(GUIDE))).toEqual([]);
});
