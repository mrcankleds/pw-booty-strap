// The typed API client and the Playwright `fetch` it sends requests through.

export { ApiError, type IApiOperationRef } from './ApiError.ts';
export { ApiValidationError } from './ApiValidationError.ts';
export { createApiClient } from './client.ts';
export { createGraphqlClient, GraphqlError } from './graphql/index.ts';
export { openClient } from './open-client.ts';
export {
    OperationBinder,
    type IApiClientOptions,
    type IInternalClientOptions,
} from './OperationBinder.ts';
export { createEndpointClient } from './endpoint/index.ts';
export {
    neverArrived,
    type IAnswer,
    type TFinishCall,
    type TRequestSource,
} from './fetch/index.ts';
export { credentialNameFor, hasTokenFor, tokenFor } from './token-for.ts';
