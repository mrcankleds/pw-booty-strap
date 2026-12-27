import { test } from 'pw-booty-strap/pom';
import { ExamplePage } from './pages/example.page.js';

// A self-contained test, written with a page object from {{testsDir}}/pages.
test('saving shows a message (page object)', async ({ web }) => {
  const examplePage = await web.create(ExamplePage).show();

  await examplePage.save();

  // Web-first assertions retry until they pass, so no manual waits are needed.
  await examplePage.form.message.expectText('Saved');
});
