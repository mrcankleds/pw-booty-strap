import { defineConfig } from 'pw-booty-strap';
import { ENV } from './env.js';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 2 : 0,
{{reporter}}
  use: {
    baseURL: ENV.BASE_URL,
{{trace}}
  },
  // Set BROWSERS in .env to select a list from env.ts.
  browsers: ENV.BROWSERS,{{settings}}
});
