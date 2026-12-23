import { defineIdentities, env, oauth2, staticToken } from 'pw-booty-strap/auth';

// Who your tests can run as. Each identity says how to get a token; tokens are cached under
// playwright/.auth/ (git-ignored) and shared between workers. Treat that folder as secret.
export const IDENTITIES = defineIdentities(
  {
    // A fixed token, so the example spec runs offline. Replace it with a real one.
    demo: { token: staticToken('demo-token') },

    // A machine-to-machine OAuth2 client. Secrets are read from the environment only when the
    // identity is first used, so a missing variable fails only the tests that need it.
    service: {
      token: oauth2.clientCredentials({
        tokenUrl: 'TODO: https://auth.example.com/oauth/token',
        clientId: 'TODO: your-client-id',
        clientSecret: env('EXAMPLE_CLIENT_SECRET'),
      }),
    },
  },
  // Who API calls run as unless a test chooses. `defaultUiIdentity` does the same for the browser.
  { defaultApiIdentity: 'demo' },
);
