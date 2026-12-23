import { defineTags } from 'pw-booty-strap';

// The built-in tags, such as TAGS.run.smoke, plus those of this project. Generated tests can have them
// too: see pages/page-data.ts. To run a group: npx playwright test --grep @checkout
export const TAGS = defineTags({
    checkout: '@checkout',
});
