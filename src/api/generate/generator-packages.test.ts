import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GENERATOR_PACKAGES, ownManifest } from '../../scaffold/templates.ts';
import {
    differentVersionsMessage,
    missingGraphqlMessage,
    missingPackagesMessage,
    NEEDED_PACKAGES,
    uninstalledGeneratorPackages,
} from './generator-packages.ts';
import { removeFolder } from '../../lib/testing/remove-folder.ts';

let dir = '';
beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'pb-packages-'));
});
afterEach(async () => {
    await removeFolder(dir);
});

describe('uninstalledGeneratorPackages', () => {
    test('is empty here, where they are development dependencies', () => {
        expect(uninstalledGeneratorPackages()).toEqual([]);
    });

    test('lists only what cannot be imported', () => {
        expect(uninstalledGeneratorPackages(() => false)).toEqual([...NEEDED_PACKAGES]);
        expect(uninstalledGeneratorPackages((name) => name !== '@hey-api/openapi-ts')).toEqual([
            '@hey-api/openapi-ts',
        ]);
    });
});

test('missingGraphqlMessage gives the command, when a GraphQL API needs the package', async () => {
    await writeFile(join(dir, 'package-lock.json'), '');
    const { graphqlRange } = await ownManifest();
    expect(await missingGraphqlMessage(dir)).toBeUndefined();
    expect(await missingGraphqlMessage(dir, () => false)).toEndWith(
        `npm install --save-dev --save-exact "graphql@${graphqlRange}"`,
    );
});

describe('missingPackagesMessage', () => {
    test.each([
        ['package-lock.json', 'npm install --save-dev --save-exact'],
        ['pnpm-lock.yaml', 'pnpm add --save-dev --save-exact'],
        ['yarn.lock', 'yarn add --dev --exact'],
        ['bun.lock', 'bun add --dev --exact'],
        ['bun.lockb', 'bun add --dev --exact'],
    ])('with %s, gives the whole "%s" command', async (lockfile, command) => {
        await writeFile(join(dir, lockfile), '');
        const { generatorVersions: versions } = await ownManifest();
        const message = await missingPackagesMessage(GENERATOR_PACKAGES, dir);
        const packages = GENERATOR_PACKAGES.map((name) => `${name}@${versions[name]}`).join(' ');
        expect(message.split('\n').at(-1)).toBe(`  ${command} ${packages}`);
    });

    test('finds the lockfile of a monorepo above the project', async () => {
        await writeFile(join(dir, 'pnpm-lock.yaml'), '');
        const project = join(dir, 'packages', 'e2e');
        await mkdir(project, { recursive: true });
        expect(await missingPackagesMessage(GENERATOR_PACKAGES, project)).toContain('pnpm add');
    });

    test('gives the supported range of Zod, quoted for the shell', async () => {
        const { zodRange } = await ownManifest();
        expect(await missingPackagesMessage(['zod'], dir)).toEndWith(` "zod@${zodRange}"`);
    });

    test('names only the missing packages', async () => {
        const message = await missingPackagesMessage(['@hey-api/openapi-ts'], dir);
        expect(message).toContain('@hey-api/openapi-ts@');
        expect(message).not.toContain('json-schema-ref-parser');
    });
});

describe('differentVersionsMessage', () => {
    test('is undefined here, where the pinned versions are installed', async () => {
        expect(await differentVersionsMessage(dir)).toBeUndefined();
    });

    test('names each package at another version and how to install the pinned one', async () => {
        await writeFile(join(dir, 'pnpm-lock.yaml'), '');
        const { generatorVersions } = await ownManifest();
        const message = await differentVersionsMessage(dir, (name) =>
            name === '@hey-api/openapi-ts' ? '0.60.0' : generatorVersions[name],
        );
        const pinned = generatorVersions['@hey-api/openapi-ts'];
        expect(message).toContain(`@hey-api/openapi-ts 0.60.0 (needs ${pinned})`);
        expect(message).toContain(`pnpm add --save-dev --save-exact @hey-api/openapi-ts@${pinned}`);
        expect(message).not.toContain('json-schema-ref-parser');
    });

    test('says nothing about a version it cannot read', async () => {
        expect(await differentVersionsMessage(dir, () => undefined)).toBeUndefined();
    });
});
