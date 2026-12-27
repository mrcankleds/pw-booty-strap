# API schemas

`npm run api:generate` reads the `api` setting of `playwright.config.ts` and writes typed API
wrappers to `{{testsDir}}/api/`.

- Point `schema` at the URL that serves your OpenAPI or Swagger document (recommended). Each run saves a snapshot as `snapshots/<slug>.json`, so the generator also works offline (`--offline`). Keep your own files out of `snapshots/`.
- A local file, such as `example.yaml`, is read as it is and never changed.
- Each path in the schema becomes an endpoint with the methods declared for it:
  `api.example.endpoint('/status').get()`. To use one from a page, pass
  `api: 'example', endpoint: '/status'` to `definePage` (needs `--pom`).
- Generation needs Node 22.18 or newer.
