/** The fixed heading ids on a page. Exports and members never take these. */
export const SECTION_IDS = {
    classes: 'classes',
    constants: 'constants',
    errors: 'errors',
    example: 'example',
    functions: 'functions',
    inheritedMethods: 'inherited-methods',
    inheritedProperties: 'inherited-properties',
    methods: 'methods',
    options: 'options',
    properties: 'properties',
    supporting: 'supporting-types',
    typeParameters: 'type-parameters',
    types: 'types',
    usage: 'usage',
} as const;

/** The subheadings that divide a section of types by kind, with the end of each one's id. */
export const TYPE_GROUPS = { Interfaces: 'interfaces', 'Type Aliases': 'type-aliases' } as const;

/** Every id that a section or group heading can have. */
export const RESERVED_IDS: readonly string[] = [
    ...Object.values(SECTION_IDS),
    ...[SECTION_IDS.types, SECTION_IDS.supporting].flatMap((section) =>
        Object.values(TYPE_GROUPS).map((group) => `${section}-${group}`),
    ),
];

/**
 * The ids of the headings inside one of a page's further classes.
 *
 * @param id - The class's own id.
 * @returns The ids.
 */
export const classSectionIds = (id: string): readonly string[] =>
    [
        SECTION_IDS.usage,
        SECTION_IDS.options,
        SECTION_IDS.methods,
        SECTION_IDS.properties,
        SECTION_IDS.inheritedMethods,
        SECTION_IDS.inheritedProperties,
    ].map((section) => `${id}-${section}`);
