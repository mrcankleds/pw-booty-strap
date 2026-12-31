import { expect, test } from 'bun:test';
import { neverArrived, observed, type IAnswer, type TFinishCall } from './call-observer.ts';
import { errorOf } from '../../../lib/testing/rejection-of.ts';

/** Collects what an observer is told. */
function recorder(): { finish: TFinishCall; outcomes: (IAnswer | 'not sent' | undefined)[] } {
    const outcomes: (IAnswer | 'not sent' | undefined)[] = [];
    return { finish: (outcome) => outcomes.push(outcome), outcomes };
}

test('passes on the answer, and leaves the body to the caller', async () => {
    const { finish, outcomes } = recorder();
    const response = await observed(finish, async (onAnswer) => {
        const answer = new Response('{"id":1}', {
            status: 201,
            headers: { location: '/users/1' },
        });
        onAnswer(answer);
        return Promise.resolve(answer);
    });
    expect(outcomes).toEqual([{ status: 201, location: '/users/1', body: '{"id":1}' }]);
    expect(await response.text()).toBe('{"id":1}');
});

test('reports an answer whose body breaks off', async () => {
    const { finish, outcomes } = recorder();
    const body = new ReadableStream({
        pull: (controller) => {
            controller.error(new Error('broken off'));
        },
    });
    await observed(finish, async (onAnswer) => {
        const answer = new Response(body, { status: 201 });
        onAnswer(answer);
        return Promise.resolve(answer);
    });
    expect(outcomes).toEqual([{ status: 201, location: null, body: undefined }]);
});

test('still reports the answer to the request when what it redirected to cannot be reached', async () => {
    const { finish, outcomes } = recorder();
    const failure = new Error('connect ECONNREFUSED 127.0.0.1:1');
    const sent = observed(finish, async (onAnswer) => {
        onAnswer(new Response(null, { status: 303, headers: { location: '/users/1' } }));
        return Promise.reject(failure);
    });
    expect(await errorOf(sent)).toBe(failure);
    expect(outcomes).toEqual([{ status: 303, location: '/users/1', body: '' }]);
});

test('forgets an answer once the request is sent again', async () => {
    const { finish, outcomes } = recorder();
    for (const message of ['socket hang up', 'connect ECONNREFUSED 127.0.0.1:1']) {
        const sent = observed(finish, async (onAnswer) => {
            onAnswer(new Response(null, { status: 307, headers: { location: '/people' } }));
            onAnswer(undefined);
            return Promise.reject(new Error(message));
        });
        expect(await sent.catch(String)).toContain(message);
    }
    expect(outcomes).toEqual([undefined, 'not sent']);
});

test('sends the request even when nobody follows it', async () => {
    const response = await observed(undefined, async () => Promise.resolve(new Response('ok')));
    expect(await response.text()).toBe('ok');
});

test('tells a request that never arrived from one that may have', async () => {
    const { finish, outcomes } = recorder();
    for (const message of [
        'connect ECONNREFUSED 127.0.0.1:1',
        'connect EADDRNOTAVAIL 127.0.0.1:1',
        'socket hang up',
    ]) {
        const failure = new Error(message);
        const caught: unknown = await observed(finish, async () => Promise.reject(failure)).catch(
            (error: unknown) => error,
        );
        expect(caught).toBe(failure);
    }
    expect(outcomes).toEqual(['not sent', 'not sent', undefined]);
    expect(neverArrived('ECONNREFUSED')).toBe(false);
});
