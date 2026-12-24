// The typed API client and the Playwright `fetch` it sends requests through.

export { ApiError, type IApiOperationRef } from './ApiError.ts';
export { ApiValidationError } from './ApiValidationError.ts';
export {
    createBinder,
    type IApiClientOptions,
    type IInternalClientOptions,
} from './bind-operation.ts';
export { createApiClient } from './client.ts';
export { createEndpointClient } from './endpoint/index.ts';
export {
    createPlaywrightFetch,
    neverArrived,
    type IAnswer,
    type TFinishCall,
    type TRequestSource,
} from './fetch/index.ts';
export { credentialNameFor, hasTokenFor, tokenFor } from './token-for.ts';
