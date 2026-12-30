import { toFileName } from './definitions.ts';
import type { IPageDefinition } from './definitions.ts';

/** The sidebar category for each source folder whose subfolders each become one page. */
const COMPONENT_LEVELS: Readonly<Record<string, string>> = {
    molecules: 'Molecules',
    organisms: 'Organisms',
};

/** The atoms in each sidebar category below Atoms. The empty name is Atoms itself. */
const ATOMS: Readonly<Record<string, readonly string[]>> = {
    '': ['Button', 'DisclosureButton', 'Element', 'Link', 'ProgressBar', 'Selectable'],
    Form: ['Checkable', 'Checkbox', 'Radio', 'Slider', 'Switch', 'TextInput'],
    Item: ['MenuItem', 'Option', 'Tab', 'TreeItem'],
    Table: ['Cell', 'ColumnHeader', 'GridCell', 'Row'],
};

/** Types that belong to one atom. */
const ATOM_TYPES: Readonly<Record<string, readonly string[]>> = {
    ColumnHeader: ['TSortDirection'],
};

/** One page for each atom. */
const ATOM_PAGES: readonly IPageDefinition[] = Object.entries(ATOMS).flatMap(([group, names]) =>
    names.map((name) => ({
        path: ['pom/atoms', group.toLowerCase(), toFileName(name)].filter(Boolean).join('/'),
        section: ['Page Objects', 'Atoms', ...(group ? [group] : [])],
        module: 'pom' as const,
        label: name,
        lead: name,
        names: ATOM_TYPES[name] ?? [],
    })),
);

/** Turns a folder name into the class it holds: `alert-dialog` becomes `AlertDialog`. */
const toClassName = (folder: string): string =>
    folder.replace(/(?:^|-)(\w)/g, (_match, letter: string) => letter.toUpperCase());

/** Classes that share a component's folder, so they share its page. */
const COMPANIONS: Readonly<Record<string, string>> = { Alert: 'Toast', Select: 'CustomSelect' };

/** Types of one component that only connect its other types. */
const COMPONENT_PLUMBING: Readonly<Record<string, readonly string[]>> = {
    TextField: ['TTextFieldPartKey', 'TTextFieldPartLocators', 'TWhenErrorConfigured'],
};

/** The page for a component folder, or nothing when the file is not part of a component. */
const componentPage = (source: string): IPageDefinition | undefined => {
    const [, level = '', folder = ''] = /^src\/pom\/(\w+)\/([\w-]+)\//.exec(source) ?? [];
    const category = COMPONENT_LEVELS[level];
    if (category === undefined) {
        return undefined;
    }
    const lead = toClassName(folder);
    const companion = COMPANIONS[lead];
    const supporting = COMPONENT_PLUMBING[lead] ?? [];
    return {
        path: `pom/${level}/${folder}`,
        section: ['Page Objects', category],
        module: 'pom',
        label: companion === undefined ? lead : `${lead} and ${companion}`,
        lead,
        sources: [`src/pom/${level}/${folder}/`],
        supporting,
    };
};

/** One page for each component folder found in the source, in name order within its level. */
const componentPages = (sources: Iterable<string>): readonly IPageDefinition[] => {
    const pages = new Map<string, IPageDefinition>();
    for (const source of sources) {
        const page = componentPage(source);
        if (page) {
            pages.set(page.path, page);
        }
    }
    return [...pages.values()].sort((left, right) => left.path.localeCompare(right.path));
};

