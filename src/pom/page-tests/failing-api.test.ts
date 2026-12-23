import { expect, test } from 'bun:test';
import type { Page, Route } from '@playwright/test';
import { endsWithEndpoint, failRequestsTo } from './failing-api.ts';

test.each([
    ['/users', '/users', true],
    ['/api/v2/users/', '/users', true],
    ['/api/users/7', '/users', false],
    ['/api/power-users', '/users', false],
    ['/api/users/7/orders', '/users/{id}/orders', true],
    ['/orders', '/users/{id}/orders', false],
])('whether %p asks for %p: %p', (pathname, endpoint, expected) => {
    expect(endsWithEndpoint(pathname, endpoint)).toBe(expected);
});

test('only a GET that a script sends to the endpoint fails', async () => {
    const answers: string[] = [];
    let matches: (url: URL) => boolean = () => false;
    let answer: (route: Route) => Promise<void> = async () => Promise.resolve();
    const page = {
        route: async (matcher: typeof matches, handler: typeof answer) => {
            matches = matcher;
            answer = handler;
            return Promise.resolve();
        },
    } as unknown as Page;
    const send = async (method: string, resourceType: string): Promise<void> =>
        answer({
            request: () => ({ method: () => method, resourceType: () => resourceType }),
            fallback: async () => Promise.resolve(answers.push('passed on')),
            fulfill: async ({ status }: { status: number }) =>
                Promise.resolve(answers.push(String(status))),
        } as unknown as Route);

    const wasCalled = await failRequestsTo(page, '/users');

    expect(matches(new URL('https://shop.test/api/users?page=2'))).toBe(true);
    expect(matches(new URL('https://shop.test/api/orders'))).toBe(false);

    await send('POST', 'fetch');
    await send('GET', 'document');
    expect(wasCalled()).toBe(false);

    await send('GET', 'xhr');
    expect(wasCalled()).toBe(true);
    expect(answers).toEqual(['passed on', 'passed on', '500']);
});
