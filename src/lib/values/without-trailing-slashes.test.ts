import { expect, test } from 'bun:test';
import { withoutTrailingSlashes } from './without-trailing-slashes.ts';

test.each([
    ['/v1', '/v1'],
    ['/v1/', '/v1'],
    ['https://api.example.com/v1///', 'https://api.example.com/v1'],
    ['//', ''],
    ['', ''],
])('writes %j as %j', (text, expected) => {
    expect(withoutTrailingSlashes(text)).toBe(expected);
});

test('takes no longer for slashes that are not at the end', () => {
    // The pattern `/\/+$/` needs more than ten seconds for this text.
    const text = `${'/'.repeat(200_000)}x`;
    const start = performance.now();

    expect(withoutTrailingSlashes(text)).toBe(text);
    expect(performance.now() - start).toBeLessThan(1000);
});
