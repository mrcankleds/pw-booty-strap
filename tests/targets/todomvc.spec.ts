import type { Locator } from '@playwright/test';
import {
    button,
    checkbox,
    defineComponent,
    definePage,
    link,
    textInput,
} from '../../src/pom/index.ts';
import { TARGETS } from './harness/manifest/index.ts';
import { servedPath } from './harness/server.ts';
import { expect, test } from './harness/fixtures.ts';

/** One todo in the list: its checkbox, label, delete button and the inline edit box. */
class TodoItem extends defineComponent({
    done: checkbox((root) => root.getByRole('checkbox')),
    title: (root) => root.locator('label'),
    remove: (root) => root.locator('.destroy'),
    editor: textInput((root) => root.locator('input.edit')),
}) {
    /** Double-clicks the title, replaces it and commits with Enter. */
    public async rename(title: string): Promise<void> {
        await this.title.locator.dblclick();
        await this.editor.fill(title);
        await this.editor.press('Enter');
    }

    /** Hovers the row so the delete button is shown, then clicks it. */
    public async delete(): Promise<void> {
        await this.root.hover();
        await this.remove.click();
    }
}

/** What every TodoMVC implementation shares, whatever the framework behind it. */
const SECTIONS = {
    todos: {
        newTodo: textInput((root) => root.getByPlaceholder('What needs to be done?')),
        toggleAll: checkbox((root) => root.locator('.toggle-all')),
        items: (root: Locator) => root.locator('.todo-list > li'),
    },
    footer: {
        count: (root: Locator) => root.locator('.todo-count'),
        all: link('All'),
        active: link('Active'),
        completed: link('Completed'),
        clearCompleted: button('Clear completed'),
    },
} as const;

function todoPath(framework: string): string {
    return servedPath(TARGETS.todomvc, `examples/${framework}/dist/index.html`);
}

class ReactTodoPage extends definePage({ path: todoPath('react'), sections: SECTIONS }) {
    public item(title: string): TodoItem {
        return new TodoItem(this.root.locator('.todo-list > li').filter({ hasText: title }));
    }

    public async add(...titles: string[]): Promise<void> {
        for (const title of titles) {
            await this.todos.newTodo.fill(title);
            await this.todos.newTodo.press('Enter');
        }
    }
}

class JQueryTodoPage extends definePage({ path: todoPath('jquery'), sections: SECTIONS }) {
    public item(title: string): TodoItem {
        return new TodoItem(this.root.locator('.todo-list > li').filter({ hasText: title }));
    }

    public async add(...titles: string[]): Promise<void> {
        for (const title of titles) {
            await this.todos.newTodo.fill(title);
            await this.todos.newTodo.press('Enter');
        }
    }
}

const IMPLEMENTATIONS = [
    { framework: 'React', pageClass: ReactTodoPage },
    { framework: 'jQuery', pageClass: JQueryTodoPage },
] as const;

for (const { framework, pageClass } of IMPLEMENTATIONS) {
    test.describe(`TodoMVC (${framework})`, () => {
        test('adds todos and clears the input', async ({ web }) => {
            const page = await web.open(pageClass);

            await page.add('Buy milk', 'Walk the dog');

            await page.todos.items.expectCount(2);
            await page.footer.count.expectText(/2\s+items left/u);
            await page.todos.newTodo.expectEmpty();
        });

        test('completes a todo and updates the count', async ({ web }) => {
            const page = await web.open(pageClass);
            await page.add('Buy milk', 'Walk the dog');

            await page.item('Buy milk').done.check();

            await page.item('Buy milk').done.expectChecked();
            await page.footer.count.expectText(/1\s+item left/u);
            await expect(page.item('Buy milk').root).toHaveClass(/completed/u);
        });

        test('completes everything with toggle-all and clears completed', async ({ web }) => {
            const page = await web.open(pageClass);
            await page.add('One', 'Two', 'Three');

            await page.todos.toggleAll.check();
            await page.footer.count.expectText(/0\s+items left/u);
            await page.footer.clearCompleted.click();

            await page.todos.items.expectCount(0);
        });

        test('filters active and completed todos', async ({ web }) => {
            const page = await web.open(pageClass);
            await page.add('Buy milk', 'Walk the dog');
            await page.item('Buy milk').done.check();

            await page.footer.active.click();
            await page.todos.items.expectCount(1);
            await page.item('Walk the dog').expectVisible();

            await page.footer.completed.click();
            await page.todos.items.expectCount(1);
            await page.item('Buy milk').expectVisible();

            await page.footer.all.click();
            await page.todos.items.expectCount(2);
        });

        test('edits a todo by double-click', async ({ web }) => {
            const page = await web.open(pageClass);
            await page.add('Buy milk');

            await page.item('Buy milk').rename('Buy oat milk');

            await page.item('Buy oat milk').title.expectText('Buy oat milk');
            await page.todos.items.expectCount(1);
        });

        test('deletes a todo', async ({ web }) => {
            const page = await web.open(pageClass);
            await page.add('Buy milk', 'Walk the dog');

            await page.item('Buy milk').delete();

            await page.todos.items.expectCount(1);
            await page.item('Walk the dog').expectVisible();
        });

        test('keeps the filter route, but not the todos, across a reload', async ({ web }) => {
            const page = await web.open(pageClass);
            await page.add('Buy milk');
            await page.footer.completed.click();
            await expect(web.page).toHaveURL(/#\/completed$/u);

            await web.page.reload();

            await expect(web.page).toHaveURL(/#\/completed$/u);
            // With no todos the footer, and so the filter links, is not rendered.
            await page.footer.completed.expectHidden();
            await page.todos.items.expectCount(0);
        });

        test('makes no request outside the machine', async ({ web, blocked }) => {
            const page = await web.open(pageClass);
            await page.add('Buy milk');

            expect(blocked).toEqual([]);
        });
    });
}
