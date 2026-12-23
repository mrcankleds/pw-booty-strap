import {
    Accordion,
    Alert,
    definePage,
    RadioGroup,
    Select,
    Table,
    Tabs,
    textInput,
} from '../../../src/pom/index.ts';
import { expect, test } from '../harness/fixtures.ts';
import { libraryPage } from '../harness/server.ts';

/** GOV.UK Design System: server-rendered HTML that a script improves. */
class ApplicationPage extends definePage({
    path: libraryPage('govuk'),
    sections: {
        problems: (root) => new Alert(root.locator('#error-summary').getByRole('alert')),
        help: (root) =>
            new Accordion(root.locator('#accordion'), {
                items: { first: /Section A/u, second: /Section B/u },
            }),
        cases: (root) =>
            new Tabs(root.locator('#tabs'), { tabs: { day: 'Past day', week: 'Past week' } }),
        week: (root) =>
            new Table(root.getByRole('tabpanel').getByRole('table'), {
                columns: { manager: 'Case manager', opened: 'Cases opened' },
            }),
        renamed: (root) =>
            new RadioGroup(root.locator('#radios'), { radios: { yes: 'Yes', no: 'No' } }),
        option: (root) =>
            new Select(root.getByLabel('Label text goes here'), {
                options: { one: 'GOV.UK frontend option 1', two: 'GOV.UK frontend option 2' },
            }),
        form: { insurance: textInput('National Insurance number') },
    },
}) {
    /** Waits until the page has put in every example, which it fetches one by one. */
    public override async waitUntilReady(): Promise<void> {
        await this.page.locator('body[data-ready]').waitFor({ state: 'attached' });
    }
}

test.describe('GOV.UK Design System', () => {
    test('an error summary, radios, a select and a text field', async ({ web }) => {
        const { problems, renamed, option, form } = await web.open(ApplicationPage);

        await problems.expectMessage('There is a problem');
        await renamed.select('no');
        await renamed.expectSelected('no');
        await option.select('one');
        await option.expectSelected('one');
        await form.insurance.fill('QQ123456C');
        await form.insurance.expectValue('QQ123456C');
    });

    test('an accordion opens and closes one section', async ({ web }) => {
        const { help } = await web.open(ApplicationPage);

        await help.expand('second');
        await help.expectExpanded('second');
        await help.expectCollapsed('first');
        await help.collapse('second');
        await help.expectCollapsed('second');
    });

    test('tabs show a table', async ({ web }) => {
        const { cases, week } = await web.open(ApplicationPage);

        await cases.select('week');
        await cases.expectSelected('week');
        expect(await week.columnTexts('manager')).toContain('David Francis');
    });
});
