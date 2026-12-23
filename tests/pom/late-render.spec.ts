import { expect, test, type Locator } from '@playwright/test';
import { Card } from '../../src/pom/molecules/card/index.ts';
import { Carousel } from '../../src/pom/organisms/carousel/index.ts';
import { Stepper } from '../../src/pom/organisms/stepper/index.ts';
import { ColumnHeader } from '../../src/pom/atoms/table/index.ts';

const STEPS = { account: 'Account', shipping: 'Shipping' };

test.describe('late rendering', () => {
    test('stepper goTo clicks the link of a step that renders late', async ({ page }) => {
        await page.setContent(`
<div data-testid="stepper"><ol><li><a href="#a">Account</a></li></ol></div>
<script>
  const root = document.querySelector('[data-testid="stepper"]');
  setTimeout(() => {
    const li = document.createElement('li');
    li.onclick = () => { root.dataset.clicked = (root.dataset.clicked ?? '') + 'li'; };
    li.innerHTML = '<a href="#s">Shipping</a>';
    li.querySelector('a').onclick = (event) => {
      event.preventDefault();
      event.stopPropagation();
      root.dataset.clicked = (root.dataset.clicked ?? '') + 'link';
    };
    root.querySelector('ol').append(li);
  }, 150);
</script>`);
        const stepper = new Stepper(page.getByTestId('stepper'), { steps: STEPS });

        await stepper.goTo('shipping');

        await expect(page.getByTestId('stepper')).toHaveAttribute('data-clicked', 'link');
    });

    test('stepper goTo clicks a link that renders late inside an existing step', async ({
        page,
    }) => {
        await page.setContent(`
<div data-testid="stepper"><ol><li><span>Account</span></li><li id="s"><span>Shipping</span></li></ol></div>
<script>
  const root = document.querySelector('[data-testid="stepper"]');
  const li = document.getElementById('s');
  li.onclick = () => { root.dataset.clicked = (root.dataset.clicked ?? '') + 'li'; };
  setTimeout(() => {
    const a = document.createElement('a');
    a.href = '#s';
    a.textContent = 'Go';
    a.onclick = (event) => {
      event.preventDefault();
      event.stopPropagation();
      root.dataset.clicked = (root.dataset.clicked ?? '') + 'link';
    };
    li.append(a);
  }, 100);
</script>`);
        const stepper = new Stepper(page.getByTestId('stepper'), { steps: STEPS });

        await stepper.goTo('shipping');

        await expect(page.getByTestId('stepper')).toHaveAttribute('data-clicked', 'link');
    });

    test('stepper goTo still clicks a step with no control, and stays quick', async ({ page }) => {
        await page.setContent(`
<div data-testid="stepper"><ol><li><span>Account</span></li><li><span>Shipping</span></li></ol></div>
<script>
  const root = document.querySelector('[data-testid="stepper"]');
  root.querySelectorAll('li')[1].onclick = () => { root.dataset.clicked = 'li'; };
</script>`);
        const stepper = new Stepper(page.getByTestId('stepper'), { steps: STEPS });

        const started = Date.now();
        await stepper.goTo('shipping');

        await expect(page.getByTestId('stepper')).toHaveAttribute('data-clicked', 'li');
        expect(Date.now() - started).toBeLessThan(1500);
    });

    test('card open waits for a link that renders late', async ({ page }) => {
        await page.setContent(`
<div data-testid="card"><h2>Kettle</h2></div>
<script>
  const root = document.querySelector('[data-testid="card"]');
  setTimeout(() => {
    const a = document.createElement('a');
    a.href = '#k';
    a.textContent = 'View';
    a.onclick = (event) => { event.preventDefault(); root.dataset.opened = 'yes'; };
    root.append(a);
  }, 300);
</script>`);
        const card = new Card(page.getByTestId('card'), {});

        await card.open();

        await expect(page.getByTestId('card')).toHaveAttribute('data-opened', 'yes');
    });

    test('card open still reports a missing link, quickly', async ({ page }) => {
        await page.setContent('<div data-testid="card"><h2>Kettle</h2></div>');
        const card = new Card(page.getByTestId('card'), {});

        const started = Date.now();
        await expect(card.open()).rejects.toThrow('Card has no link to open');

        expect(Date.now() - started).toBeLessThan(6000);
    });

    const table = `
<style>th { width: 400px; text-align: left; }</style>
<table><thead><tr><th id="h" scope="col">Price</th></tr></thead></table>
<script>
  const th = document.getElementById('h');
  th.onclick = () => { document.body.dataset.clicked = 'header'; };
  function addButton() {
    const button = document.createElement('button');
    button.textContent = 'Sort';
    button.onclick = (event) => {
      event.stopPropagation();
      document.body.dataset.clicked = 'button';
      th.setAttribute('aria-sort', 'ascending');
    };
    th.append(button);
  }
</script>`;

    test('sortBy clicks a button that renders late inside the header', async ({ page }) => {
        await page.setContent(`${table}<script>setTimeout(addButton, 100);</script>`);
        const header = new ColumnHeader(page.getByRole('columnheader', { name: 'Price' }));

        await header.sortBy('ascending');

        await header.expectSorted('ascending');
        await expect(page.locator('body')).toHaveAttribute('data-clicked', 'button');
    });

    test('sortBy waits for a header that renders late, with its button', async ({ page }) => {
        await page.setContent(`
<style>th { width: 400px; text-align: left; }</style>
<table><thead><tr id="r"></tr></thead></table>
<script>
  setTimeout(() => {
    const th = document.createElement('th');
    th.scope = 'col';
    th.onclick = () => { document.body.dataset.clicked = 'header'; };
    th.innerHTML = '<button>Price</button>';
    th.querySelector('button').onclick = (event) => {
      event.stopPropagation();
      document.body.dataset.clicked = 'button';
      th.setAttribute('aria-sort', 'ascending');
    };
    document.getElementById('r').append(th);
  }, 150);
</script>`);
        const header = new ColumnHeader(page.getByRole('columnheader'));

        await header.sortBy('ascending');

        await expect(page.locator('body')).toHaveAttribute('data-clicked', 'button');
    });

    test('sortBy still clicks a header with no button, and stays quick', async ({ page }) => {
        await page.setContent(
            `${table}<script>th.onclick = () => th.setAttribute('aria-sort', 'ascending');</script>`,
        );
        const header = new ColumnHeader(page.getByRole('columnheader', { name: 'Price' }));

        const started = Date.now();
        await header.sortBy('ascending');

        await header.expectSorted('ascending');
        expect(Date.now() - started).toBeLessThan(1500);
    });
});

