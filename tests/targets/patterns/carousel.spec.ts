import { Carousel, definePage } from '../../../src/pom/index.ts';
import { apgPath } from '../harness/aria.ts';
import { expect, test } from '../harness/fixtures.ts';

/** APG carousel with previous/next buttons: six slides about television shows. */
class CarouselPage extends definePage({
    path: apgPath('carousel', 'carousel-1-prev-next'),
    sections: {
        shows: (root) =>
            new Carousel(root.getByRole('region', { name: 'Highlighted television shows' }), {
                slides: { first: '1 of 6', second: '2 of 6', last: '6 of 6' },
            }),
    },
}) {}

test.describe('APG carousel', () => {
    test('counts its slides and goes to the first', async ({ web }) => {
        const { shows } = await web.open(CarouselPage);
        await shows.pause();
        // The example advances once as it initialises, so it begins on slide 2; go to slide 1.
        await shows.goTo('first');

        await shows.expectSlideCount(6);
        await shows.expectCurrent('first');
        expect(await shows.currentIndex()).toBe(0);
    });

    test('moves to the next and previous slides', async ({ web }) => {
        const { shows } = await web.open(CarouselPage);
        await shows.pause();
        await shows.goTo('first');

        await shows.next();
        await shows.expectCurrent('second');
        await shows.previous();
        await shows.expectCurrent('first');
    });

    test('wraps around from the first slide to the last', async ({ web }) => {
        const { shows } = await web.open(CarouselPage);
        await shows.pause();
        await shows.goTo('first');

        await shows.previous();
        await shows.expectCurrent('last');
        expect(await shows.currentIndex()).toBe(5);
    });

    test('goes to a named slide and shows its content', async ({ web }) => {
        const { shows } = await web.open(CarouselPage);
        await shows.pause();

        await shows.goTo('last');
        await expect(shows.slide('last').locator).toBeVisible();
        await expect(shows.slide('first').locator).toBeHidden();
    });

    test('pauses and resumes the automatic rotation', async ({ web }) => {
        const { shows } = await web.open(CarouselPage);

        await shows.pause();
        expect(await shows.isRotating()).toBe(false);
        await shows.play();
        expect(await shows.isRotating()).toBe(true);
    });
});
