import { expect, test, type Locator } from '@playwright/test';
import { Pagination } from '../../../src/pom/molecules/pagination/index.ts';

/** Builds a five-page pagination landmark whose controls update the current page. */
function html(current = 3): string {
    return `
<nav aria-label="Pagination" data-testid="pager">
  <button data-go="first">First</button>
  <button data-go="previous" aria-label="Previous page">&lsaquo;</button>
  <ul>
    ${[1, 2, 3, 4, 5].map((n) => `<li><a href="#p${String(n)}" data-page="${String(n)}">${String(n)}</a></li>`).join('')}
  </ul>
  <button data-go="next" aria-label="Next page">&rsaquo;</button>
  <button data-go="last">Last</button>
  <span data-testid="extra">of 5</span>
</nav>
<script>
  let current = ${String(current)};
  const pager = document.querySelector('nav');
  function render() {
    for (const a of pager.querySelectorAll('[data-page]')) {
      if (Number(a.dataset.page) === current) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    const prev = pager.querySelector('[data-go=previous]');
    const first = pager.querySelector('[data-go=first]');
    prev.disabled = first.disabled = current === 1;
    const next = pager.querySelector('[data-go=next]');
    const last = pager.querySelector('[data-go=last]');
    next.setAttribute('aria-disabled', String(current === 5));
    if (current === 5) last.remove();
  }
  pager.addEventListener('click', (e) => {
    const t = e.target.closest('[data-go],[data-page]');
    if (!t) return;
    e.preventDefault();
    if (t.dataset.page) current = Number(t.dataset.page);
    else if (t.dataset.go === 'next' && current < 5) current += 1;
    else if (t.dataset.go === 'previous' && current > 1) current -= 1;
    else if (t.dataset.go === 'first') current = 1;
    else if (t.dataset.go === 'last') current = 5;
    render();
  });
  render();
</script>`;
}

function create(root: Locator): Pagination<{ elements: { total: Locator } }> {
    return new Pagination(root, { elements: { total: root.getByTestId('extra') } });
}

