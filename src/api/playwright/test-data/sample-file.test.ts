import { describe, expect, test } from 'bun:test';
import { sampleFile } from './sample-file.ts';

/** How the files that are not text have to start. */
const STARTS = [
    ['image/png', 'sample.png', '89504e470d0a1a0a'],
    ['image/gif', 'sample.gif', '474946383761'],
    ['image/jpeg', 'sample.jpg', 'ffd8ff'],
    ['application/pdf', 'sample.pdf', '255044462d'],
] as const;

describe('sampleFile', () => {
    test.each(STARTS)('makes a file that is %s', async (type, name, start) => {
        const file = sampleFile(type);
        expect(file).toMatchObject({ name, type });
        expect(Buffer.from(await file.arrayBuffer()).toString('hex')).toStartWith(start);
    });

    test('makes text, CSV and JSON that can be read', async () => {
        expect(sampleFile().name).toBe('sample.txt');
        expect(await sampleFile('text/csv').text()).toBe('id,name\n1,Sample\n');
        expect(await sampleFile('application/json').json()).toEqual({ name: 'Sample' });
    });

    test('gives any other type a line of text', async () => {
        const file = sampleFile('application/zip');
        expect(file).toMatchObject({ name: 'sample.bin', type: 'application/zip' });
        expect(await file.text()).toContain('small file');
    });
});
