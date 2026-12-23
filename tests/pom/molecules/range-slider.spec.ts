import { expect, test, type Locator } from '@playwright/test';
import { RangeSlider } from '../../../src/pom/molecules/range-slider/index.ts';

/** Builds an APG multi-thumb slider whose thumbs constrain each other's min and max. */
function html(): string {
    return `
<section data-testid="price">
  <span id="label">Price</span>
  <div role="slider" id="lower" tabindex="0" aria-label="Minimum price" aria-valuemin="0" aria-valuemax="15" aria-valuenow="5"></div>
  <div role="slider" id="upper" tabindex="0" aria-label="Maximum price" aria-valuemin="5" aria-valuemax="20" aria-valuenow="15"></div>
  <output>5 to 15</output>
</section>
<script>
  const lower = document.getElementById('lower');
  const upper = document.getElementById('upper');
  const output = document.querySelector('output');
  function sync() {
    lower.setAttribute('aria-valuemax', upper.getAttribute('aria-valuenow'));
    upper.setAttribute('aria-valuemin', lower.getAttribute('aria-valuenow'));
    output.textContent = lower.getAttribute('aria-valuenow') + ' to ' + upper.getAttribute('aria-valuenow');
  }
  for (const thumb of [lower, upper]) {
    thumb.addEventListener('keydown', (e) => {
      const now = Number(thumb.getAttribute('aria-valuenow'));
      const min = Number(thumb.getAttribute('aria-valuemin'));
      const max = Number(thumb.getAttribute('aria-valuemax'));
      let next;
      if (e.key === 'ArrowRight') next = now + 1;
      else if (e.key === 'ArrowLeft') next = now - 1;
      else if (e.key === 'Home') next = min;
      else if (e.key === 'End') next = max;
      else return;
      e.preventDefault();
      thumb.setAttribute('aria-valuenow', String(Math.min(max, Math.max(min, next))));
      sync();
    });
  }
</script>`;
}

function create(root: Locator): RangeSlider<{
    thumbs: { lower: string; upper: string };
    elements: { output: (scope: Locator) => Locator };
}> {
    return new RangeSlider(root, {
        thumbs: { lower: 'Minimum price', upper: 'Maximum price' },
        elements: { output: (scope) => scope.locator('output') },
    });
}

test.describe('range slider component', () => {
    test('reads values, exposes thumbs, locators and elements', async ({ page }) => {
        await page.setContent(html());
        const slider = create(page.getByTestId('price'));

        expect(await slider.values()).toEqual({ lower: 5, upper: 15 });
        await slider.expectValues({ lower: 5, upper: 15 });
        expect(await slider.thumbs.upper.min()).toBe(5);
        await expect(slider.locators.lowerThumb).toHaveAttribute('aria-valuenow', '5');
        await slider.elements.output.expectText('5 to 15');
        await expect(slider.locators.output).toHaveText('5 to 15');
    });

    test('moves one thumb within its bounds', async ({ page }) => {
        await page.setContent(html());
        const slider = create(page.getByTestId('price'));

        await slider.setValue('lower', 9);
        await slider.expectValues({ lower: 9 });
        await slider.elements.output.expectText('9 to 15');
        await expect(slider.setValue('lower', 16)).rejects.toThrow(/range is 0 to 15/);
    });

    test('moves thumbs past each other upwards, upper thumb first', async ({ page }) => {
        await page.setContent(html());
        const slider = create(page.getByTestId('price'));

        await slider.setRange({ lower: 17, upper: 19 });
        await slider.expectValues({ lower: 17, upper: 19 });
        expect(await slider.values()).toEqual({ lower: 17, upper: 19 });
    });

    test('moves thumbs past each other downwards, lower thumb first', async ({ page }) => {
        await page.setContent(html());
        const slider = create(page.getByTestId('price'));

        await slider.setRange({ lower: 1, upper: 3 });
        await slider.expectValues({ lower: 1, upper: 3 });
        await slider.elements.output.expectText('1 to 3');
    });

    test('leaves unnamed and unchanged thumbs alone', async ({ page }) => {
        await page.setContent(html());
        const slider = create(page.getByTestId('price'));

        await slider.setRange({ upper: 12, lower: 5 });
        await slider.expectValues({ lower: 5, upper: 12 });
    });
});

/** Two native range inputs that stop each other from crossing. */
const NATIVE_HTML = `<section data-testid="price">
    <input type="range" id="lower" aria-label="Minimum price" min="0" max="20" value="5" />
    <input type="range" id="upper" aria-label="Maximum price" min="0" max="20" value="15" />
</section>
<script>
    const lower = document.getElementById('lower');
    const upper = document.getElementById('upper');
    lower.addEventListener('input', () => {
        if (Number(lower.value) > Number(upper.value)) lower.value = upper.value;
    });
    upper.addEventListener('input', () => {
        if (Number(upper.value) < Number(lower.value)) upper.value = lower.value;
    });
</script>`;

test.describe('range slider with native range inputs', () => {
    test('reads and moves native thumbs named by pattern or resolver', async ({ page }) => {
        await page.setContent(NATIVE_HTML);
        const slider = new RangeSlider(page.getByTestId('price'), {
            thumbs: { lower: /^minimum/iu, upper: (scope) => scope.locator('#upper') },
        });

        expect(await slider.values()).toEqual({ lower: 5, upper: 15 });
        await slider.setRange({ lower: 17, upper: 19 });
        await slider.expectValues({ lower: 17, upper: 19 });
        await slider.setRange({ lower: 0, upper: 3 });
        await slider.expectValues({ lower: 0, upper: 3 });
        await expect(slider.expectValues({ lower: 1 }, { timeout: 200 })).rejects.toThrow();
    });

    test('fails when the range slider is not on the page', async ({ page }) => {
        await page.setContent(NATIVE_HTML);
        const slider = new RangeSlider(page.getByTestId('missing'), {
            thumbs: { lower: 'Minimum price' },
        });

        await expect(slider.expectValues({}, { timeout: 200 })).rejects.toThrow(
            /RangeSlider is not on the page/u,
        );
    });
});

test.describe('range slider typing', () => {
    test('infers unannotated nested resolvers', async ({ page }) => {
        await page.setContent(html());
        const slider = new RangeSlider(page.getByTestId('price'), {
            thumbs: { lower: (scope) => scope.locator('#lower') },
            elements: { output: (scope) => scope.locator('output') },
        });

        await slider.elements.output.expectText('5 to 15');
        expect(await slider.thumbs.lower.value()).toBe(5);
    });
});

export type TTypedThumbLocator = RangeSlider<{
    thumbs: { lower: string };
}>['locators']['lowerThumb'];

// @ts-expect-error upper was not configured
export type TUnavailableThumb = RangeSlider<{ thumbs: { lower: string } }>['thumbs']['upper'];
type TLowerOnlyLocators = RangeSlider<{ thumbs: { lower: string } }>['locators'];
// @ts-expect-error upper was not configured
export type TUnavailableThumbLocator = TLowerOnlyLocators['upperThumb'];
export function missingThumbs(root: Locator): unknown {
    // @ts-expect-error thumbs is required
    return new RangeSlider(root, {});
}
export function missingElements(root: Locator): unknown {
    // @ts-expect-error elements is required when the type declares them
    return new RangeSlider<{ thumbs: { lower: string }; elements: { out: string } }>(root, {
        thumbs: { lower: 'Lower' },
    });
}
