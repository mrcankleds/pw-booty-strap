import { expect, test, type Locator } from '@playwright/test';
import { TreeView } from '../../../src/pom/organisms/tree-view/index.ts';

const SCRIPT = `
document.addEventListener('click', (event) => {
  const item = event.target.closest('[role=treeitem]');
  if (!item) return;
  event.stopPropagation();
  const tree = item.closest('[role=tree]');
  tree.querySelectorAll('[role=treeitem]').forEach((other) => other.setAttribute('aria-selected', 'false'));
  item.setAttribute('aria-selected', 'true');
  if (item.hasAttribute('aria-expanded')) {
    const open = item.getAttribute('aria-expanded') !== 'true';
    item.setAttribute('aria-expanded', String(open));
    item.querySelector(':scope > [role=group]').hidden = !open;
  }
}, true);`;

const STYLE = `
  [role=tree] { width: 150px; }
  [role=treeitem] { list-style: none; }`;

const HTML = `<script>${SCRIPT}</script><style>${STYLE}</style>
<ul role="tree" aria-label="Files" data-testid="tree">
  <li role="treeitem" aria-expanded="false" aria-selected="false"><span>src</span>
    <ul role="group" hidden>
      <li role="treeitem" aria-expanded="false" aria-selected="false"><span>components</span>
        <ul role="group" hidden>
          <li role="treeitem" aria-selected="false">Button.ts</li>
        </ul>
      </li>
      <li role="treeitem" aria-selected="false">index.ts</li>
    </ul>
  </li>
  <li role="treeitem" aria-selected="false">README.md</li>
</ul>`;

const ITEMS = {
    src: 'src',
    components: 'components',
    button: 'Button.ts',
    index: 'index.ts',
    readme: 'README.md',
} as const;

