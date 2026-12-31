// The tags that generated tests carry, and how a project adds its own. A tag answers "when would I run
// only these?"; folders and file names already say where a test lives.

/**
 * A tag, as Playwright wants it: text that starts with `@`.
 *
 * @public
 */
export type TTag = `@${string}`;

/**
 * Tags by name, on their own or in groups.
 *
 * @public
 */
export type TTagList = Readonly<Record<string, TTag | Readonly<Record<string, TTag>>>>;

/**
 * The built-in tags, in groups. Generated tests use them, and your own tests can too. None of them is
 * required.
 *
 * @remarks
 * Add your own with {@link defineTags}. Run tests by tag with `npx playwright test --grep @smoke`, or
 * give a project a `grep` with {@link withTag}.
 *
 * A group with `any` is a tag with narrower tags below it. Their text starts with its text, as in `@crud`
 * and `@crud/create`. So `--grep @crud` also runs every test tagged `@crud/create`, and a test needs only
 * the narrower one.
 *
 * Otherwise no tag is the start of another one, because `--grep @api` would also run tests with
 * `@api-shop`.
 *
 * @example
 * ```ts
 * test('a basket can be paid for', { tag: [TAGS.layer.ui, TAGS.run.smoke] }, async ({ web }) => {
 *     // …
 * });
 * ```
 *
 * @public
 */
export const TAGS = {
    /** What a test goes through: an API, a page or a whole journey. */
    layer: {
        /** Calls an API without a browser. On every generated API test. */
        api: '@api',
        /** Uses a page in a browser. On every generated UI test. */
        ui: '@ui',
        /** Follows a whole journey, across several pages or systems. For your own tests. */
        e2e: '@e2e',
    },
    /** When to run a test, and where it may run. */
    run: {
        /** Quick, and shows whether the system works at all. On generated tests that open or list something. */
        smoke: '@smoke',
        /** Part of the full run before a release. For your own tests. */
        regression: '@regression',
        /** Takes long enough to leave out of a quick run. For your own tests. */
        slow: '@slow',
        /** Fails now and then, and is kept apart until it is repaired. For your own tests. */
        quarantine: '@quarantine',
        /**
         * Changes nothing: it only sends requests that read. On generated tests that suit a live site.
         * A page can still save something by itself when a test opens it.
         */
        noChanges: '@no-changes',
    },
    /** What a test does with a record. Generated API tests have one of these, also those that are refused. */
    crud: {
        /** Any of the tags below. Give it to a test that does several of them. */
        any: '@crud',
        /** Creates a record: `POST`. Also found by `@crud`. */
        create: '@crud/create',
        /** Reads records: `GET`. Also found by `@crud`. */
        read: '@crud/read',
        /** Changes a record: `PUT` and `PATCH`. Also found by `@crud`. */
        update: '@crud/update',
        /** Deletes a record: `DELETE`. Also found by `@crud`. */
        delete: '@crud/delete',
    },
    /** What a test checks. */
    check: {
        /** Something goes wrong on purpose, and has to be handled. On generated tests of refused requests. */
        negative: '@negative',
        /** Values at a limit are accepted, and input that breaks a rule is refused. On generated API tests. */
        validation: '@validation',
        /** People with a disability can use it. On generated tests of accessibility, small screens, the keyboard and forms. */
        accessibility: '@accessibility',
        /** It looks right, usually by comparing screenshots. For your own tests. */
        visual: '@visual',
        /** It is fast enough. On generated Lighthouse tests, which also check good practice, SEO and AI agents. */
        performance: '@performance',
    },
    /** Whether a system resists misuse. */
    security: {
        /** Any security test, also those with a tag below. Give it to a test that no tag below describes. */
        any: '@security',
        /** Who may do what. On generated API tests without a sign-in, and of permissions. Also found by `@security`. */
        auth: '@security/auth',
    },
    /** Written by this package. On every generated test. */
    generated: '@generated',
} as const satisfies TTagList;

/**
 * Where each built-in tag is in {@link TAGS}, such as `run.smoke`. Generators write `TAGS.` before it.
 *
 * @internal
 */
export type TTagPath = {
    [TName in keyof typeof TAGS]: (typeof TAGS)[TName] extends TTag
        ? TName
        : `${TName}.${Extract<keyof (typeof TAGS)[TName], string>}`;
}[keyof typeof TAGS];

/**
 * The built-in tags and a project's own, by name.
 *
 * @typeParam TOwn - The project's own tags.
 *
 * @public
 */
export type TTags<TOwn extends TTagList> = typeof TAGS & Readonly<TOwn>;

/**
 * A project's own tags, with a message in place of each name that is built in. In a group with `any`,
 * the other tags must start with that tag and a `/`.
 *
 * @typeParam TOwn - The project's own tags.
 *
 * @public
 */
