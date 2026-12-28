# Authentication (`src/auth`)

This folder holds the identities, the providers that get their tokens, and the token cache that
workers share. You import it as `pw-booty-strap/auth`. The guide for users is
[Authentication](../../docs/authentication.md).

## Adding an Auth Provider

A provider is a function that returns an `ITokenProvider` (see [`types.ts`](types.ts)). Use
[`loginRequest`](providers/login-request.ts) as the model for one that calls a server, and
[`staticToken`](providers/simple/static-token.ts) for one that does not. The helpers named here are in
[`internal/shared.ts`](internal/shared.ts), unless another file is given.

1. Add `providers/<name>.ts`. A provider that needs several files gets a folder with an `index.ts`,
   like `providers/oauth2/`.
2. Return `kind`, `fingerprint`, `persist` and `acquire`, plus `refresh` if a token can be renewed.
    - `fingerprint` lists every option that changes which token you get. Pass secrets and getters
      as they are: the token store resolves the getters and hashes the result.
    - `persist: true` shares the token between workers and runs through the file cache.
3. Make the options extend `ITokenLifetimeOptions` (`tokenType` and `maxAge`). Durations are in
   milliseconds. Type secrets and per-environment settings as `TSecret`, and read them inside
   `acquire` with `resolveSecret(secret, label)`, so that nothing is read until it is needed.
4. For requests, use `context.fetch` through `fetchWithoutRedirects`, pass on `context.signal` and
   call `warnIfInsecure(url, context.log)`. An error gives the status and what to do, never the
   body, the full URL or a secret.
5. Build the result with `issueToken` from `providers/token.ts`, which applies the default type and
   the expiry rules.
6. Export the function and its types from `index.ts`, with full TSDoc and an `@example`.
7. Test it next to the source, against `FakeOAuthServer` from `testing/` when it needs a server. Cover
   the token, its expiry, a missing secret and a refused request, and check that the errors do not
   contain the secret.
8. Add an entry to `PROVIDERS` in `tools/docs/typedoc/pages/authentication.ts`, with the file in
   `sources` so that its types share the page; `bun run docs:check` fails on an export with no page.
   Describe it in [the guide](../../docs/authentication.md#providers).

Check it with `bun test src/auth`, `bun run test:auth`, `bun run docs:check` and `bun run knip`.
