import { expect, spyOn, test } from 'bun:test';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeFolder } from '../../../lib/testing/remove-folder.ts';
import { LOGGER } from '../../../log/index.ts';
import { parseApiSettings } from '../../config.ts';
import { schemaCredentials } from './schema-credentials.ts';

const DEFINE = new URL('../../../auth/index.ts', import.meta.url).href;

test('warns when the token for a schema would travel over plain http', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'pb-http-'));
    const file = join(cwd, 'identities.ts');
    await writeFile(
        file,
        `import { defineIdentities, staticToken } from '${DEFINE}';
export const IDENTITIES = defineIdentities({ main: { token: staticToken('t') } });
`,
    );
    const warn = spyOn(LOGGER, 'warn').mockImplementation(() => undefined);
    const schema = { url: 'http://api.example.test/openapi.json', identity: 'main' };
    await schemaCredentials(parseApiSettings({ api: { shop: { schema } } }).api, file, {
        cwd,
        offline: false,
    });
    expect(warn.mock.calls.flat().join('\n')).toContain('api.example.test uses plain http');
    warn.mockRestore();
    await removeFolder(cwd);
});