test.describe('pagination component', () => {
    test('navigates with controls and page numbers', async ({ page }) => {
        await page.setContent(html());
        const pager = create(page.getByTestId('pager'));

        await pager.expectCurrent(3);
        expect(await pager.currentPage()).toBe(3);
        expect(await pager.pageCount()).toBe(5);

        await pager.next();
        await pager.expectCurrent(4);
        await pager.previous();
        await pager.goTo(2);
        await pager.expectCurrent(2);
        await pager.goToLast();
        await pager.expectCurrent(5);
        await pager.goToFirst();
        await pager.expectCurrent(1);
        await pager.elements.total.expectText('of 5');
        await expect(pager.locators.total).toBeVisible();
    });

    test('recognises the first page by disabled controls', async ({ page }) => {
        await page.setContent(html(1));
        await new Pagination(page.getByTestId('pager')).expectFirstPage();
    });

    test('recognises the last page by aria-disabled and absence', async ({ page }) => {
        await page.setContent(html(5));
        await new Pagination(page.getByTestId('pager')).expectLastPage();
    });

    test('fails expectFirstPage when previous is available', async ({ page }) => {
        await page.setContent(html(3));
        await expect(new Pagination(page.getByTestId('pager')).expectFirstPage()).rejects.toThrow();
    });

    test('infers unannotated resolvers', async ({ page }) => {
        await page.setContent(html());
        const pager = new Pagination(page.getByTestId('pager'), {
            elements: { total: (root) => root.getByTestId('extra') },
        });
        await pager.elements.total.expectText('of 5');
        await expect(pager.locators.total).toHaveText('of 5');
    });

    test('fails the end-of-range assertions when the pagination is missing', async ({ page }) => {
        await page.setContent('<p>No pages here</p>');
        const pager = new Pagination(page.getByTestId('pager'));

        await expect(pager.expectFirstPage({ timeout: 200 })).rejects.toThrow(
            'Pagination is not on the page',
        );
        await expect(pager.expectLastPage({ timeout: 200 })).rejects.toThrow(
            'Pagination is not on the page',
        );
    });

    test('an unnamed previous or next control does not prove either end', async ({ page }) => {
        await page.setContent(`<nav><button>Prev</button><a href="#2">2</a>
<a href="#3" aria-current="page">3</a><a href="#5">5</a><button>&raquo;</button></nav>`);
        const pager = new Pagination(page.getByRole('navigation'), {
            previous: (root) => root.getByTestId('none'),
            next: (root) => root.getByTestId('none'),
        });

        // The usual timeout: the message is what the page showed, so one look must have ended.
        await expect(pager.expectFirstPage()).rejects.toThrow(/current page is 3/);
        await expect(pager.expectLastPage()).rejects.toThrow(/current page is 3/);
    });

    test('absent controls pass at the end that the current page shows, after it arrives', async ({
        page,
    }) => {
        await page.setContent(`<nav><a href="#1" aria-current="page">1</a><a href="#2">2</a></nav>
<script>setTimeout(() => {
    const [one, two] = document.querySelectorAll('a');
    one.removeAttribute('aria-current');
    two.setAttribute('aria-current', 'page');
}, 200);</script>`);

        await new Pagination(page.getByRole('navigation')).expectLastPage();
    });

    test('asks for the control locator when nothing shows the page', async ({ page }) => {
        await page.setContent('<nav><button>&raquo;</button></nav>');

        await expect(new Pagination(page.getByRole('navigation')).expectLastPage()).rejects.toThrow(
            /Configure the `next` locator/,
        );
    });

    for (const [shape, markup] of [
        ['a list item around a link', '<ul><li aria-current="page"><a href="#2">2</a></li></ul>'],
        ['padded text', '<span aria-current="page">\n 2 \n</span>'],
        ['a named link', '<a href="#2" aria-current="page" aria-label="Page 2">&bull;</a>'],
    ] as const) {
        test(`expectCurrent reads ${shape}`, async ({ page }) => {
            await page.setContent(`<nav>${markup}</nav>`);
            const pager = new Pagination(page.getByRole('navigation'));

            await pager.expectCurrent(2);
            await expect(pager.expectCurrent(3, { timeout: 200 })).rejects.toThrow();
        });
    }

    test('next and previous wait for the shown page to change', async ({ page }) => {
        await page.setContent(`<nav><button aria-label="Previous">&lsaquo;</button>
<span aria-current="page">2</span><button aria-label="Next">&rsaquo;</button></nav>
<script>for (const button of document.querySelectorAll('button')) {
    button.onclick = () => setTimeout(() => {
        const current = document.querySelector('span');
        current.textContent = String(Number(current.textContent) + (button.ariaLabel === 'Next' ? 1 : -1));
    }, 300);
}</script>`);
        const pager = new Pagination(page.getByRole('navigation'));

        await pager.next();
        expect(await pager.currentPage()).toBe(3);
        await pager.previous();
        expect(await pager.currentPage()).toBe(2);
    });

    test('next says to click the control itself when the page does not change', async ({
        page,
    }) => {
        await page.setContent('<nav><span aria-current="page">1</span><button>Next</button></nav>');

        await expect(new Pagination(page.getByRole('navigation')).next()).rejects.toThrow(
            'locators.next.click()',
        );
    });

    test('next only clicks when no page number is shown', async ({ page }) => {
        await page.setContent(
            '<nav><button onclick="this.textContent = `Done`">Next</button></nav>',
        );

        await new Pagination(page.getByRole('navigation')).next();
        await expect(page.getByRole('button')).toHaveText('Done');
    });

    test('recognises the last page when the control is removed while it is read', async ({
        page,
    }) => {
        await page.setContent(`<nav aria-label="Pages"><a href="#1">1</a>
            <a href="#2" aria-current="page">2</a><button>Next</button></nav>`);
        const pagination = new Pagination(page.getByRole('navigation'));
        const { next } = pagination.locators;
        const remove = async (): Promise<void> => {
            await page.evaluate(`document.querySelector('button')?.remove()`);
        };
        const count = next.count.bind(next);
        next.count = async () => {
            const found = await count();
            await remove();
            return found;
        };
        const elementHandles = next.elementHandles.bind(next);
        next.elementHandles = async () => {
            const found = await elementHandles();
            await remove();
            return found;
        };
        await pagination.expectLastPage({ timeout: 2000 });
    });

    test('accepts a resolver for a control', async ({ page }) => {
        await page.setContent(html(1));
        const pager = new Pagination(page.getByTestId('pager'), {
            next: (root) => root.locator('[data-go="next"]'),
        });

        await pager.next({ timeout: 1000 });
        await pager.expectCurrent(2, { timeout: 1000 });
    });

    test('rejects an element name that collides with a control', ({ page }) => {
        expect(
            () =>
                new Pagination(page.locator('nav'), {
                    elements: { previous: (root) => root.getByTestId('x') },
                }),
        ).toThrow(/previous/);
    });
});

export function unnamedElements(root: Locator): unknown {
    const pager = new Pagination(root);
    // @ts-expect-error a pagination built from its root alone has no named elements
    return pager.elements.total;
}

export function missingElements(root: Locator): unknown {
    // @ts-expect-error elements is required once declared
    return new Pagination<{ elements: { total: Locator } }>(root, {});
}
