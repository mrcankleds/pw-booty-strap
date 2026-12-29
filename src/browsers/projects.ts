import type { PlaywrightTestConfig, Project } from '@playwright/test';
import { TAGS, withTag, type TTag } from '../tags.ts';
import { browserList, browserUse } from './names.ts';

/**
 * Creates a project restricted to a single tag, intersecting it with global filters.
 *
 * @param config - The Playwright config holding the filters.
 * @param name - The project's name.
 * @param tag - The tag this project runs.
 * @param use - Optional browser settings.
 * @returns The tagged project.
 */
function once(
    config: PlaywrightTestConfig,
    name: string,
    tag: TTag,
    use?: Project['use'],
): Project {
    const globalExclusions = [config.grepInvert ?? []].flat();
    const tagPattern = withTag(tag);
    return {
        name,
        ...(use === undefined ? {} : { use }),
        ...(config.grep === undefined
            ? { grep: tagPattern }
            : {
                  grepInvert: [
                      ...globalExclusions,
                      new RegExp(`^(?![\\s\\S]*${tagPattern.source})`, tagPattern.flags),
                  ],
              }),
    };
}

/**
 * Adds browser projects and the projects that run tagged tests once.
 *
 * @param config - The user's merged Playwright config.
 * @param selection - The browser names.
 * @param api - Whether the config has typed APIs.
 * @param accessibility - Whether accessibility tests are configured.
 * @param lighthouse - Whether Lighthouse tests are configured.
 * @returns The Playwright config with the added projects.
 * @internal
 */
export function withBrowserProjects<TTest, TWorker>(
    config: PlaywrightTestConfig<TTest, TWorker>,
    selection: unknown,
    api: boolean,
    accessibility: boolean,
    lighthouse: boolean,
): PlaywrightTestConfig<TTest, TWorker>;
export function withBrowserProjects(
    config: PlaywrightTestConfig,
    selection: unknown,
    api: boolean,
    accessibility: boolean,
    lighthouse: boolean,
): PlaywrightTestConfig {
    if (selection === undefined) {
        return config;
    }
    const browsers = browserList(selection, 'browsers').map((name) => ({
        name,
        use: browserUse(name),
    }));
    const excluded = [
        ...(api ? [withTag(TAGS.layer.api)] : []),
        ...(accessibility ? [withTag(TAGS.check.accessibility)] : []),
        ...(lighthouse ? [withTag(TAGS.check.performance)] : []),
    ];
    const added = projectsFor(config, browsers, excluded, api, accessibility, lighthouse);
    assertUnique(config.projects ?? [], added);
    return { ...config, projects: [...(config.projects ?? []), ...added] };
}

/**
 * Builds the selected browsers and the single-run projects for configured layers.
 *
 * @param config - The Playwright config.
 * @param browsers - The selected browser projects.
 * @param excluded - The tags kept out of the regular browser projects.
 * @param api - Whether API tests run separately.
 * @param accessibility - Whether accessibility tests run separately.
 * @param lighthouse - Whether Lighthouse runs separately.
 * @returns The generated projects.
 */
function projectsFor(
    config: PlaywrightTestConfig,
    browsers: readonly { name: string; use: ReturnType<typeof browserUse> }[],
    excluded: readonly RegExp[],
    api: boolean,
    accessibility: boolean,
    lighthouse: boolean,
): Project[] {
    const first = browsers[0];
    const chromium = browsers.find(({ use }) => use.browserName === 'chromium');
    const grepInvert = [...[config.grepInvert ?? []].flat(), ...excluded];
    return [
        ...(api ? [once(config, 'api', TAGS.layer.api)] : []),
        ...(accessibility && first !== undefined
            ? [once(config, 'accessibility', TAGS.check.accessibility, first.use)]
            : []),
        ...(lighthouse && chromium !== undefined
            ? [
                  once(config, 'lighthouse', TAGS.check.performance, {
                      ...browserUse('chromium'),
                      ...(chromium.use.channel === undefined
                          ? {}
                          : { channel: chromium.use.channel }),
                  }),
              ]
            : []),
        ...browsers.map((project) => ({
            ...project,
            grepInvert,
        })),
    ];
}

/**
 * Refuses generated project names that are already taken.
 *
 * @param existing - The user's projects.
 * @param added - The new projects.
 */
function assertUnique(existing: readonly Project[], added: readonly Project[]): void {
    const names = new Set(existing.map(({ name }) => name));
    for (const { name } of added) {
        if (names.has(name)) {
            throw new Error(
                `Playwright project "${name ?? ''}" already exists. Rename it or choose a different browser.`,
            );
        }
        names.add(name);
    }
}
