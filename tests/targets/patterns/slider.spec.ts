import { definePage, slider } from '../../../src/pom/index.ts';
import { apgPath } from '../harness/aria.ts';
import { expect, test } from '../harness/fixtures.ts';

/** APG slider (rating): a 0 to 10 satisfaction slider. */
class SliderPage extends definePage({
    path: apgPath('slider', 'slider-rating'),
    sections: {
        survey: { rating: slider('Rate your satisfaction with the service you received') },
    },
}) {}

test.describe('APG slider', () => {
    test('reads its range and value', async ({ web }) => {
        const { rating } = (await web.open(SliderPage)).survey;

        expect(await rating.min()).toBe(0);
        expect(await rating.max()).toBe(10);
        await rating.expectValueNow(0);
        await rating.expectValueText(/Choose a rating from/u);
    });

    test('steps with the keyboard', async ({ web }) => {
        const { rating } = (await web.open(SliderPage)).survey;

        await rating.increment(3);
        await rating.expectValueNow(3);
        await rating.decrement();
        await rating.expectValueNow(2);
        await rating.toMaximum();
        await rating.expectValueNow(10);
        // The page clamps its lowest selectable rating to 1, although aria-valuemin is 0.
        await rating.toMinimum();
        await rating.expectValueNow(1);
    });

    test('sets an exact value', async ({ web }) => {
        const { rating } = (await web.open(SliderPage)).survey;

        await rating.setValue(7);
        await rating.expectValueNow(7);
        expect(await rating.value()).toBe(7);
    });
});
