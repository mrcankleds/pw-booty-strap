# Backends

Use this package with a backend in any language: where each framework keeps its OpenAPI document, and
what to set. [Back to the index](README.md).

**On this page:** [What You Need](#what-you-need) · [Connect Your API](#connect-your-api) ·
[Java](#java) · [.NET](#net) · [Python](#python) · [PHP](#php) · [Ruby](#ruby) ·
[Node.js](#nodejs) · [Go](#go) · [Use a File Instead](#use-a-file-instead) ·
[OpenAPI 3.2](#openapi-32) · [Development Certificates](#development-certificates) ·
[No Document Yet](#no-document-yet)

## What You Need

Your tests run on Node.js and talk to your site and API over HTTP. Your backend needs no change and no
Node.js of its own. Keep the tests in a folder beside it, such as `e2e/`:
`npx pw-booty-strap e2e --pom --api`.

| Layer                                                  | What your backend needs              |
| ------------------------------------------------------ | ------------------------------------ |
| [Page objects and UI tests](page-objects.md)           | Nothing                              |
| [Sign-in](authentication.md)                           | Nothing                              |
| [Typed API client and generated tests](api-testing.md) | An OpenAPI document, 2.0, 3.0 or 3.1 |

## Connect Your API

1. Find your framework below, and open its address in a browser. You should see JSON, not a page
   with a menu: that page, such as Swagger UI, only displays the document. From an address, the
   document has to be JSON. [A file](#use-a-file-instead) can also be YAML.
2. Put that address in `schema`, and the address of the API itself in `baseUrl`. Many frameworks do
   not write `baseUrl` into the document.

    ```ts
    // playwright.config.ts
    import { defineConfig } from 'pw-booty-strap';

    export default defineConfig({
        testDir: './tests',
        api: {
            shop: {
                schema: 'http://localhost:8080/v3/api-docs',
                baseUrl: 'http://localhost:8080',
            },
        },
    });
    ```

3. Start your backend, then run `npm run api:generate`.

This saves a copy of the document in `docs/api-schema/snapshots/`. Commit it, and the generator also
works [without your backend](api-testing.md#schema-urls-and-offline-runs).

The addresses below come from each framework's own documentation, which the first column
links to. They were checked in December 2026. Your project may have changed them. If yours starts all its
addresses with something, such as `/shop`, put that first.

## Java

| Framework                                                                                 | Address                  | To know                                                                                                        |
| ----------------------------------------------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Spring Boot with [springdoc-openapi](https://springdoc.org/)                              | `/v3/api-docs`           | Spring Boot 4 needs springdoc 3. Spring Boot 3 needs springdoc 2.                                              |
| Quarkus with [`quarkus-smallrye-openapi`](https://quarkus.io/guides/openapi-swaggerui)    | `/q/openapi?format=json` | Without the ending, it answers in YAML.                                                                        |
| [Micronaut OpenAPI](https://micronaut-projects.github.io/micronaut-openapi/latest/guide/) | None                     | Compiling writes a YAML file to `META-INF/swagger` in the build folder. [Name that file](#use-a-file-instead). |

## .NET

| Framework                                                                                                                        | Address                    | To know                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| [ASP.NET Core's own](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/openapi/aspnetcore-openapi), with `MapOpenApi()` | `/openapi/v1.json`         | .NET 11 writes OpenAPI 3.2: [choose 3.1](#openapi-32). Microsoft's sample serves it in the Development environment only. |
| [Swashbuckle](https://github.com/domaindrivendev/Swashbuckle.AspNetCore), with `UseSwagger()`                                    | `/swagger/v1/swagger.json` |                                                                                                                          |
| [NSwag](https://learn.microsoft.com/en-us/aspnet/core/tutorials/getting-started-with-nswag), with `UseOpenApi()`                 | `/swagger/v1/swagger.json` |                                                                                                                          |

An `https://localhost` address uses a [development certificate](#development-certificates).

## Python

| Framework                                                                                                  | Address                | To know                                                                                                          |
| ---------------------------------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| [FastAPI](https://fastapi.tiangolo.com/tutorial/metadata/)                                                 | `/openapi.json`        |                                                                                                                  |
| Django REST framework with [drf-spectacular](https://drf-spectacular.readthedocs.io/en/latest/readme.html) | `/api/schema/`         | Add the route from its guide to `urls.py`. Your browser shows YAML, but the generator asks for JSON and gets it. |
| [Django Ninja](https://django-ninja.dev/guide/openapi/)                                                    | `/api/openapi.json`    | For an API at `api/`. The document is always under the API's own path.                                           |
| Flask with [flask-smorest](https://flask-smorest.readthedocs.io/en/latest/openapi.html)                    | `/openapi.json`        | It is served only if you set `OPENAPI_URL_PREFIX`, which comes first. This is for `/`.                           |
| [APIFlask](https://apiflask.com/openapi/)                                                                  | `/openapi.json`        |                                                                                                                  |
| [Litestar](https://docs.litestar.dev/latest/usage/openapi/ui_plugins.html)                                 | `/schema/openapi.json` |                                                                                                                  |

## PHP

| Framework                                                                                            | Address                                | To know                                                                                 |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------- |
| Laravel with [Scramble](https://scramble.dedoc.co/installation)                                      | `/docs/api.json`                       | It is served only in the `local` environment, unless you change its `viewApiDocs` gate. |
| Laravel with [L5-Swagger](https://github.com/DarkaOnLine/L5-Swagger/wiki)                            | `/docs`                                | Run `php artisan l5-swagger:generate` first, and after each change.                     |
| Laravel with [API Platform](https://api-platform.com/docs/laravel/)                                  | `/api/docs.json?spec_version=3.0.0`    | It writes [OpenAPI 3.2](#openapi-32) without the ending.                                |
| Symfony with [API Platform](https://api-platform.com/docs/core/openapi/)                             | `/docs.jsonopenapi?spec_version=3.0.0` | The same. Put the path of your API first, such as `/api`.                               |
| Symfony with [NelmioApiDocBundle](https://symfony.com/bundles/NelmioApiDocBundle/current/index.html) | `/api/doc.json`                        | Symfony Flex adds this route. Without Flex, add it from the guide.                      |

## Ruby

| Framework                                                               | Address                     | To know                                                                                                                                                                     |
| ----------------------------------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rails with [rswag](https://github.com/rswag/rswag)                      | `/api-docs/v1/openapi.json` | The part after `/api-docs/` is the name in `spec/openapi_helper.rb`. Run `rake rswag:specs:swaggerize` to write it. If yours is YAML, [name the file](#use-a-file-instead). |
| Grape with [grape-swagger](https://github.com/ruby-grape/grape-swagger) | `/swagger_doc`              | Put the path of your API first, such as `/api`.                                                                                                                             |

## Node.js

| Framework                                                                           | Address               | To know                                                                                            |
| ----------------------------------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------- |
| [NestJS](https://docs.nestjs.com/openapi/introduction)                              | `/api-json`           | For `SwaggerModule.setup('api', …)`. Another name comes before `-json` in the same way.            |
| Fastify with [`@fastify/swagger-ui`](https://github.com/fastify/fastify-swagger-ui) | `/documentation/json` | It writes Swagger 2.0, unless you give `@fastify/swagger` an `openapi` setting. Both work.         |
| Hono with [`@hono/zod-openapi`](https://hono.dev/examples/zod-openapi)              | `/doc`                | The address is the one that you give to `app.doc`.                                                 |
| Express with [swagger-jsdoc](https://github.com/Surnet/swagger-jsdoc)               | `/api-docs.json`      | It serves nothing by itself. This is the route in its example, which returns the document as JSON. |
| [tsoa](https://tsoa-community.github.io/docs/getting-started.html)                  | None                  | It writes a file: use `schema: 'build/swagger.json'`, or the folder in your `tsoa.json`.           |

## Go

| Framework                                               | Address             | To know                                       |
| ------------------------------------------------------- | ------------------- | --------------------------------------------- |
| [Huma](https://huma.rocks/features/openapi-generation/) | `/openapi.json`     |                                               |
| Gin with [swag](https://github.com/swaggo/gin-swagger)  | `/swagger/doc.json` | Run `swag init` first, and after each change. |

## Use a File Instead

`schema` also takes a file. That suits a build server, where your backend may not be running. Many
frameworks can write one:

| Framework                 | Command                                                                     |
| ------------------------- | --------------------------------------------------------------------------- |
| drf-spectacular           | `./manage.py spectacular --file schema.yml`                                 |
| Django Ninja              | `python manage.py export_openapi_schema --output schema.json`               |
| flask-smorest             | `flask openapi write openapi.json`                                          |
| APIFlask                  | `flask spec --output openapi.json`                                          |
| Litestar                  | `litestar schema openapi --output openapi.json`                             |
| Scramble                  | `php artisan scramble:export`, which writes `api.json`                      |
| API Platform with Symfony | `bin/console api:openapi:export --spec-version=3.0.0 --output=openapi.json` |
| NelmioApiDocBundle        | `php bin/console nelmio:apidoc:dump --format=json > openapi.json`           |
| swag                      | `swag init`, which writes `docs/swagger.json`                               |

Quarkus writes one on each build if you set `quarkus.smallrye-openapi.store-schema-directory`. ASP.NET Core
does with the `Microsoft.Extensions.ApiDescription.Server` package.

Name the file from the folder that holds your `playwright.config.ts`, as in
`schema: '../backend/openapi.json'`. The file is read as it is and never changed.

## OpenAPI 3.2

`generate-api` reads OpenAPI 2.0, 3.0 and 3.1. If it says `Unsupported OpenAPI version 3.2.0`, tell your
framework to write an older version.

ASP.NET Core on .NET 11, in `Program.cs`:

```csharp
builder.Services.AddOpenApi(options =>
{
    options.OpenApiVersion = OpenApiSpecVersion.OpenApi3_1;
});
```

API Platform: add `?spec_version=3.0.0` to the address, exactly so. It has no 3.1.

## Development Certificates

On your own machine, some servers use `https` with a certificate that only your computer trusts.
Node.js does not, so `generate-api` stops with a code such as `DEPTH_ZERO_SELF_SIGNED_CERT`. An `http`
address avoids this, if your server has one that does not redirect. Otherwise, save the
certificate as a PEM file and name it. For .NET:

```sh
dotnet dev-certs https --export-path ./dev-cert.pem --format PEM
NODE_EXTRA_CA_CERTS=./dev-cert.pem npm run api:generate
```

In PowerShell, run `$env:NODE_EXTRA_CA_CERTS = './dev-cert.pem'` first, then `npm run api:generate`.

Your tests have their own setting, for pages and API calls alike. Use it for your own machine only:

```ts
// playwright.config.ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    testDir: './tests',
    use: { baseURL: 'https://localhost:5001', ignoreHTTPSErrors: true },
});
```

## No Document Yet

- **Your framework can write one.** Most of the packages above read it from the code that you already have.
- **You can write one yourself.** Start with the few endpoints that your tests use. The
  `docs/api-schema/example.yaml` that `--api` creates shows the shape.
- **You can do without.** Page objects, UI tests and sign-in need no document, and the
  [`http` fixture](api-testing.md#choosing-a-client) calls any address without types.

GraphQL, gRPC and event APIs have no OpenAPI document, so they get no typed client.
