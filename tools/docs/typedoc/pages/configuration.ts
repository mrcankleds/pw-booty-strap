import { placePages } from './definitions.ts';
import type { IPageDefinition } from './definitions.ts';

/** The Configuration page. */
export const CONFIGURATION_PAGES: readonly IPageDefinition[] = placePages(
    [
        { label: 'defineConfig', lead: 'defineConfig', sources: ['src/define-config.ts'] },
        {
            label: 'Tags',
            introduction:
                'Group tests, so that you can run only some of them. Generated tests have tags already.',
            names: ['TAGS', 'defineTags', 'withTag'],
            sources: ['src/tags.ts'],
            supporting: ['TOwnTags', 'TTagList', 'TTags'],
        },
    ],
    'config',
    'config',
    ['Configuration'],
);
