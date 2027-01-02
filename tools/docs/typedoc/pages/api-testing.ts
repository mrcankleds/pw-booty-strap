import { placePages } from './definitions.ts';
import type { IPageDefinition, TEntry } from './definitions.ts';

/** The pages, in sidebar order. */
const ENTRIES: readonly TEntry[] = [
    {
        label: 'Fixtures',
        lead: 'createApiTest',
        sources: ['src/api/playwright/test.ts', 'src/api/playwright/page-registry.ts'],
    },
    {
        label: 'Client',
        lead: 'createApiClient',
        sources: [
            'src/api/client/client.ts',
            'src/api/client/OperationBinder.ts',
            'src/api/client/fetch/playwright/fetch.ts',
        ],
        names: [
            'ApiError',
            'ApiValidationError',
            'IApiOperationRef',
            'IApiResult',
            'IEndpointAccess',
            'IEndpointApiUtility',
            'ITypedApiUtility',
            'IUntypedApiUtility',
            'TApiCall',
            'TApiClient',
            'TApiClientOf',
            'TApiUtilitiesFor',
            'TCallArgs',
            'TCallOptions',
            'TEndpointClientOf',
            'TMaybeTypedApiUtility',
            'TNamedApiUtility',
            'TPageFilterMode',
        ],
        supporting: [
            'IEndpointApiUtility',
            'TApiUtilitiesFor',
            'TMaybeTypedApiUtility',
            'TNamedApiUtility',
            'TPageFilterMode',
        ],
    },
    {
        label: 'Endpoints',
        introduction:
            'The clients that `endpoint` opens, with a method per HTTP method, and `filterBy`.',
        sources: ['src/api/types/endpoint/'],
        supporting: [
            'TArrayItem',
            'TBodyAndOptionsArgs',
            'TEndpointArgs',
            'TEndpointAt',
            'TEndpointPath',
            'TFilterMember',
            'TFilterValue',
            'TFormCall',
            'TFormId',
            'TIdentifierArgs',
            'TIsUnion',
            'TItemEndpoint',
            'TItemOf',
            'TItemPath',
            'TOptionsArgs',
            'TPathOfOperation',
            'TRawArgs',
            'TRawBodyAndOptionsArgs',
            'TRawIdentifier',
            'TRawIdentifierArgs',
        ],
    },
    {
        label: 'Streams',
        introduction:
            'What `stream` gives, on each operation that answers with events or with JSON Lines.',
        sources: ['src/api/types/stream-types.ts'],
        supporting: ['IStreamMeta', 'IStreamTypes', 'TOnlyStreams', 'TStreamMember'],
    },
    {
        label: 'GraphQL',
        introduction:
            'The client of a GraphQL API: a call per query and mutation, each giving the fields that you ask for.',
        sources: [
            'src/api/client/graphql/',
            'src/api/types/graphql/client-types.ts',
            'src/api/types/graphql/schema-types.ts',
            'src/api/types/graphql/selection-types.ts',
        ],
        supporting: [
            'IGraphqlField',
            'IGraphqlFieldMeta',
            'IGraphqlMeta',
            'IGraphqlObject',
            'TGraphqlArgs',
            'TGraphqlCalls',
            'TGraphqlFieldArgs',
            'TGraphqlFields',
            'TGraphqlFieldSelection',
            'TGraphqlFieldType',
            'TGraphqlInputs',
            'TGraphqlKnown',
            'TGraphqlMemberSelection',
            'TGraphqlNamed',
            'TGraphqlObjectResult',
        ],
    },
    {
        label: 'Clean-Up',
        introduction:
            'The `cleanUp` setting and fixture, which delete what tests create once they end.',
        sources: ['src/api/types/clean-up-types.ts'],
        supporting: ['TItemIdentifier', 'TRemovableEndpoint'],
    },
    {
        label: 'Generated Tests',
        introduction:
            'What the tests that `generate-api` writes are made with, and the type of `test-data.ts`.',
        sources: [
            'src/api/playwright/test-data/',
            'src/api/playwright/pick.ts',
            'src/api/types/test-data-types.ts',
            'src/api/types/graphql/test-data-types.ts',
        ],
        supporting: [
            'ICreatedRecord',
            'IMakeRecord',
            'IMakeRecordFixtures',
            'IOriginalValueCalls',
            'IPermissionFixtures',
            'IPerson',
            'IRecordParts',
            'TEndpointTestData',
            'TGraphqlArgsOf',
            'TGraphqlNames',
            'TGraphqlSchemaOf',
            'TMakeTestData',
            'TRequestOf',
            'TTestBody',
            'TTestIdentifier',
            'TTestValue',
        ],
    },
    {
        label: 'Mocking',
        introduction: 'The types behind `api.mock`, which answers an operation with your own data.',
        names: ['IMockOperationOptions', 'TMockOperation'],
    },
    {
        label: 'Credentials',
        introduction: 'How each security scheme of an API is given its credential.',
        sources: ['src/api/types/credential-types.ts', 'src/api/client/token-for.ts'],
    },
    {
        label: 'IApiDefinition',
        lead: 'IApiDefinition',
        sources: ['src/api/types/definition-types.ts'],
        supporting: ['TDefinitionOf', 'TEndpointsOf', 'TFilterModeOf', 'TOperationsOf'],
    },
    {
        label: 'Operations',
        introduction: 'The operations that generated code describes an API with.',
        sources: ['src/api/types/operation-types.ts'],
    },
];

/** The API Testing pages. */
export const API_TESTING_PAGES: readonly IPageDefinition[] = placePages(ENTRIES, 'api', 'api', [
    'API Testing',
]);
