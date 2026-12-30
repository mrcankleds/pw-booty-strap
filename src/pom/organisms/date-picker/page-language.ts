// How a calendar writes months and days in the language of its page.

/** The language of a page that does not say, or that a calendar was not translated into. */
const ENGLISH = 'en-US';

/**
 * Lists the languages in which the calendar of a page may be.
 *
 * @param declared - The language that the page declares.
 * @returns The languages, the most likely first. English is always one of them, because a calendar is
 * not always translated along with its page.
 *
 * @internal
 */
export function languagesFrom(declared: string): readonly string[] {
    // Some sites write `fr_CA`, which `Intl` refuses, like anything else that is no language.
    const language = declared.trim().replaceAll('_', '-');
    try {
        return [...new Set([...Intl.getCanonicalLocales(language || ENGLISH), ENGLISH])];
    } catch {
        return [ENGLISH];
    }
}

/**
 * Writes a date in each way that calendars in these languages do: with the digits of the language, or
 * with those of English.
 *
 * @param languages - The languages.
 * @param write - Writes it, with the settings for one language.
 * @returns The texts, each once.
 */
function inEachWay(
    languages: readonly string[],
    write: (language: string, settings: Intl.DateTimeFormatOptions) => readonly string[],
): readonly string[] {
    const texts = languages.flatMap((language) => {
        const { calendar } = new Intl.DateTimeFormat(language).resolvedOptions();
        // The Buddhist calendar has the same months. Others do not, and sites seldom use them.
        const settings = { calendar: calendar === 'buddhist' ? calendar : 'gregory' };
        return [settings, { ...settings, numberingSystem: 'latn' }].flatMap((each) =>
            write(language, each),
        );
    });
    return [...new Set(texts)];
}

/**
 * Writes a month as the headings of calendars do. Some languages put a word or a sign between the month
 * and the year, as in "febrero de 2020", which many calendars leave out.
 *
 * @param date - A date in the month.
 * @param languages - The languages.
 * @returns The texts, the most likely first.
 *
 * @internal
 */
export function monthNames(date: Date, languages: readonly string[]): readonly string[] {
    return inEachWay(languages, (language, settings) => {
        const text = (parts: Intl.DateTimeFormatOptions): string =>
            new Intl.DateTimeFormat(language, { ...settings, ...parts }).format(date);
        return [
            text({ month: 'long', year: 'numeric' }),
            `${text({ month: 'long' })} ${text({ year: 'numeric' })}`,
        ];
    });
}

/**
 * Writes the day of a month as calendars do, such as "14" and, in Japanese, "14日".
 *
 * @param date - The date.
 * @param languages - The languages.
 * @returns The texts, the plain number first.
 *
 * @internal
 */
export function dayNumbers(date: Date, languages: readonly string[]): readonly string[] {
    const written = inEachWay(languages, (language, settings) => [
        new Intl.DateTimeFormat(language, { ...settings, day: 'numeric' }).format(date),
    ]);
    return [...new Set([String(date.getDate()), ...written])];
}

/**
 * Makes headings comparable: capital letters, spaces and invisible marks of direction differ from one
 * calendar to the next.
 *
 * @param heading - The text.
 * @returns It, without them.
 *
 * @internal
 */
export function comparable(heading: string): string {
    return heading.replaceAll(/[\s\u061C\u200E\u200F]+/gu, '').toLowerCase();
}
