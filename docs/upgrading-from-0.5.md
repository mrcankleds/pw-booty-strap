# Upgrading from 0.5

Install the newest release, update the UI settings, then generate your clients and tests again.
[Back to the index](README.md).

```sh
npm install --save-dev pw-booty-strap@latest
```

If you use API testing, install the `@hey-api` packages in the same command, or npm fails: see
[Upgrading](stability.md#upgrading).

The settings below changed in 0.6.0. The
[changelog](https://github.com/mrcankleds/pw-booty-strap/blob/main/CHANGELOG.md) lists what came after.

## Update UI Settings

Move the settings for generated checks from `use` to `ui`. For Lighthouse, copy the old shared scores
into each device and apply its own values there. For example, if your config had a shared
`performance: 70`, `seo: false` and `mobile: { performance: 40 }`, use:

```ts
import { defineConfig } from 'pw-booty-strap';

export default defineConfig({
    ui: {
        accessibility: { failOn: 'serious' },
        lighthouse: {
            desktop: { performance: 70, seo: false },
            mobile: { performance: 40, seo: false },
        },
        smallScreens: { width: 375 },
    },
});
```

- Replace a score of `0` with `'report'`
- Omit scores set to `true` to keep their defaults
- Use `desktop: false` or `mobile: false` to disable a device. Set `lighthouse: false` to leave the
  whole kind out of generated tests
- Use the same device-specific shape in `page-data.ts` and calls to `lighthouse.check()`. In a call
  such as `lighthouse.check({ mobile: { performance: 40 } }, 'mobile')`, the second argument chooses
  the device to run
- Set `fullReport` beside the devices. Individual Playwright projects and `test.use()` can still
  configure `lighthouseOptions` and `accessibilityOptions` under `use`

Run `npx pw-booty-strap generate` to bring your generated clients and tests up to date, then run your
suite. A later change to a value, such as the width or a minimum score, applies on the next test run,
without generating again.

## Choose Browsers from Your Environment

Existing `projects` work as before. If you want browser selection from `.env`, follow the
[environment setup](getting-started.md#environment-and-browsers), add `browsers: ENV.BROWSERS`,
and remove any duplicate built-in browser or once-per-run projects. Keep custom projects you
still need. Check the result with `npx playwright test --list`.

Keep any existing environment module. If you add `.env.example`, list the variable names there
and store actual secrets in CI or your ignored `.env` file.
