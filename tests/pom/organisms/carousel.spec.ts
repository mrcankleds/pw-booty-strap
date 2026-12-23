import { expect, test } from '@playwright/test';
import { type Button, button, type ElementDescriptor } from '../../../src/pom/atoms/index.ts';
import { Carousel } from '../../../src/pom/organisms/carousel/index.ts';

const SCRIPT = `
<script>
  const root = document.querySelector('[data-testid="carousel"]');
  const slides = [...root.querySelectorAll('[aria-roledescription="slide"]')];
  const tabs = [...root.querySelectorAll('[role="tab"]')];
  let index = 0;
  function show(next) {
    index = (next + slides.length) % slides.length;
    slides.forEach((slide, i) => { slide.hidden = i !== index; });
    tabs.forEach((tab, i) => tab.setAttribute('aria-selected', String(i === index)));
  }
  root.querySelector('.prev').onclick = () => show(index - 1);
  root.querySelector('.next').onclick = () => show(index + 1);
  tabs.forEach((tab, i) => { tab.onclick = () => show(i); });
  const rotation = root.querySelector('.rotation');
  if (rotation) {
    rotation.onclick = () => {
      const stopped = rotation.getAttribute('aria-label').startsWith('Start');
      rotation.setAttribute('aria-label', stopped ? 'Stop automatic slide show' : 'Start automatic slide show');
    };
  }
  show(0);
</script>`;

const SLIDES = `
  <div aria-roledescription="slide" role="group" aria-label="1 of 3">First</div>
  <div aria-roledescription="slide" role="group" aria-label="2 of 3">Second</div>
  <div aria-roledescription="slide" role="group" aria-label="3 of 3">Third</div>`;

const PLAIN = `
<section data-testid="carousel" aria-roledescription="carousel" aria-label="Featured">
  <button class="rotation" aria-label="Stop automatic slide show">x</button>
  <button class="prev" aria-label="Previous slide">&lt;</button>
  <button class="next" aria-label="Next slide">&gt;</button>
  ${SLIDES}
</section>${SCRIPT}`;

const TABBED = `
<section data-testid="carousel" aria-roledescription="carousel" aria-label="Featured">
  <div role="tablist" aria-label="Slides">
    <button role="tab" aria-label="Slide 1">1</button>
    <button role="tab" aria-label="Slide 2">2</button>
    <button role="tab" aria-label="Slide 3">3</button>
  </div>
  <button class="prev" aria-label="Previous slide">&lt;</button>
  <button class="next" aria-label="Next slide">&gt;</button>
  ${SLIDES}
</section>${SCRIPT}`;

