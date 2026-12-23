import { describe, expect, test } from 'bun:test';
import type { TSchemaSetting } from '../../../define-config.ts';
import { describeSchema, schemaUrlOf } from './schema-source.ts';

const URL_OF_SCHEMA = 'https://api.example.com/openapi.json';

/** Each form of the setting, the URL it is downloaded from, and its line in the debug log. */
const FORMS: readonly (readonly [
    name: string,
    schema: TSchemaSetting | undefined,
    url: string | undefined,
    description: string,
])[] = [
    ['no setting', undefined, undefined, 'default file in docs/api-schema'],
    ['a file', 'docs/a.yaml', undefined, 'docs/a.yaml'],
    ['a list of files', ['docs/a.yaml', 'docs/b.yaml'], undefined, 'docs/a.yaml, docs/b.yaml'],
    ['a URL', URL_OF_SCHEMA, URL_OF_SCHEMA, URL_OF_SCHEMA],
    [
        'a URL with an identity',
        { url: URL_OF_SCHEMA, identity: 'admin' },
        URL_OF_SCHEMA,
        `${URL_OF_SCHEMA} as admin`,
    ],
];

describe('the schema setting', () => {
    test.each(FORMS)('%s', (_name, schema, url, description) => {
        expect(schemaUrlOf(schema)).toBe(url);
        expect(describeSchema(schema)).toBe(description);
    });

    test('its description leaves out the query of a URL, which can hold a secret', () => {
        const url = `${URL_OF_SCHEMA}?key=secret-1`;
        expect(describeSchema(url)).not.toContain('secret-1');
        expect(describeSchema({ url, identity: 'admin' })).not.toContain('secret-1');
    });
});
