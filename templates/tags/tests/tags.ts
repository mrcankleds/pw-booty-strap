import { defineTags } from 'pw-booty-strap';

// The built-in tags, such as TAGS.run.smoke, plus your own. Generated tests have tags already; give a
// test of yours some with: test('…', { tag: [TAGS.layer.ui, TAGS.run.smoke] }, async ({ web }) => { … });
// Then run a group with: npx playwright test --grep @smoke
export const TAGS = defineTags({
  // Name what your team asks for, such as an area of the product.
  // checkout: '@checkout',
});
