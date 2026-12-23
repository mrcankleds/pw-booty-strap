import { expect, test, type Locator } from '@playwright/test';
import { Carousel } from '../../../src/pom/organisms/carousel/index.ts';

/** One slide; `attributes` adds markers such as `data-clone`. */
const slide = (id: string, label: string, attributes = ''): string =>
    `<div id="${id}" role="group" aria-roledescription="slide" aria-label="${label}" ${attributes}>${label}</div>`;

/** A looping carousel that hides all but one slide, and can come to rest on a copy of the first. */
const LOOP = `
<div data-testid="carousel" aria-roledescription="carousel">
  <button id="next">Next slide</button>
  ${slide('c-copy', 'C', 'data-clone aria-hidden="true" hidden')}
  ${slide('a', 'A')}
  ${slide('b', 'B', 'hidden')}
  ${slide('c', 'C', 'hidden')}
  ${slide('a-copy', 'A', 'data-clone aria-hidden="true" hidden')}
  <p id="outside" hidden>Not a slide</p>
</div>
<script>
  const order = ['a', 'b', 'c', 'a-copy'];
  let index = 0;
  document.body.dataset.clicks = '0';
  document.getElementById('next').onclick = () => {
    document.body.dataset.clicks = String(Number(document.body.dataset.clicks) + 1);
    index = (index + 1) % order.length;
    document.querySelectorAll('[aria-roledescription="slide"]').forEach((item) => {
      item.hidden = item.id !== order[index];
    });
  };
</script>`;

/**
 * A track that moves sideways under `overflow: hidden`, so every slide counts as visible, and only
 * `data-active` says which one is current.
 *
 * @param clones - Whether to add a copy at each end, as looping tracks do.
 * @param picker - Whether to add a picker whose tabs have no `aria-controls`.
 */
const track = (clones: boolean, picker = false): string => `
<div data-testid="carousel" aria-roledescription="carousel">
  ${picker ? '<div role="tablist"><button role="tab">1</button><button role="tab">2</button><button role="tab">3</button></div>' : ''}
  <button id="previous">Previous slide</button>
  <button id="next">Next slide</button>
  <div style="width: 200px; overflow: hidden">
    <div id="track" style="display: flex; width: 1000px; transition: transform 80ms">
      ${clones ? slide('c-copy', 'C', 'data-clone style="width: 200px"') : ''}
      ${slide('a', 'A', 'data-active style="width: 200px"')}
      ${slide('b', 'B', 'style="width: 200px"')}
      ${slide('c', 'C', 'style="width: 200px"')}
      ${clones ? slide('a-copy', 'A', 'data-clone style="width: 200px"') : ''}
    </div>
  </div>
</div>
<script>
  const ids = ['a', 'b', 'c'];
  let index = 0;
  function show(wanted) {
    index = (wanted + ids.length) % ids.length;
    document.getElementById('track').style.transform = 'translateX(-' + 200 * (index + ${clones ? 1 : 0}) + 'px)';
    ids.forEach((id, i) => document.getElementById(id).toggleAttribute('data-active', i === index));
  }
  document.getElementById('next').onclick = () => show(index + 1);
  document.getElementById('previous').onclick = () => show(index - 1);
  document.querySelectorAll('[role="tab"]').forEach((tab, i) => { tab.onclick = () => show(i); });
</script>`;

const BY_ID = {
    a: (root: Locator) => root.locator('#a'),
    b: (root: Locator) => root.locator('#b'),
    c: (root: Locator) => root.locator('#c'),
};
const NAMED = { a: 'A', b: 'B', c: 'C' };

/** The documented way to leave clones out. */
const realSlides = (root: Locator): Locator =>
    root.locator('[aria-roledescription="slide"]:not([data-clone])');
/** The documented way to say which slide of a track is current. */
const activeSlide = (root: Locator): Locator => root.locator('[data-active]');

test.describe('cloned slides left out with slideItems', () => {
    test('next returns when it comes to rest on a clone', async ({ page }) => {
        await page.setContent(LOOP);
        const carousel = new Carousel(page.getByTestId('carousel'), { slideItems: realSlides });

        await carousel.next();
        await carousel.next();
        await carousel.next();

        await expect(page.locator('#a-copy')).toBeVisible();
    });

    test('goTo rejects a slide that is not in the carousel before clicking', async ({ page }) => {
        await page.setContent(LOOP);
        const carousel = new Carousel(page.getByTestId('carousel'), {
            slides: { outside: (root) => root.locator('#outside') },
        });

        await expect(carousel.goTo('outside')).rejects.toThrow('is not one of the carousel slides');

        await expect(page.locator('body')).toHaveAttribute('data-clicks', '0');
    });

    test('named slides resolve to the real slide, not its clone', async ({ page }) => {
        await page.setContent(LOOP);
        const carousel = new Carousel(page.getByTestId('carousel'), {
            slideItems: realSlides,
            slides: NAMED,
        });

        await carousel.expectCurrent('a');
        await carousel.goTo('c');
        await carousel.expectCurrent('c');
        expect(await carousel.currentSlide()).toBe('c');
        expect(await carousel.currentIndex()).toBe(2);
    });

    test('named slides still resolve inside wrapper slide items', async ({ page }) => {
        await page.setContent(`
<div data-testid="carousel">
  <button id="next">Next slide</button>
  <div class="item"><div role="group" aria-label="A">A</div></div>
  <div class="item" hidden><div role="group" aria-label="B">B</div></div>
</div>
<script>
  document.getElementById('next').onclick = () => {
    document.querySelectorAll('.item').forEach((item) => { item.hidden = !item.hidden; });
  };
</script>`);
        const carousel = new Carousel(page.getByTestId('carousel'), {
            slideItems: (root) => root.locator('.item'),
            slides: { a: 'A', b: 'B' },
        });

        await carousel.expectCurrent('a');
        await carousel.goTo('b');
        await carousel.expectCurrent('b');
    });
});

