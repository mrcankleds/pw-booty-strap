// Checks the `api` and `apiOptions` of `defineConfig` and fills in their defaults. The types that
// users see are in `src/define-config.ts`, which every test worker loads, so that it stays free of Zod.
// The compiler keeps the two equal.

import { isAbsolute } from 'node:path';
import * as z from 'zod';
import type { IApiSettings, IApiTestKinds, IRefusalStatuses } from '../define-config.ts';
import { DEFAULT_API_OUTPUT } from '../lib/settings/index.ts';
import {
    CRUD_OPERATIONS,
    FILTER_MODES,
    HTTP_METHODS,
    type TCleanUpSetting,
    type TFilterMode,
} from './types/index.ts';

/**
 * Allowed API slugs: a camelCase identifier, so a slug works as a folder name, a property
 * (`api.users`) and the stem of a constant (`USERS_API`).
 *
 * @internal
 */
const SLUG_PATTERN = /^[a-z][a-zA-Z0-9]{0,49}$/u;

/**
 * Allowed `resources` keys: an HTTP method, one space and an OpenAPI path, as in
 * `"POST /users/{id}/activate"`.
 *
 * @internal
 */
const ROUTE_PATTERN = new RegExp(`^(?:${HTTP_METHODS.join('|')}) /[^\\s]*$`, 'u');

/**
 * Allowed resource names: PascalCase, so they slot into `T{Resource}Request`.
 *
 * @internal
 */
const RESOURCE_PATTERN = /^[A-Z][a-zA-Z0-9]*$/u;

/**
 * Where the identities file is looked for when `identities` is not set.
 *
 * @internal
 */
export const DEFAULT_IDENTITIES_PATH = 'tests/auth/identities.ts';

/**
 * Builds a record schema whose invalid keys are reported with `message`. Zod would otherwise say
 * only "Invalid key in record".
 *
 * @typeParam TValue - The value schema.
 * @param pattern - The pattern every key must match.
 * @param message - What to tell the user when a key does not match.
 * @param value - The schema for each value.
 * @returns The record schema.
 */
function keyedRecord<TValue extends z.ZodType>(
    pattern: RegExp,
    message: string,
    value: TValue,
): z.ZodRecord<z.ZodString, TValue> {
    return z.record(z.string().regex(pattern), value, {
        error: (issue) => (issue.code === 'invalid_key' ? message : undefined),
    });
}

/**
 * Reports whether a path stays inside the project: relative, and never stepping up with `..`.
 *
 * @param path - The configured path.
 * @returns `true` when the path is safe to write below.
 */
function isInsideProject(path: string): boolean {
    return !isAbsolute(path) && !path.split(/[\\/]/u).includes('..');
}

/**
 * A correction to the CRUD guess for one route.
 *
 * @internal
 */
const RESOURCE_OVERRIDE_SCHEMA = z.strictObject({
    resource: z.string().regex(RESOURCE_PATTERN, 'Use a PascalCase resource name, such as User.'),
    operation: z.enum(CRUD_OPERATIONS).exclude(['partial']),
});

/**
 * The characters that HTTP allows in the name of a header.
 *
 * @internal
 */