test.describe('carousel component', () => {
    test('steps through slides and wraps around', async ({ page }) => {
        await page.setContent(PLAIN);
        const carousel = new Carousel(page.getByTestId('carousel'), {
            slides: { first: '1 of 3', second: '2 of 3', third: '3 of 3' },
        });

        await carousel.expectSlideCount(3);
        await carousel.expectCurrent('first');
        expect(await carousel.currentIndex()).toBe(0);
        expect(await carousel.currentSlide()).toBe('first');
        await carousel.next();
        await carousel.expectCurrent('second');
        await carousel.slide('second').expectText('Second');
        await carousel.previous();
        await carousel.previous();
        await carousel.expectCurrent('third');
        expect(await carousel.currentIndex()).toBe(2);
        await expect(carousel.locators.secondSlide).toBeHidden();
    });

    test('accepts regular-expression names for slides and controls', async ({ page }) => {
        await page.setContent(PLAIN);
        const carousel = new Carousel(page.getByTestId('carousel'), {
            next: /next/i,
            slides: { first: /^1 of/, second: /^2 of/ },
        });

        await carousel.next();
        await carousel.expectCurrent('second');
        await carousel.goTo('first');
        expect(await carousel.currentSlide()).toBe('first');
    });

    test('works from its root alone', async ({ page }) => {
        await page.setContent(PLAIN);
        const carousel = new Carousel(page.getByTestId('carousel'));

        await carousel.next();
        await carousel.expectSlideCount(3, { timeout: 1000 });
        expect(await carousel.currentIndex()).toBe(1);
    });

    test('fails to count no slides when the carousel is missing', async ({ page }) => {
        await page.setContent('<p>No slides here</p>');
        const carousel = new Carousel(page.getByTestId('carousel'));

        await expect(carousel.expectSlideCount(0, { timeout: 200 })).rejects.toThrow(
            'Carousel is not on the page',
        );
    });

    test('goTo uses next when there is no picker', async ({ page }) => {
        await page.setContent(PLAIN);
        const carousel = new Carousel(page.getByTestId('carousel'), {
            slides: { first: '1 of 3', third: '3 of 3' },
        });

        await carousel.goTo('third');
        await carousel.expectCurrent('third');
        await carousel.goTo('first');
        await carousel.expectCurrent('first');
        await carousel.goTo('first');
    });

    test('goTo uses the slide picker tabs', async ({ page }) => {
        await page.setContent(TABBED);
        const carousel = new Carousel(page.getByTestId('carousel'), {
            slides: { third: '3 of 3', second: '2 of 3' },
        });

        await carousel.goTo('third');
        await carousel.expectCurrent('third');
        await carousel.goTo('second');
        expect(await carousel.currentIndex()).toBe(1);
        await expect(page.getByRole('tab', { name: 'Slide 2' })).toHaveAttribute(
            'aria-selected',
            'true',
        );
    });

    test('pauses and plays the rotation', async ({ page }) => {
        await page.setContent(PLAIN);
        const carousel = new Carousel(page.getByTestId('carousel'), {});

        expect(await carousel.isRotating()).toBe(true);
        await carousel.pause();
        expect(await carousel.isRotating()).toBe(false);
        await carousel.pause();
        await carousel.play();
        expect(await carousel.isRotating()).toBe(true);
    });

    test('reads the rotation the same way twice with a global pattern', async ({ page }) => {
        await page.setContent(PLAIN);
        const carousel = new Carousel(page.getByTestId('carousel'), { rotatingLabel: /stop/gi });

        expect(await carousel.isRotating()).toBe(true);
        expect(await carousel.isRotating()).toBe(true);
    });

    test('rotation throws a clear error when there is no rotation button', async ({ page }) => {
        await page.setContent(TABBED);
        const carousel = new Carousel(page.getByTestId('carousel'), {});

        await expect(carousel.pause()).rejects.toThrow(/no rotation button/);
    });

    test('accepts overrides, elements and unannotated nested resolvers', async ({ page }) => {
        await page.setContent(PLAIN);
        const carousel = new Carousel(page.getByTestId('carousel'), {
            next: (scope) => scope.locator('.next'),
            previous: 'Previous slide',
            rotation: (scope) => scope.locator('.rotation'),
            slides: { first: (scope) => scope.getByRole('group', { name: '1 of 3' }) },
            elements: {
                rotate: button((scope) => scope.locator('.rotation')),
                all: (scope) => scope.locator('[aria-roledescription="slide"]'),
            },
        });

        await carousel.next();
        expect(await carousel.currentIndex()).toBe(1);
        await carousel.elements.rotate.expectEnabled();
        await carousel.elements.all.expectCount(3);
        await expect(carousel.locators.firstSlide).toBeHidden();
    });

    test('rejects duplicate locator names', ({ page }) => {
        const root = page.locator('body');
        expect(() => new Carousel(root, { elements: { nextButton: root } })).toThrow(/nextButton/);
        expect(
            () =>
                new Carousel(root, {
                    slides: { a: 'A' },
                    elements: { aSlide: (scope) => scope.locator('b') },
                }),
        ).toThrow(/aSlide/);
    });

    test('types are enforced at compile time', ({ page }) => {
        const root = page.locator('body');
        // @ts-expect-error -- declared slides must be supplied
        const slides = new Carousel<{ slides: { a: string } }>(root, {});
        // @ts-expect-error -- declared elements must be supplied
        const elements = new Carousel<{ elements: { a: ElementDescriptor<Button> } }>(root, {});
        // @ts-expect-error -- a carousel built from its root alone has no named slides
        const unnamed = (): unknown => new Carousel(root).slide('a');
        expect(unnamed).toBeDefined();
        expect(slides).toBeDefined();
        expect(elements).toBeDefined();
    });
});

test.describe('carousel that renders late', () => {
    const lateHtml = `<div data-testid="late"></div><script>setTimeout(() => {
        document.querySelector('[data-testid="late"]').innerHTML =
            '<button aria-label="Stop slide rotation" onclick="this.setAttribute(&quot;aria-label&quot;, &quot;Start slide rotation&quot;)">x</button>';
    }, 300);</script>`;

    test('pause waits for the rotation button', async ({ page }) => {
        await page.setContent(lateHtml);
        const carousel = new Carousel(page.getByTestId('late'));

        await carousel.pause();
        expect(await carousel.isRotating()).toBe(false);
    });

    test('play waits for the rotation button', async ({ page }) => {
        await page.setContent(lateHtml);
        const carousel = new Carousel(page.getByTestId('late'));

        await carousel.play();
        expect(await carousel.isRotating()).toBe(true);
    });

    test('still explains a rotation button that never appears', async ({ page }) => {
        await page.setContent('<div data-testid="late"></div>');

        await expect(new Carousel(page.getByTestId('late')).pause()).rejects.toThrow(
            'no rotation button',
        );
    });
});