test.describe('sliding tracks with activeSlide', () => {
    test('reads and steps through the current slide', async ({ page }) => {
        await page.setContent(track(false));
        const carousel = new Carousel(page.getByTestId('carousel'), { activeSlide, slides: NAMED });

        await carousel.expectCurrent('a');
        await carousel.next();
        await carousel.expectCurrent('b');
        expect(await carousel.currentIndex()).toBe(1);
        expect(await carousel.currentSlide()).toBe('b');
        await carousel.previous();
        await carousel.previous();
        await carousel.expectCurrent('c');
    });

    test('goTo moves the track to the slide', async ({ page }) => {
        await page.setContent(track(false));
        const carousel = new Carousel(page.getByTestId('carousel'), { activeSlide, slides: BY_ID });

        await carousel.goTo('c');

        await carousel.expectCurrent('c');
        await expect(page.locator('#c')).toBeInViewport({ ratio: 0.9 });
    });

    test('works with clones and a picker without aria-controls', async ({ page }) => {
        await page.setContent(track(true, true));
        const carousel = new Carousel(page.getByTestId('carousel'), {
            activeSlide,
            slideItems: realSlides,
            slides: NAMED,
        });

        await carousel.expectSlideCount(3);
        await carousel.goTo('b');
        await carousel.expectCurrent('b');
        expect(await carousel.currentIndex()).toBe(1);
    });

    test('goTo steps through a track with clones', async ({ page }) => {
        await page.setContent(track(true));
        const carousel = new Carousel(page.getByTestId('carousel'), {
            activeSlide,
            slideItems: realSlides,
            slides: NAMED,
        });

        await carousel.goTo('c');
        await carousel.expectCurrent('c');
        await carousel.goTo('a');
        await carousel.expectCurrent('a');
    });

    test('the active marker may be on an element around each slide', async ({ page }) => {
        await page.setContent(`
<div data-testid="carousel">
  <div>${slide('a', 'A')}</div>
  <div data-active>${slide('b', 'B')}</div>
</div>`);
        const carousel = new Carousel(page.getByTestId('carousel'), { activeSlide, slides: BY_ID });

        await carousel.expectCurrent('b');
        expect(await carousel.currentIndex()).toBe(1);
    });

    test('expectCurrent fails for a visible slide that is not active', async ({ page }) => {
        await page.setContent(track(false));
        const carousel = new Carousel(page.getByTestId('carousel'), { activeSlide, slides: BY_ID });
        await carousel.expectCurrent('a');

        await expect(carousel.expectCurrent('b')).rejects.toThrow('toHaveCount');
    });

    test('expectCurrent fails when two slides are active', async ({ page }) => {
        await page.setContent(track(false));
        const carousel = new Carousel(page.getByTestId('carousel'), { activeSlide, slides: BY_ID });
        await carousel.expectCurrent('a');
        await page.evaluate("document.getElementById('b').setAttribute('data-active', '')");

        await expect(carousel.expectCurrent('a')).rejects.toThrow('toHaveCount');
    });

    test('expectCurrent fails for an active slide that is hidden', async ({ page }) => {
        await page.setContent(track(false));
        const carousel = new Carousel(page.getByTestId('carousel'), { activeSlide, slides: BY_ID });
        await page.evaluate("document.getElementById('a').style.display = 'none'");

        await expect(carousel.expectCurrent('a')).rejects.toThrow('toBeVisible');
    });

    test('waits out a transition, during which libraries ignore clicks', async ({ page }) => {
        await page.setContent(`
<div data-testid="carousel">
  <button id="next">Next slide</button>
  <div style="width: 200px; overflow: hidden">
    <div id="track" style="display: flex; width: 600px; transition: transform 400ms">
      ${slide('a', 'A', 'data-active style="width: 200px"')}
      ${slide('b', 'B', 'style="width: 200px"')}
      ${slide('c', 'C', 'style="width: 200px"')}
    </div>
  </div>
</div>
<script>
  // As Swiper and Slick do: the marker moves at the start, and clicks are ignored until the end.
  const moving = document.getElementById('track');
  let index = 0;
  let busy = false;
  moving.ontransitionend = () => { busy = false; };
  document.getElementById('next').onclick = () => {
    if (busy || index === 2) return;
    busy = true;
    index += 1;
    moving.style.transform = 'translateX(-' + 200 * index + 'px)';
    ['a', 'b', 'c'].forEach((id, i) => document.getElementById(id).toggleAttribute('data-active', i === index));
  };
</script>`);
        const carousel = new Carousel(page.getByTestId('carousel'), { activeSlide, slides: BY_ID });

        await carousel.next();
        await carousel.next();

        await carousel.expectCurrent('c');
    });

    test('notices a move when the loop reorders the slides', async ({ page }) => {
        await page.setContent(`
<div data-testid="carousel">
  <button id="next">Next slide</button>
  <div id="track">${slide('a', 'A', 'data-active')}${slide('b', 'B')}${slide('c', 'C')}</div>
</div>
<script>
  // As Swiper's loop does: the slides move in the DOM, so the current position can stay the same.
  document.getElementById('next').onclick = () => {
    const moving = document.getElementById('track');
    const first = moving.firstElementChild;
    first.removeAttribute('data-active');
    moving.append(first);
    moving.firstElementChild.setAttribute('data-active', '');
  };
</script>`);
        const carousel = new Carousel(page.getByTestId('carousel'), { activeSlide, slides: BY_ID });

        await carousel.next();
        await carousel.expectCurrent('b');
        await carousel.goTo('a');
        await carousel.expectCurrent('a');
    });
});