const HEADER_PATTERN = /^[\w!#$%&'*+.^`|~-]+$/u;

/**
 * A schema that is downloaded as an identity.
 *
 * @internal
 */
const SCHEMA_SOURCE_SCHEMA = z.strictObject({
    url: z.url({ protocol: /^https?$/u }),
    identity: z.string().min(1),
    header: z.string().regex(HEADER_PATTERN).optional(),
});

/** The statuses of one kind of refusal. A 2xx would let a test pass that nothing was refused in. */
const STATUSES_SCHEMA = z
    .array(z.int().min(400).max(499), { error: 'Use a list of statuses, such as [400, 409].' })
    .min(1, 'Give at least one status, or leave the setting out.')
    .optional();

/**
 * The statuses that count as a refusal.
 *
 * @internal
 */
const REFUSALS_SCHEMA = z
    .strictObject({
        brokenValues: STATUSES_SCHEMA,
        noSignIn: STATUSES_SCHEMA,
        unknownId: STATUSES_SCHEMA,
    })
    .optional();

/**
 * The kinds of generated tests, each of which can be left out.
 *
 * @internal
 */
const TEST_KINDS_SCHEMA = z.strictObject({
    brokenValues: z.boolean().optional(),
    filters: z.boolean().optional(),
    limits: z.boolean().optional(),
    noSignIn: z.boolean().optional(),
    permissions: z.boolean().optional(),
    unknownId: z.boolean().optional(),
});

/** What `generateTests` accepts, for messages. */
const TEST_KINDS_TEXT = `an object that leaves out kinds of tests, such as { brokenValues: false }. The kinds are ${Object.keys(TEST_KINDS_SCHEMA.shape).join(', ')}.`;

/** The kinds of schema that `type` can name. */
const API_TYPES = ['graphql', 'openapi'] as const;

/**
 * The settings for one API.
 *
 * @internal
 */
const API_ENTRY_SCHEMA = z.strictObject({
    schema: z
        .union([z.string().min(1), z.array(z.string().min(1)).min(1), SCHEMA_SOURCE_SCHEMA], {
            error: 'Use a URL, a file, a list of files, or { url, identity } with an optional header name.',
        })
        .optional(),
    type: z.enum(API_TYPES).optional(),
    baseUrl: z.url({ protocol: /^https?$/u }).optional(),
    requireBodies: z.boolean().default(true),
    requireResponseFields: z.boolean().default(false),
    filter: z.enum(FILTER_MODES).optional(),
    includeErrorBody: z.boolean().optional(),
    cleanUp: z.literal(false).optional(),
    generateTests: z
        .union([z.literal(false), TEST_KINDS_SCHEMA], {
            error: `Use false, or ${TEST_KINDS_TEXT}`,
        })
        .optional(),
    allowPermanent: z.boolean().optional(),
    refusals: REFUSALS_SCHEMA,
    resources: keyedRecord(
        ROUTE_PATTERN,
        'Use "METHOD /path", such as "POST /users".',
        RESOURCE_OVERRIDE_SCHEMA,
    ).default({}),
});

/**
 * What `generate-api` works from: both settings after validation, with every default filled in.
 *
 * @internal
 */
export interface IResolvedApiConfig {
    /** Where generated files go. */
    readonly output: string;
    /**
     * The file that exports `IDENTITIES`, when the settings name one. Otherwise
     * {@link DEFAULT_IDENTITIES_PATH} is used if it is there.
     */
    readonly identities?: string | undefined;
    /** How `filterBy` finds its matches, unless an API says otherwise. */
    readonly filter: TFilterMode;
    /** Whether an `ApiError`'s message shows the response body, unless an API says otherwise. */
    readonly includeErrorBody: boolean;
    /** Whether what tests create is deleted, and as whom. */
    readonly cleanUp: TCleanUpSetting;
    /** Whether tests are written, or which kinds are left out, unless an API says otherwise. */
    readonly generateTests: boolean | IApiTestKinds;
    /** Whether tests may leave data behind. The running tests read it from the config themselves. */
    readonly allowPermanent: boolean;
    /** The statuses that count as a refusal, unless an API says otherwise. */
    readonly refusals?: IRefusalStatuses | undefined;
    /** The settings of each API, by slug. */
    readonly api: Readonly<Record<string, z.output<typeof API_ENTRY_SCHEMA>>>;
}

/**
 * `api` and `apiOptions` as written, and the {@link IResolvedApiConfig} that they become.
 *
 * @internal
 */
const API_SETTINGS_SCHEMA = z
    .strictObject({
        api: keyedRecord(
            SLUG_PATTERN,
            'Use a camelCase slug, such as users or billingV2.',
            API_ENTRY_SCHEMA,
        ).refine((api) => Object.keys(api).length > 0, 'Configure at least one API.'),
        apiOptions: z
            .strictObject({
                output: z
                    .string()
                    .min(1)
                    .refine(isInsideProject, 'Use a relative path inside the project.')
                    .default(DEFAULT_API_OUTPUT),
                identities: z
                    .string()
                    .min(1)
                    .refine(isInsideProject, 'Use a relative path inside the project.')
                    .optional(),
                filter: z.enum(FILTER_MODES).default('auto'),
                includeErrorBody: z.boolean().default(false),
                cleanUp: z
                    .union([z.boolean(), z.strictObject({ identity: z.string().min(1) })])
                    .default(false),
                generateTests: z
                    .union([z.boolean(), TEST_KINDS_SCHEMA], {
                        error: `Use true, false, or ${TEST_KINDS_TEXT}`,
                    })
                    .default(false),
                allowPermanent: z.boolean().default(false),
                refusals: REFUSALS_SCHEMA,
            })
            .refine(({ cleanUp, generateTests }) => generateTests === false || cleanUp !== false, {
                path: ['generateTests'],
                error: 'Generated tests create data. Set `cleanUp: true` as well, to delete it.',
            })
            .prefault({}),
    })
    .superRefine(({ api, apiOptions }, context) => {
        for (const [slug, entry] of Object.entries(api)) {
            const isOn = apiOptions.generateTests !== false;
            if (!isOn && typeof entry.generateTests === 'object') {
                context.addIssue({
                    code: 'custom',
                    path: ['api', slug, 'generateTests'],
                    message:
                        'Has no effect yet, because no tests are written. Set `generateTests: true` in `apiOptions` as well.',
                });
            }
            if (isOn && entry.generateTests !== false && entry.cleanUp === false) {
                context.addIssue({
                    code: 'custom',
                    path: ['api', slug, 'cleanUp'],
                    message:
                        'Generated tests create data, which needs clean-up. Set `generateTests: false` for this API as well.',
                });
            }
        }
    })
    .transform(({ api, apiOptions }) => ({ ...apiOptions, api })) satisfies z.ZodType<
    IResolvedApiConfig,
    IApiSettings & Required<Pick<IApiSettings, 'api'>>
>;

/**
 * Validates `api` and `apiOptions`, whose shape is unknown until now: Node and Playwright run a
 * config file without checking its types.
 *
 * @param settings - An object with both settings.
 * @param configFile - The file they came from, for the message.
 * @returns The validated config, with defaults applied.
 * @throws An `Error` listing every problem when a setting is invalid.
 *
 * @internal
 */
export function parseApiSettings(
    settings: unknown,
    configFile = 'playwright.config.ts',
): IResolvedApiConfig {
    const result = API_SETTINGS_SCHEMA.safeParse(settings);
    if (!result.success) {
        throw new Error(
            `Invalid API settings in ${configFile}:\n${z.prettifyError(result.error)}`,
            {
                cause: result.error,
            },
        );
    }
    return result.data;
}
