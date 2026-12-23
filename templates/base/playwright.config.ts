{{configImports}}

// Full reference: https://playwright.dev/docs/test-configuration
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 2 : 0,
{{reporter}}
  use: {
    // baseURL: 'http://localhost:3000',
{{trace}}
  },
  projects: [
{{projects}}
  ],{{settings}}
});