/** Slides `[clone of C, A, B, C, clone of A]`; the clones are `aria-hidden` and share labels. */
const cloned = (picker: boolean) => `
<div data-testid="carousel" aria-roledescription="carousel" aria-label="Loop">
  ${
      picker
          ? `<div role="tablist" aria-label="Slides">
    <button role="tab" aria-controls="a">A</button>
    <button role="tab" aria-controls="b">B</button>
    <button role="tab" aria-controls="c">C</button>
  </div>`
          : ''
  }
  <button class="next">Next slide</button>
  <div id="cloneC" aria-roledescription="slide" aria-label="C" aria-hidden="true" hidden>C</div>
  <div id="a" aria-roledescription="slide" aria-label="A">A</div>
  <div id="b" aria-roledescription="slide" aria-label="B" hidden>B</div>
  <div id="c" aria-roledescription="slide" aria-label="C" hidden>C</div>
  <div id="cloneA" aria-roledescription="slide" aria-label="A" aria-hidden="true" hidden>A</div>
</div>
<script>
  const real = ['a', 'b', 'c'].map((id) => document.getElementById(id));
  let index = 0;
  function show(next) {
    index = (next + real.length) % real.length;
    document.querySelectorAll('[aria-roledescription="slide"]').forEach((slide) => {
      slide.hidden = slide !== real[index];
    });
  }
  document.querySelector('.next').onclick = () => show(index + 1);
  document.querySelectorAll('[role="tab"]').forEach((tab, i) => { tab.onclick = () => show(i); });
</script>`;

test.describe('cloned slides', () => {
    const slides = {
        a: (scope: Locator) => scope.locator('#a'),
        b: (scope: Locator) => scope.locator('#b'),
        c: (scope: Locator) => scope.locator('#c'),
    };

    test('goTo steps with next until the real slide shows, despite clones', async ({ page }) => {
        await page.setContent(cloned(false));
        const carousel = new Carousel(page.getByTestId('carousel'), { slides });

        await carousel.goTo('c');
        await carousel.expectCurrent('c');
        await carousel.goTo('a');
        await carousel.expectCurrent('a');
    });

    test('goTo picks the tab by aria-controls, despite clones', async ({ page }) => {
        await page.setContent(cloned(true));
        const carousel = new Carousel(page.getByTestId('carousel'), { slides });

        await carousel.goTo('c');
        await carousel.expectCurrent('c');
    });
});

test('stepper default completion ignores an aria-hidden clone of the current step', async ({
    page,
}) => {
    await page.setContent(`
<div data-testid="stepper"><ol>
  <li id="x" aria-hidden="true"><span aria-current="step">Clone</span></li>
  <li><span>Account</span></li>
  <li><span aria-current="step">Shipping</span></li>
</ol></div>`);
    const stepper = new Stepper(page.getByTestId('stepper'), {
        steps: { account: 'Account', shipping: 'Shipping' },
    });

    expect(await stepper.isCompleted('account')).toBe(true);
});

test('goTo does not overshoot while a transition hides every slide', async ({ page }) => {
    await page.setContent(`
<div data-testid="carousel" aria-roledescription="carousel">
  <button class="next">Next slide</button>
  <div id="a" aria-roledescription="slide" aria-label="A">A</div>
  <div id="b" aria-roledescription="slide" aria-label="B" hidden>B</div>
  <div id="c" aria-roledescription="slide" aria-label="C" hidden>C</div>
</div>
<script>
  const all = [...document.querySelectorAll('[aria-roledescription="slide"]')];
  let index = 0;
  document.querySelector('.next').onclick = () => {
    index = (index + 1) % all.length;
    const root = document.querySelector('[data-testid="carousel"]');
    root.dataset.clicks = String(Number(root.dataset.clicks ?? 0) + 1);
    const shown = index;
    all.forEach((slide) => { slide.hidden = true; });
    setTimeout(() => { if (shown === index) all[shown].hidden = false; }, 300);
  };
</script>`);
    const carousel = new Carousel(page.getByTestId('carousel'), {
        slides: { b: (scope: Locator) => scope.locator('#b') },
    });

    await carousel.goTo('b');

    await expect(page.getByTestId('carousel')).toHaveAttribute('data-clicks', '1');
});

test('card open waits for the card itself before judging whether it has a link', async ({
    page,
}) => {
    await page.setContent(`
<script>
  setTimeout(() => {
    document.body.innerHTML = '<div data-testid="card"><a href="#k">View</a></div>';
  }, 2500);
</script>`);

    await new Card(page.getByTestId('card'), {}).open();

    await expect(page).toHaveURL(/#k$/u);
});
