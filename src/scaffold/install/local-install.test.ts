import { describe, expect, test } from 'bun:test';
import { PACKAGE_ROOT } from '../../lib/testing/compiler-options.ts';
import { resolveOptions } from '../options.ts';
import { localInstall } from './local-install.ts';

describe('installing a checkout of this package', () => {
    test('packs the checkout, renames the tarball and depends on that file', async () => {
        const { steps, note } = await localInstall(
            resolveOptions({ targetDir: 'demo', pom: true }),
        );

        expect(steps).toHaveLength(3);
        const [pack, rename, depend] = steps;
        expect(pack).toEqual(['npm', 'pack', PACKAGE_ROOT, '--pack-destination', '.']);

        // The two steps must agree on the new name, which differs on every run.
        const tarball = /file:\.\/(?<name>pw-booty-strap-\d+\.tgz)$/u.exec(depend?.at(-1) ?? '')
            ?.groups?.['name'];
        expect(tarball).toBeDefined();
        expect(rename?.at(-1)).toEndWith(`'${String(tarball)}')`);
        expect(note).toContain('Keep the .tgz with the project.');
    });

    test('adds nothing to a project that does not depend on this package', async () => {
        expect(await localInstall(resolveOptions({ targetDir: 'demo' }))).toEqual({
            steps: [],
            note: '',
        });
    });
});