export type TOwnTags<TOwn> = {
    readonly [TName in keyof TOwn]: TName extends keyof typeof TAGS
        ? `"${TName}" is a built-in name. Choose another one.`
        : TOwn[TName] extends Readonly<Record<'any', infer TParent extends TTag>>
          ? {
                readonly [TChild in keyof TOwn[TName]]: TChild extends 'any'
                    ? TParent
                    : `${TParent}/${string}`;
            }
          : TOwn[TName];
};

/** What a tag looks like. A space would make it two words, of which Playwright finds only one. */
const TAG_PATTERN = /^@[^\s@]+$/u;

/**
 * Lists the tags of a list, also those in groups.
 *
 * @param list - The tags.
 * @returns Where each tag is, such as `run.smoke`, and the tag.
 */
function entriesOf(list: TTagList): readonly (readonly [path: string, tag: TTag])[] {
    return Object.entries(list).flatMap(([name, value]) =>
        typeof value === 'string'
            ? [[name, value] as const]
            : Object.entries(value).map(([child, tag]) => [`${name}.${child}`, tag] as const),
    );
}

/**
 * Checks that the narrower tags of each group start with its `any`, because `--grep` finds them by that.
 *
 * @param list - The tags.
 * @throws An `Error` when one does not.
 */
function checkGroups(list: TTagList): void {
    for (const [name, group] of Object.entries(list)) {
        const parent = typeof group === 'string' ? undefined : group['any'];
        if (typeof group === 'string' || parent === undefined) {
            continue;
        }
        for (const [child, tag] of Object.entries(group)) {
            if (child !== 'any' && !tag.startsWith(`${parent}/`)) {
                throw new Error(
                    `The tag "${tag}" (${name}.${child}) must start with "${parent}/", so that "${parent}" finds it too.`,
                );
            }
        }
    }
}

/**
 * Adds a project's own tags to {@link TAGS}, so that every test takes them from one list.
 *
 * @remarks
 * A misspelt tag does not fail: its tests are just never run. Names from a list are completed by your
 * editor and checked by the compiler.
 *
 * Useful tags name something that you would run by itself, such as a feature or a team. Give them to
 * generated tests as well, with `tags` in `test-data.ts` and `page-data.ts`.
 *
 * Tags that belong together can be a group. With `any`, the group is a tag too, and running it also runs
 * the tests with its narrower tags.
 *
 * @example
 * ```ts
 * // tests/tags.ts
 * export const TAGS = defineTags({
 *     checkout: '@checkout',
 *     payment: { any: '@payment', card: '@payment/card', refund: '@payment/refund' },
 * });
 * ```
 *
 * @typeParam TOwn - The project's own tags, inferred.
 * @param own - The tags, by the name that tests use.
 * @returns The built-in tags and yours.
 * @throws An `Error` when a name or a tag is taken, when a tag is not `@` and one word, or when a tag
 * in a group does not start with the group's `any`.
 *
 * @public
 */
export function defineTags<const TOwn extends TTagList>(own: TOwn & TOwnTags<TOwn>): TTags<TOwn> {
    const names = new Map<string, string>(entriesOf(TAGS).map(([name, tag]) => [tag, name]));
    // The compiler checks this too, but Playwright runs tests without checking types.
    const taken = Object.keys(own).find((name) => name in TAGS);
    if (taken !== undefined) {
        throw new Error(`"${taken}" is a built-in name. Choose another one.`);
    }
    for (const [name, tag] of entriesOf(own)) {
        if (!TAG_PATTERN.test(tag)) {
            throw new Error(
                `The tag "${tag}" (${name}) must be "@" and one word, such as "@checkout".`,
            );
        }
        const same = names.get(tag);
        if (same !== undefined) {
            throw new Error(`"${name}" and "${same}" are both ${tag}. Give each its own tag.`);
        }
        names.set(tag, name);
    }
    checkGroups(own);
    return { ...TAGS, ...own };
}

/**
 * Makes the pattern that finds tests with a tag, for `grep` and `grepInvert` in `playwright.config.ts`.
 *
 * @remarks
 * It matches whole tags, so `withTag('@api')` leaves out a test tagged `@api-shop`. It also matches the
 * tags below one, so `withTag(TAGS.crud.any)` finds a test tagged `@crud/create`.
 *
 * @example
 * ```ts
 * projects: [
 *     { name: 'api', grep: withTag(TAGS.layer.api) },
 *     { name: 'chromium', grepInvert: withTag(TAGS.layer.api, TAGS.run.slow) },
 * ],
 * ```
 *
 * @param tags - The tags. A test with any of them matches.
 * @returns The pattern.
 *
 * @public
 */
export function withTag(...tags: readonly [TTag, ...TTag[]]): RegExp {
    const any = tags
        .map((tag) => tag.replaceAll(/[$()*+.?[\\\]^{|}]/gu, String.raw`\$&`))
        .join('|');
    // Playwright matches against the file, the titles and the tags of a test, with a space between
    // them. A file in a folder that is named like a tag, such as `@api/users.spec.ts`, does not count.
    return new RegExp(String.raw`(?<!\S)(?:${any})(?![^\s/]|/\S*\.[cm]?[jt]sx?(?!\S))`, 'u');
}
