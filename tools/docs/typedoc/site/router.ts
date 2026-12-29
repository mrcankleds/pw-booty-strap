import { ReflectionKind, Slugger } from 'typedoc';
import type { DeclarationReflection, PageDefinition, ProjectReflection, Reflection } from 'typedoc';
import { MemberRouter } from 'typedoc-plugin-markdown';
import { inheritanceOf, originOf, PageMap } from '../pages/index.ts';
import type { IClassEntry, IReferencePage } from '../pages/index.ts';
import { RESERVED_IDS, SECTION_IDS, classSectionIds } from '../render/index.ts';

/** The page kind that {@link ReferenceRouter} gives to pages covering a whole concept. */
const REFERENCE_PAGE = 'reference';

/** An inherited member, which has no entry on the page of its class. */
interface IHidden {
    /** The member. */
    readonly member: DeclarationReflection;
    /** The class that inherits it. */
    readonly owner: DeclarationReflection;
}

/** Gives each concept one page, and everything else on it a stable anchor. */
export class ReferenceRouter extends MemberRouter {
    /** Which export is on which page. Set by {@link ReferenceRouter.buildPages}. */
    private pageMap: PageMap | undefined;

    /** The pages that cover a whole concept. */
    public get referencePages(): readonly IReferencePage[] {
        return this.pageMap?.pages ?? [];
    }

    /** The exports that pass on a declaration from elsewhere. */
    public get aliases(): PageMap['references'] {
        return this.pageMap?.references ?? [];
    }

    /**
     * Decides every page of the site.
     *
     * @param project - The converted project.
     * @returns The pages to write.
     */
    public override buildPages(project: ProjectReflection): PageDefinition[] {
        const pageMap = new PageMap(project);
        this.pageMap = pageMap;
        const pages = super.buildPages(project);
        const hidden: IHidden[] = [];
        const added = pageMap.pages.map((page) => this.addPage(page, hidden));
        // Links to an inherited member lead to its entry on the class that declares it.
        for (const { member, owner } of hidden) {
            const source = originOf(member)?.reflection;
            const target = source && this.fullUrls.has(source) ? source : owner;
            this.share(member, target);
        }
        for (const reference of pageMap.references) {
            const target = reference.getTargetReflectionDeep();
            if (this.fullUrls.has(target)) {
                this.share(reference, target);
            }
        }
        return [...pages, ...added];
    }

    /**
     * Gives an export its own page unless it shares one.
     *
     * @param reflection - The module or export to route.
     * @param outPages - The pages found so far, which this adds to.
     */
    public override buildChildPages(reflection: Reflection, outPages: PageDefinition[]): void {
        const isReference = reflection.isDeclaration() && reflection.isReference();
        if (!isReference && !this.pageMap?.pageOf(reflection)) {
            super.buildChildPages(reflection, outPages);
        }
    }

    /**
     * Finds the page rendered from a model.
     *
     * @param model - The page event's model.
     * @returns The page, or `undefined` for an index page.
     */
    public pageFor(model: unknown): IReferencePage | undefined {
        return this.referencePages.find((page) => page.model === model);
    }

    /** Routes a page and everything on it. */
    private addPage(page: IReferencePage, hidden: IHidden[]): PageDefinition {
        const { model, lead, options } = page;
        const url = `${page.definition.path}${this.extension}`;
        const ids = new Set<string>(RESERVED_IDS);
        this.fullUrls.set(model, url);
        this.sluggers.set(model, new Slugger(this.sluggerConfiguration));
        if (lead) {
            this.placeMembers({ declaration: lead, options }, page, ids, '', hidden);
        }
        for (const entry of page.classes) {
            const id = uniqueId(entry.declaration.name, ids);
            classSectionIds(id).forEach((section) => ids.add(section));
            this.place(entry.declaration, url, id);
            this.placeMembers(entry, page, ids, `${id}-`, hidden);
        }
        const items = [...page.functions, ...page.constants, ...page.types, ...page.supporting];
        for (const item of items) {
            const id = uniqueId(item.name, ids);
            this.place(item, url, id);
            item.children?.forEach((child) => {
                this.place(child, url, uniqueId(`${id}-${child.name}`, ids));
            });
        }
        return { kind: REFERENCE_PAGE, model, url };
    }

    /** Gives each member that a class or interface declares, and each option, its own anchor. */
    private placeMembers(
        { declaration, options }: IClassEntry,
        page: IReferencePage,
        ids: Set<string>,
        prefix: string,
        hidden: IHidden[],
    ): void {
        const url = `${page.definition.path}${this.extension}`;
        // A namespace's members are listed with the page's other exports.
        if (declaration.kindOf(ReflectionKind.Namespace)) {
            return;
        }
        for (const member of declaration.children ?? []) {
            if (member.kindOf(ReflectionKind.Constructor)) {
                const usage = `${prefix}${SECTION_IDS.usage}`;
                this.place(member, url, usage);
            } else if (!inheritanceOf(member)) {
                this.place(member, url, uniqueId(`${prefix}${member.name}`, ids));
            } else {
                hidden.push({ member, owner: declaration });
            }
        }
        if (options) {
            this.place(options, url, `${prefix}${SECTION_IDS.options}`);
            options.children?.forEach((option) => {
                this.place(option, url, uniqueId(`${prefix}option-${option.name}`, ids));
            });
        }
    }

    /** Points a reflection, and anything nested in it, at one anchor. */
    private place(reflection: Reflection, url: string, id: string): void {
        this.fullUrls.set(reflection, `${url}#${id}`);
        this.anchors.set(reflection, id);
        reflection.traverse((child) => {
            this.place(child, url, id);
            return true;
        });
    }

    /** Gives a reflection, and anything nested in it, the address of another. */
    private share(reflection: Reflection, target: Reflection): void {
        const url = this.fullUrls.get(target);
        if (url === undefined) {
            return;
        }
        this.fullUrls.set(reflection, url);
        const anchor = this.anchors.get(target);
        if (anchor !== undefined) {
            this.anchors.set(reflection, anchor);
        }
        reflection.traverse((child) => {
            this.share(child, target);
            return true;
        });
    }
}

/** Turns a name into a heading id that is not yet in use, and reserves it. */
function uniqueId(name: string, ids: Set<string>): string {
    const base = name.toLowerCase().replace(/[^\w-]+/g, '');
    let id = base;
    for (let count = 1; ids.has(id); count += 1) {
        id = `${base}-${String(count)}`;
    }
    ids.add(id);
    return id;
}
