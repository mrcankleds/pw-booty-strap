import { button, definePage, within } from 'pw-booty-strap/pom';

// definePage builds a page object from a short description: its path, and what is on it.
// Extend the result to add your own methods. Tests call those methods instead of repeating
// locators, so a markup change means editing this file only.
export class ExamplePage extends definePage({
  // This starter page is built in memory, so there is no real URL. For a real site, set this to
  // the page's path (for example '/login') and call goto() instead of show().
  path: 'about:blank',
  // Group what is on the page by area, using any names you like: header, form, basket and so on.
  // Reach a part as this.<section>.<part>, such as this.form.save.
  sections: {
    form: within((page) => page.getByRole('main'), {
      // Found by its name, the text on it. There is also textInput, link, checkbox and more.
      save: button('Save'),
      // Anything else: any Playwright locator.
      message: (root) => root.getByRole('status'),
    }),
  },
}) {
  // Loads the self-contained page used by this example, so the test passes offline.
  async show(): Promise<this> {
    await this.page.setContent(`<!doctype html>
      <html lang="en">
        <title>Example</title>
        <main>
          <h1>Example</h1>
          <button onclick="this.nextElementSibling.textContent = 'Saved'">Save</button>
          <p role="status"></p>
        </main>
      </html>`);
    return this;
  }

  async save(): Promise<void> {
    await this.form.save.click();
  }
}
