import {
    Accordion,
    checkbox,
    CustomSelect,
    definePage,
    toggleSwitch,
    Tabs,
    textInput,
} from '../../../src/pom/index.ts';
import { test } from '../harness/fixtures.ts';
import { libraryPage } from '../harness/server.ts';

/** Fluent UI web components: the controls are inside shadow roots, whatever framework the site uses. */
class ProfilePage extends definePage({
    path: libraryPage('fluent'),
    sections: {
        form: {
            nickname: textInput('Nickname'),
            showEmail: checkbox('Show my email'),
            darkMode: toggleSwitch('Dark mode'),
        },
        team: (root) =>
            new CustomSelect(root.locator('fluent-select'), {
                // The options are beside the element with the `listbox` role, not inside it.
                options: {
                    red: () => root.getByRole('option', { name: 'Red' }),
                    green: () => root.getByRole('option', { name: 'Green' }),
                },
            }),
        activity: (root) =>
            new Tabs(root.locator('fluent-tabs'), {
                tabList: (tabs) => tabs,
                tabs: { posts: 'Posts', likes: 'Likes' },
            }),
        more: (root) =>
            new Accordion(root.locator('fluent-accordion'), { items: { badges: 'Badges' } }),
    },
}) {}

test.describe('Fluent UI web components', () => {
    test('fields inside shadow roots', async ({ web }) => {
        const { form } = await web.open(ProfilePage);

        await form.nickname.fill('Ada');
        await form.nickname.expectValue('Ada');
        // These update their state a moment after a click.
        await form.showEmail.check();
        await form.showEmail.expectChecked();
        await form.darkMode.check();
        await form.darkMode.expectChecked();
    });

    test('a select chooses an option', async ({ web }) => {
        const { team } = await web.open(ProfilePage);

        await team.select('green');
        await team.expectClosed();
        await team.open();
        await team.expectSelected('green');
    });

    test('tabs and an accordion', async ({ web }) => {
        const { activity, more } = await web.open(ProfilePage);

        await activity.select('likes');
        await activity.expectPanelText('Nine likes');
        await more.expand('badges');
        await more.expectExpanded('badges');
    });
});
