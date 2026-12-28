{{pageDataImports}}
import { ExamplePage } from './example.page.js';
import type * as pages from './index.js';

// What the generated UI tests cannot know about your pages. Changes count at once: run `ui:generate`
// again after adding a page object or changing its API. Your editor completes the names of pages and parts.
export const PAGE_DATA: TPageData<typeof pages, typeof test> = {
  ExamplePage: {
    // Only for pages that cannot be opened by their address alone, like this built-in one.
    open: async ({ web }) => web.create(ExamplePage).show(),
    // The message is empty until something is saved.
    hiddenAtFirst: ['form.message'],
    // Lighthouse opens a page by its address, and this one has none. Remove this for a real page.
    lighthouse: false,
  },
};
