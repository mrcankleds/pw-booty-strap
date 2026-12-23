/**
 * Typed OpenAPI support, published as `pw-booty-strap/api`.
 *
 * @remarks
 * Requires `@playwright/test` and `zod` as peer dependencies. The generator (`generate-api`)
 * emits an API definition per slug and a registry whose `test` comes from {@link createApiTest}.
 * Generation needs Node 22.18 or newer; the runtime exports here do not.
 *
 * @packageDocumentation
 */

export {
    ApiError,
    ApiValidationError,
    createApiClient,
    tokenFor,
    type IApiClientOptions,
    type IApiOperationRef,
    type TRequestSource,
} from './client/index.ts';
export type { TApiDefinitions, TBaseUrlOverrides } from './playwright/page-registry.ts';
export { pick } from './playwright/pick.ts';
export {
    OriginalValue,
    SharedRecord,
    TestData,
    textOfLength,
    uniqueNumber,
    uniqueText,
    type ICreatedRecord,
    type IMakeRecord,
    type IMakeRecordFixtures,
    type IOriginalValueCalls,
    type IPermissionFixtures,
    type IPerson,
    type IRecordParts,
    type ITestIdentities,
    type TMakeTestData,
} from './playwright/test-data/index.ts';
export {
    createApiTest,
    type IApiFixtures,
    type IApiIdentityFixtures,
    type IApiTestOptions,
    type ICreatedApiTest,
    type TApiFixture,
    type TNoIdentities,
} from './playwright/test.ts';
export type * from './types/index.ts';
