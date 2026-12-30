// Finds out which assistants a skill is for: from the command line, or by asking.

import { ask, canAnswer, OWN_TERMINAL, type ITerminal } from '../../lib/process/index.ts';
import { LOGGER } from '../../log/index.ts';
import { OptionsError } from '../options.ts';
import {
    ASSISTANT_NAMES,
    ASSISTANTS,
    isAssistant,
    parseAssistants,
    type IAiSettings,
    type TAssistant,
} from './assistants.ts';

/**
 * What the command line says about assistants.
 *
 * @internal
 */
export interface IAiRequest {
    /** The value of `--ai`: names, an empty text to be asked, or `undefined` for no skill. */
    readonly list?: string | undefined;
    /** Whether `--learning` was given. */
    readonly learning?: boolean | undefined;
}

/**
 * Reads which assistants the user wants.
 *
 * @param answer - What they typed: numbers or names, such as `1 3` or `claude, codex`.
 * @returns The assistants, or `undefined` when the answer makes no sense.
 */
function readAssistants(answer: string): readonly TAssistant[] | undefined {
    const words = answer
        .toLowerCase()
        .split(/[\s,]+/u)
        .filter((word) => word !== '')
        .map((word) => (/^\d+$/u.test(word) ? (ASSISTANT_NAMES[Number(word) - 1] ?? word) : word));
    return words.length > 0 && words.every(isAssistant)
        ? [...new Set(words.filter(isAssistant))]
        : undefined;
}

/**
 * Reads a yes or a no.
 *
 * @param answer - What the user typed. Nothing means no.
 * @returns The answer, or `undefined` when it is neither.
 */
function readYes(answer: string): boolean | undefined {
    const word = answer.trim().toLowerCase();
    if (/^(?:y|yes)$/u.test(word)) {
        return true;
    }
    return /^(?:n|no)?$/u.test(word) ? false : undefined;
}

/**
 * Asks for the assistants and, unless the command line says so, whether the user is learning.
 *
 * @param isLearning - Whether `--learning` was given.
 * @param terminal - Where the user is.
 * @returns The answers.
 * @throws {@link OptionsError} If the user stops.
 */
async function askForAssistants(isLearning: boolean, terminal: ITerminal): Promise<IAiSettings> {
    LOGGER.info(
        [
            'Which AI assistants do you use?',
            ...ASSISTANT_NAMES.map(
                (name, index) => `  ${String(index + 1)}. ${ASSISTANTS[name].label}`,
            ),
            '',
        ].join('\n'),
    );
    const assistants = await ask(
        {
            text: 'Numbers such as 1 3: ',
            read: readAssistants,
            hint: `Give numbers from 1 to ${String(ASSISTANT_NAMES.length)}.`,
        },
        terminal,
    );
    const answer =
        assistants === undefined || isLearning
            ? isLearning
            : await ask(
                  {
                      text: 'Are you learning? It then explains its choices, and you write the assertions (y/N): ',
                      read: readYes,
                      hint: 'Answer y or n.',
                  },
                  terminal,
              );
    if (assistants === undefined || answer === undefined) {
        throw new OptionsError('Stopped. Nothing was written.');
    }
    return { assistants, isLearning: answer };
}

/**
 * Finds out which assistants to write a skill for.
 *
 * @param request - What the command line says.
 * @param terminal - Where the user is. Tests replace it.
 * @returns What to write the skill for, or `undefined` for none.
 * @throws {@link OptionsError} If a name is unknown, the user stops, or nobody can be asked.
 *
 * @internal
 */
export async function chooseAssistants(
    request: IAiRequest,
    terminal: ITerminal = OWN_TERMINAL,
): Promise<IAiSettings | undefined> {
    const { list, learning } = request;
    const isLearning = learning === true;
    if (list === undefined) {
        if (isLearning) {
            throw new OptionsError(
                '--learning changes what your AI assistant does, so it needs --ai.',
            );
        }
        return undefined;
    }
    if (list.trim() !== '') {
        return { assistants: parseAssistants(list), isLearning };
    }
    if (!canAnswer(terminal)) {
        throw new OptionsError(
            `Name your assistants, as in --ai claude,codex. Choose from: ${ASSISTANT_NAMES.join(', ')}.`,
        );
    }
    return askForAssistants(isLearning, terminal);
}
