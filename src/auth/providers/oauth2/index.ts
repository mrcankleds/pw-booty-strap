// The OAuth 2.0 token provider: the grant functions, the provider class and its errors.

export * as oauth2 from './oauth2.ts';
export {
    type IOAuth2Common,
    type TOAuth2ClientAuth,
    type TOAuth2Endpoint,
    type TOAuth2Options,
} from './OAuth2Provider.ts';
export { TokenEndpointError } from './TokenEndpointError.ts';