test.describe('TreeView', () => {
    test('exposes typed items and locators, matching a parent by its own label', async ({
        page,
    }) => {
        await page.setContent(HTML);
        const tree = new TreeView(page.getByTestId('tree'), { items: ITEMS });

        await expect(tree.locators.srcItem).toHaveCount(1);
        await expect(tree.locators.readmeItem).toHaveCount(1);
        await tree.items.src.expectCollapsed();
        expect(await tree.items.readme.isLeaf()).toBe(true);
    });

    test('expands, collapses and toggles parents', async ({ page }) => {
        await page.setContent(HTML);
        const tree = new TreeView(page.getByTestId('tree'), { items: ITEMS });

        await tree.expandPath('src', 'components');
        expect(await tree.expanded()).toEqual(['src', 'components']);
        await tree.expectExpanded('components');
        await tree.locators.buttonItem.waitFor();

        await tree.collapse('components');
        await tree.expectCollapsed('components');
        await tree.toggle('components');
        expect(await tree.isExpanded('components')).toBe(true);

        await tree.collapseAll();
        expect(await tree.expanded()).toEqual([]);
        await tree.expectCollapsed('src');
    });

    test('selects leaves and parents', async ({ page }) => {
        await page.setContent(HTML);
        const tree = new TreeView(page.getByTestId('tree'), { items: ITEMS });

        await tree.expectSelected([]);
        expect(await tree.expanded()).toEqual([]);
        expect(await tree.selectedNames()).toEqual([]);
        await tree.expandPath('src', 'components');
        await tree.select('button');
        expect(await tree.selectedNames()).toEqual(['button']);
        await tree.expectSelected('button');
        expect(await tree.isSelected('button')).toBe(true);

        await tree.select('readme');
        await tree.expectSelected(['readme']);
        await expect(tree.expectSelected('button', { timeout: 200 })).rejects.toThrow();
        await expect(tree.expectSelected(['readme', 'index'], { timeout: 200 })).rejects.toThrow();
    });

    test('expectSelected is exact across several selected items', async ({ page }) => {
        await page.setContent(`
<ul role="tree" data-testid="tree">
  <li role="treeitem" aria-selected="true">index.ts</li>
  <li role="treeitem" aria-selected="true">README.md</li>
</ul>`);
        const tree = new TreeView(page.getByTestId('tree'), {
            items: { index: 'index.ts', readme: /readme/iu },
        });

        await tree.expectSelected(['readme', 'index']);
        await expect(tree.expectSelected('index', { timeout: 200 })).rejects.toThrow(
            /only the given items/u,
        );
    });

    test('expectSelected checks the items revealed while it waits', async ({ page }) => {
        await page.setContent(`
<ul role="tree" data-testid="tree">
  <li role="treeitem" aria-selected="true" hidden>index.ts</li>
  <li role="treeitem" aria-selected="true" hidden>README.md</li>
</ul>
<script>
  setTimeout(() => {
    for (const item of document.querySelectorAll('li')) item.hidden = false;
  }, 300);
</script>`);
        const tree = new TreeView(page.getByTestId('tree'), {
            items: { index: 'index.ts', readme: 'README.md' },
        });

        await expect(tree.expectSelected('index', { timeout: 1000 })).rejects.toThrow(
            /only the given items/u,
        );
    });

    test('expectSelected sees another selected item that loads after the wanted one', async ({
        page,
    }) => {
        await page.setContent(`
<ul role="tree" data-testid="tree"><li role="treeitem">index.ts</li></ul>
<script>
  const [first] = document.querySelectorAll('li');
  setTimeout(() => first.insertAdjacentHTML('afterend',
    '<li role="treeitem" aria-selected="true">README.md</li>'), 200);
  setTimeout(() => first.setAttribute('aria-selected', 'true'), 300);
</script>`);
        const tree = new TreeView(page.getByTestId('tree'), {
            items: { index: 'index.ts', readme: 'README.md', src: 'src' },
        });

        await expect(tree.expectSelected('index', { timeout: 1000 })).rejects.toThrow(
            /only the given items/u,
        );
        await tree.expectSelected(['index', 'readme']);
    });

    test('expectSelected fails when the tree is not on the page', async ({ page }) => {
        await page.setContent('<p>Nothing here</p>');
        const tree = new TreeView(page.getByTestId('tree'), { items: ITEMS });

        await expect(tree.expectSelected([], { timeout: 200 })).rejects.toThrow(
            /TreeView is not on the page/u,
        );
    });

    test('exposes extra elements and rejects duplicate locator names', async ({ page }) => {
        await page.setContent(HTML);
        const root = page.getByTestId('tree');
        const tree = new TreeView(root, {
            items: { src: 'src' },
            elements: { groups: (scope) => scope.locator('[role=group]') },
        });
        await expect(tree.locators.groups).toHaveCount(2);
        await expect(tree.locators.groups.first()).toBeHidden();

        expect(
            () => new TreeView(root, { items: { src: 'src' }, elements: { srcItem: root } }),
        ).toThrow('TreeView locator "srcItem" is defined more than once');
    });

    test('expands through a separate toggle when the item itself is a link', async ({ page }) => {
        await page.setContent(`
<ul role="tree" data-testid="nav"><li role="none">
  <a role="treeitem" aria-expanded="false" href="#about" style="display: block; padding-left: 12px"><span data-toggle>+</span><span>About</span></a>
</li></ul>
<script>
  const item = document.querySelector('a');
  item.addEventListener('click', (event) => {
    event.preventDefault();
    if (event.target.closest('[data-toggle]'))
      item.setAttribute('aria-expanded', String(item.getAttribute('aria-expanded') !== 'true'));
  });
</script>`);
        const nav = new TreeView(page.getByTestId('nav'), {
            items: { about: (scope) => scope.getByRole('treeitem') },
            toggle: (item) => item.locator('[data-toggle]').first(),
        });

        await nav.expand('about');
        await nav.expectExpanded('about');
        await nav.collapse('about');
        await nav.expectCollapsed('about');
    });

    test('infers unannotated resolvers in nested maps', async ({ page }) => {
        await page.setContent(HTML);
        const tree = new TreeView(page.getByTestId('tree'), {
            items: { readme: (scope) => scope.getByText('README.md') },
            elements: { first: (scope) => scope.getByRole('treeitem').first() },
        });

        await tree.select('readme');
        await tree.elements.first.expectText('src');
    });
});

export type TTypedItem = TreeView<{ items: { src: string } }>['locators']['srcItem'];

// @ts-expect-error readme was not configured
export type TUnavailableItem = TreeView<{ items: { src: string } }>['items']['readme'];

export async function compileTimeChecks(tree: TreeView<{ items: { src: string } }>): Promise<void> {
    // @ts-expect-error readme was not configured
    await tree.expand('readme');
}

// @ts-expect-error items are required
export const noItems = (): unknown => new TreeView(null as never, {});

export const missingElements = (): unknown =>
    // @ts-expect-error declared elements must be supplied
    new TreeView<{ items: { a: string }; elements: { x: never } }>(null as never, {
        items: { a: 'A' },
    });

/** Never called: `toggle` is inferred inline, through spreads and from a declared config. */
export function toggleTypeChecks(root: Locator): unknown {
    const shared = { toggle: (item: Locator) => item.locator('svg') };
    const spread = new TreeView(root, { ...shared, items: { src: 'src' } });
    const inline = new TreeView(root, {
        items: { src: 'src' },
        toggle: (item) => item.getByRole('button').first(),
    });
    // @ts-expect-error toggle must be a function from the item to its control
    const invalid = new TreeView(root, { items: { src: 'src' }, toggle: 'svg' });
    return [spread.locators.srcItem, inline.locators.srcItem, invalid];
}
