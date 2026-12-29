import { Combobox, definePage } from '../../../src/pom/index.ts';
import { apgPath } from '../harness/aria.ts';
import { test } from '../harness/fixtures.ts';

/** APG combobox with list autocomplete: a US-state picker. */
class ComboboxPage extends definePage({
    path: apgPath('combobox', 'combobox-autocomplete-list'),
    sections: {
        state: (root) =>
            new Combobox(root.locator('.combobox-list'), {
                input: 'State',
                options: { alabama: 'Alabama', alaska: 'Alaska', texas: 'Texas' },
            }),
    },
}) {}

test.describe('APG combobox (list autocomplete)', () => {
    test('starts closed and empty', async ({ web }) => {
        const { state } = await web.open(ComboboxPage);

        await state.expectClosed();
        await state.expectValue('');
    });

    test('filters the listbox as the user types', async ({ web }) => {
        const { state } = await web.open(ComboboxPage);

        await state.type('Ala');
        await state.expectOptionCount(2);
        await state.expectOptions(['alabama', 'alaska']);
    });

    test('chooses a configured option', async ({ web }) => {
        const { state } = await web.open(ComboboxPage);

        await state.select('texas');
        await state.expectValue('Texas');
        await state.expectClosed();
    });

    test('chooses a dynamic result by text', async ({ web }) => {
        const { state } = await web.open(ComboboxPage);

        await state.search('New');
        await state.selectText('New Mexico');
        await state.expectValue('New Mexico');
    });

    test('closes with Escape', async ({ web }) => {
        const { state } = await web.open(ComboboxPage);

        await state.type('Al');
        await state.expectOpen();
        await state.close();
        await state.expectClosed();
    });
});
