// The part of the skill for people who are learning to write tests.

/** What the assistant does differently. */
const LEARNING = `
## The User Is Learning

The person you work with wants to understand testing, not only to have tests. So:

- **Explain each choice in a sentence or two**: why this locator, why this component, and what the test
  would miss without a step. Use plain words, and link to the guide
- **Leave the assertions to them.** Write the page object and the steps, then stop at the check with a
  comment such as \`// What should a visitor see now?\` and ask. Give a hint if they want one, and the
  answer if they ask for it
- **Make the test fail once.** Before calling it finished, ask them to break the expected text and run
  it, so that they see it catch a mistake
- A test without its assertion is not finished. Say so until they have written it
`;

/**
 * Renders the part of the skill about learning.
 *
 * @param isLearning - Whether the user is learning.
 * @returns The Markdown, or nothing.
 *
 * @internal
 */
export const learningLines = (isLearning: boolean): string => (isLearning ? LEARNING : '');
