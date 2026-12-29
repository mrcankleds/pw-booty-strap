import { posix } from 'node:path';
import { ReflectionKind } from 'typedoc';
import type { ProjectReflection, Reflection } from 'typedoc';
import { MarkdownTheme, MarkdownThemeContext } from 'typedoc-plugin-markdown';
import type { MarkdownPageEvent, NavigationItem } from 'typedoc-plugin-markdown';
import { SECTIONS } from '../pages/index.ts';
import {
    CodeBlocks,
    EntryRenderer,
    IndexRenderer,
    PageRenderer,
    finishPage,
} from '../render/index.ts';
import { buildNavigation } from './navigation.ts';
import { ReferenceRouter } from './router.ts';

/** Resolves links on a concept page, which holds many exports besides its model. */
class ReferenceContext extends MarkdownThemeContext {
    /**
     * Finds the address of an export.
     *
     * @param reflection - The export or member to link to.
     * @returns The address relative to this page: only the anchor when it is on the same page,
     * and this page's file name when it is the page itself.
     */
    public override urlTo(reflection: Reflection): string {
        const own = this.router.getFullUrl(this.page.model);
        if (!this.router.hasUrl(reflection)) {
            return super.urlTo(reflection);
        }
        const url = this.router.getFullUrl(reflection);
        // By address and not by owner: the entry of an inherited member is on the page of another class.
        return url.startsWith(`${own}#`)
            ? url.slice(own.length)
            : posix.relative(posix.dirname(own), url);
    }
}

/** Renders concept pages with {@link PageRenderer}, and index pages with {@link IndexRenderer}. */
export class ReferenceTheme extends MarkdownTheme {
    /**
     * Renders a page.
     *
     * @param page - The page to write.
     * @returns The page's Markdown. Code blocks are filled in just before it is written.
     */
    public override render(page: MarkdownPageEvent): string {
        if (!page.isReflectionEvent()) {
            return super.render(page);
        }
        const router = this.referenceRouter;
        const { logger, options } = this.application;
        const context = new ReferenceContext(this, page, options);
        const code = new CodeBlocks(logger);
        page.preWriteAsyncJobs.push(async (event) => {
            const { contents, problems } = finishPage(await code.fill(event.contents));
            event.contents = contents;
            problems.forEach((problem) => {
                logger.error(`${event.url} has ${problem}`);
            });
        });
        const reference = router.pageFor(page.model);
        if (reference) {
            const entries = new EntryRenderer(context, code, router.aliases);
            return new PageRenderer(reference, entries).render();
        }
        const index = new IndexRenderer(router.referencePages, context);
        const module = SECTIONS.find(({ module: name }) => name === page.model.name);
        return page.model.kindOf(ReflectionKind.Module) && module
            ? index.section(module)
            : index.root(this.sectionsOf(page.project));
    }

    /**
     * Builds the sidebar.
     *
     * @param project - The converted project.
     * @returns The concept pages by category.
     */
    public override getNavigation(project: ProjectReflection): NavigationItem[] {
        const router = this.referenceRouter;
        return buildNavigation(this.sectionsOf(project), router.referencePages, (page) =>
            router.getFullUrl(page.model),
        );
    }

    /** Each section with its module and the address of its index page. */
    private sectionsOf(project: ProjectReflection) {
        const modules = project.getChildrenByKind(ReflectionKind.Module);
        return SECTIONS.flatMap((section) => {
            const model = modules.find(({ name }) => name === section.module);
            return model ? [{ ...section, model, url: this.router.getFullUrl(model) }] : [];
        });
    }

    /** The router, which this theme cannot work without. */
    private get referenceRouter(): ReferenceRouter {
        if (!(this.router instanceof ReferenceRouter)) {
            throw new TypeError('The "reference" theme needs the "reference" router.');
        }
        return this.router;
    }
}
