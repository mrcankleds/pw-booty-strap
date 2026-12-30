import { describe, expect, test } from 'bun:test';
import { flagSuggestion, nearestMatch } from './nearest-match.ts';

const COMMANDS = ['generate-api', 'add'];
const FLAGS = ['browsers', 'package-manager', 'pom', 'api', 'auth', 'dry-run', 'verbose', 'help'];

describe('nearestMatch', () => {
    test.each(['generat-api', 'generate-ap', 'genrate-api', 'generate-apii', 'generate-api'])(
        '%s is close to generate-api',
        (word) => {
            expect(nearestMatch(word, COMMANDS)).toBe('generate-api');
        },
    );

    test.each(['app', 'api', 'e2e', 'tests', 'my-app', 'ad', 'web', ''])(
        '%s matches no command, even with add in the list',
        (word) => {
            expect(nearestMatch(word, COMMANDS)).toBeUndefined();
        },
    );

    test('suggests the closest flag', () => {
        expect(nearestMatch('verbos', FLAGS)).toBe('verbose');
        expect(nearestMatch('dryrun', FLAGS)).toBe('dry-run');
        expect(nearestMatch('browser', FLAGS)).toBe('browsers');
        expect(nearestMatch('apii', FLAGS)).toBe('api');
    });

    test('suggests nothing for an unrelated word', () => {
        expect(nearestMatch('nope', FLAGS)).toBeUndefined();
    });
});

describe('flagSuggestion', () => {
    test('names the unknown flag and the closest one, ignoring a value', () => {
        expect(flagSuggestion(['--verbos=1'], FLAGS)).toBe(
            'Unknown option --verbos. Did you mean --verbose?',
        );
    });

    test.each([
        ['--pon', '--pom'],
        ['--ap', '--api'],
        ['--pmo', '--pom'],
        ['--aip', '--api'],
    ])('%s is close to %s, although commands that short must match exactly', (typed, meant) => {
        expect(flagSuggestion([typed], FLAGS)).toBe(
            `Unknown option ${typed}. Did you mean ${meant}?`,
        );
    });

    test('says nothing for known flags, distant ones or words after --', () => {
        expect(flagSuggestion(['--help', '--nope'], FLAGS)).toBeUndefined();
        expect(flagSuggestion(['--', '--verbos'], FLAGS)).toBeUndefined();
    });
});
