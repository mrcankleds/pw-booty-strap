import { describe, expect, test } from 'bun:test';
import { PassThrough } from 'node:stream';
import { converse } from '../../lib/testing/converse.ts';
import { rejectionOf } from '../../lib/testing/rejection-of.ts';
import type { TAssistant } from './assistants.ts';
import { chooseAssistants, type IAiRequest } from './choose-assistants.ts';

/** Chooses with these answers in a terminal. */
const choose = async (request: IAiRequest, ...answers: readonly string[]) =>
    (await converse(answers, async (terminal) => chooseAssistants(request, terminal))).result;

describe('chooseAssistants', () => {
    test.each<[string, readonly TAssistant[]]>([
        ['1 3', ['claude', 'copilot']],
        ['codex, 5, codex', ['codex', 'gemini']],
    ])('understands the answer %j', async (answer, assistants) => {
        expect(await choose({ list: '' }, answer, '')).toEqual({
            assistants,
            isLearning: false,
        });
    });

    test('asks again after a wrong answer, and after neither yes nor no', async () => {
        expect(await choose({ list: '' }, '', '9', '0', '2', 'maybe', 'Yes')).toEqual({
            assistants: ['codex'],
            isLearning: true,
        });
    });

    test('--learning answers the second question', async () => {
        expect(await choose({ list: '', learning: true }, '1')).toEqual({
            assistants: ['claude'],
            isLearning: true,
        });
    });

    test.each([[[]], [['1']]])('stops when the input ends after %j', async (answers) => {
        expect(await rejectionOf(choose({ list: '' }, ...answers))).toContain(
            'Stopped. Nothing was written.',
        );
    });

    test('asks nothing when the list names them, or without --ai', async () => {
        expect(await choose({ list: 'cursor' })).toEqual({
            assistants: ['cursor'],
            isLearning: false,
        });
        expect(await choose({})).toBeUndefined();
    });

    test('says what to type where nobody can answer', async () => {
        const terminal = { input: new PassThrough(), output: new PassThrough() };
        expect(await rejectionOf(chooseAssistants({ list: '' }, terminal))).toContain(
            '--ai claude,codex',
        );
    });

    test('--learning alone is a mistake', async () => {
        expect(await rejectionOf(choose({ learning: true }))).toContain('needs --ai');
    });
});
