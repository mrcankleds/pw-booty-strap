/** What one page of the API Reference covers. */
export interface IPageDefinition {
    /** The page's address below `/api`, without an extension, such as `pom/organisms/dialog`. */
    readonly path: string;
    /** The sidebar categories that lead to the page, outermost first. */
    readonly section: readonly string[];
    /** The TypeDoc module that exports everything on the page. */
    readonly module: TModuleName;
    /** The page's name in the sidebar and on its section index. */
    readonly label: string;
    /** The export the page is about. Without one, the page is titled by its label. */
    readonly lead?: string;
    /** A sentence for a page whose lead says nothing about it, or that has no lead. */
    readonly introduction?: string;
    /** Source folders (with a trailing slash) or files whose exports belong on the page. */
    readonly sources?: readonly string[];
    /** Further exports that belong on the page, by name. Classes appear in this order. */
    readonly names?: readonly string[];
    /** Exports listed under Supporting Types, besides those recognised automatically. */
    readonly supporting?: readonly string[];
}

/** The TypeDoc module of each entry point. */
type TModuleName = 'config' | 'pom' | 'api' | 'auth';

/** One of the four parts of the reference, which has an index page of its own. */
export interface ISection {
    /** The TypeDoc module it documents. */
    readonly module: TModuleName;
    /** Its heading and sidebar label. */
    readonly title: string;
    /** The package entry point that consumers import from. */
    readonly importPath: string;
    /** What it is for, in one sentence. */
    readonly introduction: string;
}

/** The sections, in sidebar order. */
export const SECTIONS: readonly ISection[] = [
    {
        module: 'config',
        title: 'Configuration',
        importPath: 'pw-booty-strap',
        introduction: 'The one config file, for Playwright and your typed APIs.',
    },
    {
        module: 'pom',
        title: 'Page Objects',
        importPath: 'pw-booty-strap/pom',
        introduction: 'Typed page objects and components for Playwright Test.',
    },
    {
        module: 'api',
        title: 'API Testing',
        importPath: 'pw-booty-strap/api',
        introduction: 'A typed client, fixtures and mocks generated from your OpenAPI documents.',
    },
    {
        module: 'auth',
        title: 'Authentication',
        importPath: 'pw-booty-strap/auth',
        introduction: 'Identities and tokens for tests that have to sign in.',
    },
];

/** Turns a name into a file name: `TextInput` becomes `text-input`. */
export const toFileName = (name: string): string =>
    name
        .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .replace(/ /g, '-')
        .toLowerCase();

/** What differs from one page of a sidebar category to the next. */
export type TEntry = Omit<IPageDefinition, 'path' | 'section' | 'module'>;

/**
 * Places entries in one sidebar category, each at the address its label gives it.
 *
 * @param entries - The pages, in sidebar order.
 * @param folder - The address below `/api` that holds them.
 * @param module - The module that exports what they cover.
 * @param section - The sidebar categories that lead to them.
 * @returns The page definitions.
 */
export const placePages = (
    entries: readonly TEntry[],
    folder: string,
    module: TModuleName,
    section: readonly string[],
): readonly IPageDefinition[] =>
    entries.map((entry) => ({
        ...entry,
        path: `${folder}/${toFileName(entry.label)}`,
        section,
        module,
    }));
