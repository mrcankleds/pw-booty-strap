import { Application } from 'typedoc';
import type { MarkdownApplication } from 'typedoc-plugin-markdown';
import { keepSourceTypes } from './convert/index.ts';
import { PageMap } from './pages/index.ts';
import { ReferenceRouter, ReferenceTheme } from './site/index.ts';

/** The name the router and theme are registered under, as used in `config/typedoc.json`. */
const PLUGIN_NAME = 'reference';

/**
 * TypeDoc plugin: writes the API Reference as one page per concept instead of one per export.
 *
 * @param app - The TypeDoc application, already extended by `typedoc-plugin-markdown`.
 */
export function load(app: MarkdownApplication): void {
    keepSourceTypes(app);
    app.renderer.defineRouter(PLUGIN_NAME, ReferenceRouter);
    app.renderer.defineTheme(PLUGIN_NAME, ReferenceTheme);
    // Validation also runs without output, so `bun run lint` reports an export with no page.
    app.on(Application.EVENT_VALIDATE_PROJECT, (project) => {
        new PageMap(project).problems.forEach((problem) => {
            app.logger.error(problem);
        });
    });
}
