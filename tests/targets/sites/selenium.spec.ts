import {
    button,
    checkbox,
    defineComponent,
    definePage,
    Select,
    Table,
    textInput,
} from '../../../src/pom/index.ts';
import { expect, test } from '../harness/fixtures.ts';
import { TARGETS } from '../harness/manifest/index.ts';
import { servedPath } from '../harness/server.ts';

const sitePath = (page: string): string =>
    servedPath(TARGETS.selenium, `common/src/web/${page}.html`);

/** A form with labels around its fields, which leads to another page. */
class WebFormPage extends definePage({
    path: sitePath('web-form'),
    sections: {
        form: {
            text: textInput('Text input'),
            password: textInput('Password'),
            notes: textInput('Textarea'),
            disabled: textInput('Disabled input'),
            submit: button('Submit'),
        },
        choice: (root) =>
            new Select(root.getByLabel('Dropdown (select)'), {
                options: { one: 'One', two: 'Two' },
            }),
    },
}) {}

/** Fields without any label, as on many old sites, so they are found by CSS. */
class OldForm extends defineComponent({
    email: textInput((root) => root.locator('#email')),
    agree: checkbox((root) => root.locator('#checky')),
    submit: button('Hello there'),
}) {}

/** The same old form, inside an iframe. */
class FramedPage extends definePage({
    path: sitePath('iframes'),
    sections: {
        form: (root) => new OldForm(root.frameLocator('#iframe1').locator('body')),
    },
}) {}

/** A checkbox inside a shadow root, without a name. */
class ShadowPage extends definePage({
    path: sitePath('shadowRootPage'),
    sections: {
        custom: { box: checkbox((root) => root.locator('custom-checkbox-element input')) },
    },
}) {}

/** Tables without header rows, or with headers that span columns. */
class TablesPage extends definePage({
    path: sitePath('tables'),
    sections: {
        plain: (root) => new Table(root.locator('#base'), { columns: {} }),
        spanning: (root) =>
            new Table(root.locator('table').nth(2), { columns: { heading: 'Heading' } }),
    },
}) {}

test.describe('Selenium test pages', () => {
    test('a form with wrapped labels leads to the next page', async ({ web, page }) => {
        const { form, choice } = await web.open(WebFormPage);

        await form.text.fill('Ada');
        await form.password.fill('not a real password');
        await form.notes.fill('Two\nlines');
        await form.disabled.expectDisabled();
        await choice.select('two');
        await choice.expectSelected('two');
        await form.submit.click();
        await expect(page).toHaveURL(/submitted-form\.html\?my-text=Ada/u);
    });

    test('an old form inside an iframe', async ({ web }) => {
        const { form } = await web.open(FramedPage);

        await form.email.fill('ada@example.com');
        await form.email.expectValue('ada@example.com');
        await form.agree.check();
        await form.agree.expectChecked();
        await form.submit.expectVisible();
    });

    test('a checkbox inside a shadow root', async ({ web }) => {
        const { custom } = await web.open(ShadowPage);

        await custom.box.check();
        await custom.box.expectChecked();
    });

    test('tables with no header row, or a header that spans columns', async ({ web }) => {
        const { plain, spanning } = await web.open(TablesPage);

        await plain.expectRowCount(1);
        await (await spanning.cell(0, 'heading')).expectText('Data 1');
    });
});
