/**
 * Playwright's `defineConfig`, which also takes the APIs to generate typed clients for, and the tags
 * that tests are grouped by.
 *
 * @remarks
 * Import `defineConfig` in `playwright.config.ts`. Projects without typed APIs can use the one of
 * `@playwright/test`. The `pw-booty-strap` command creates projects and adds to them; it has
 * no code version.
 *
 * @packageDocumentation
 * @module config
 */

export {
    defineConfig,
    type IApiEntryConfig,
    type IApiOptions,
    type IApiSettings,
    type IApiTestKinds,
    type IRefusalStatuses,
    type IResourceOverride,
    type ISchemaSource,
    type IUiLinkOptions,
    type IUiScreenOptions,
    type IUiOptions,
    type IUiSettings,
    type IUiWords,
    type TSchemaSetting,
    type TUiWord,
} from './define-config.ts';
export {
    defineTags,
    TAGS,
    withTag,
    type TOwnTags,
    type TTag,
    type TTagList,
    type TTags,
} from './tags.ts';
export {
    defineEnv,
    type IEnvDefaults,
    type IEnvOptions,
    type TBrowserLists,
    type TDefinedEnv,
} from './env/define-env.ts';
export type { TBrowser } from './browsers/names.ts';