/** The pages after the components: what consumers write, and how to extend the library. */
const OTHER_PAGES: readonly IPageDefinition[] = [
    {
        path: 'pom/atoms/short-functions',
        section: ['Page Objects', 'Atoms'],
        module: 'pom',
        label: 'Short Functions',
        introduction:
            'Declare a control by its accessible name, in a section of `definePage`, in `defineComponent` or in the `elements` of a ready-made component.',
        sources: ['src/pom/atoms/controls.ts'],
    },
    {
        path: 'pom/templates/base-page',
        section: ['Page Objects', 'Templates'],
        module: 'pom',
        label: 'BasePage',
        lead: 'BasePage',
        names: ['TBasePageArgs'],
        sources: ['src/pom/utilities/index.ts'],
        supporting: ['IStandardUtilities', 'TBasePageArgs', 'TPageApi'],
    },
    {
        path: 'pom/templates/define-page',
        section: ['Page Objects', 'Templates'],
        module: 'pom',
        label: 'definePage',
        lead: 'definePage',
        sources: [
            'src/pom/templates/define-page.ts',
            'src/pom/templates/types.ts',
            'src/pom/base/within.ts',
        ],
        supporting: [
            'IConfiguredPage',
            'TDefinedPage',
            'TDefinedPageClass',
            'TDefinedPageOptions',
            'TNoSections',
            'TPageName',
            'TSectionComponent',
        ],
    },
    {
        path: 'pom/pages/test',
        section: ['Page Objects', 'Pages'],
        module: 'pom',
        label: 'test and expect',
        lead: 'test',
        names: ['expect', 'IBaseFixtures', 'IBaseFixtureOptions'],
    },
    {
        path: 'pom/pages/web-fixture',
        section: ['Page Objects', 'Pages'],
        module: 'pom',
        label: 'WebFixture',
        lead: 'WebFixture',
    },
    {
        path: 'pom/pages/accessibility-fixture',
        section: ['Page Objects', 'Pages'],
        module: 'pom',
        label: 'AccessibilityFixture',
        lead: 'AccessibilityFixture',
        sources: ['src/pom/accessibility/'],
    },
    {
        path: 'pom/pages/lighthouse-fixture',
        section: ['Page Objects', 'Pages'],
        module: 'pom',
        label: 'LighthouseFixture',
        lead: 'LighthouseFixture',
        sources: ['src/pom/lighthouse/'],
    },
    {
        path: 'pom/pages/page-data',
        section: ['Page Objects', 'Pages'],
        module: 'pom',
        label: 'Page Data',
        introduction:
            'What you can say about a page in `page-data.ts`, and the classes that run the generated UI tests.',
        names: [
            'PageTests',
            'LinkTests',
            'TPageData',
            'TPageSettings',
            'IPageDataSource',
            'IPageOptions',
            'IPageKeyboardOptions',
            'TPageTestTitle',
            'IPageApiData',
        ],
        sources: ['src/pom/page-tests/'],
        supporting: [
            'IAnyPageSettings',
            'ILink',
            'IPageTestFixtures',
            'TFixturesOf',
            'TPageFixtures',
            'TPageModule',
            'TPageNameOf',
            'TPageOf',
            'TPagePartName',
            'TPageRecord',
            'TPageUse',
        ],
    },
    {
        path: 'pom/utilities/options',
        section: ['Page Objects', 'Utilities'],
        module: 'pom',
        label: 'Options',
        introduction: 'The options that the actions and checks of components and elements take.',
        names: ['TActionOptions', 'TAssertionOptions'],
    },
    {
        path: 'pom/utilities/network',
        section: ['Page Objects', 'Utilities'],
        module: 'pom',
        label: 'Network',
        introduction: 'Wait for, mock and send requests from a page object.',
        names: [
            'NetworkUtility',
            'NetworkWaitUtility',
            'NetworkMockUtility',
            'ApiClient',
            'IWaitForResponseOptions',
        ],
    },
    {
        path: 'pom/extending/base-components',
        section: ['Page Objects', 'Extending'],
        module: 'pom',
        label: 'Base Components',
        introduction: "Build components of your own on the classes the library's components use.",
        names: [
            'BaseComponent',
            'OpenableComponent',
            'ExpandableComponent',
            'ExpandableItemsComponent',
            'defineComponent',
        ],
        sources: [
            'src/pom/base/BaseComponent.ts',
            'src/pom/base/ExpandableItemsComponent.ts',
            'src/pom/base/define-component.ts',
            'src/pom/base/parts.ts',
        ],
        supporting: [
            'TBaseComponentArgs',
            'TComponentName',
            'TDefinedComponent',
            'TDefinedComponentClass',
            'TNotUnion',
        ],
    },
    {
        path: 'pom/extending/custom-elements',
        section: ['Page Objects', 'Extending'],
        module: 'pom',
        label: 'Custom Elements',
        introduction:
            'Declare typed elements, or write element classes of your own on top of `Element`.',
        names: [
            'defineElement',
            'ElementDescriptor',
            'BaseLocator',
            'IRoleElementClass',
            'TElementClass',
        ],
    },
    {
        path: 'pom/extending/element-maps',
        section: ['Page Objects', 'Extending'],
        module: 'pom',
        label: 'Element and Role Maps',
        introduction:
            'Turn a map of names into typed elements and locators. Components use these for options such as `tabs` and `elements`, and you can use them in components of your own.',
        names: [
            'createElementMap',
            'createRoleMap',
            'IElementMap',
            'IRoleMap',
            'IRoleMapOptions',
            'TAriaRole',
            'TAccessibleName',
            'TButtonDefinition',
            'TElementDefinition',
            'TElementDefinitions',
            'TElementInstances',
            'TElementLocators',
            'TElementMapArgs',
            'TElementMapEntry',
            'TElementOf',
            'TElementResolver',
            'TNoElementDefinitions',
            'TPartDefinition',
            'TRoleDefinition',
            'TRoleDefinitions',
            'TRoleElements',
            'TRoleLocators',
            'TRoleName',
        ],
        supporting: ['TElementMapArgs', 'TElementOf', 'TNoElementDefinitions', 'TRoleName'],
    },
    {
        path: 'pom/extending/component-types',
        section: ['Page Objects', 'Extending'],
        module: 'pom',
        label: 'Component Types',
        introduction:
            'The types that component configurations are built from, and the checks on their locator names.',
        sources: ['src/pom/base/types.ts', 'src/pom/base/locator-names.ts'],
        supporting: [
            'IElementsConfig',
            'TConfigDefinitions',
            'TInferableConfig',
            'TInferableDefinitions',
            'IContentPartsConfig',
            'TDefinitionMaps',
            'TPartLocators',
            'TRootOnly',
            'TUnknownOption',
            'TUnnamedConfig',
        ],
    },
];

/**
 * The Page Objects pages.
 *
 * @param sources - The source files that declare the documented exports.
 * @returns The definitions, in sidebar order.
 */
export const pageObjectPages = (sources: Iterable<string>): readonly IPageDefinition[] => [
    ...ATOM_PAGES,
    ...componentPages(sources),
    ...OTHER_PAGES,
];
