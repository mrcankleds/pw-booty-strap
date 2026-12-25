import { expect, test } from '@playwright/test';
import { type Button, button, type ElementDescriptor } from '../../../src/pom/atoms/index.ts';
import { Stepper } from '../../../src/pom/organisms/stepper/index.ts';

const SCRIPT = `
<script>
  const root = document.querySelector('[data-testid="stepper"]');
  const steps = [...root.querySelectorAll('li')];
  let index = 0;
  function show(next) {
    index = Math.max(0, Math.min(steps.length - 1, next));
    steps.forEach((step, i) => {
      const marked = step.querySelector('a') ?? step;
      if (i === index) marked.setAttribute('aria-current', 'step');
      else marked.removeAttribute('aria-current');
      step.classList.toggle('done', i < index);
    });
    root.querySelector('.back').disabled = index === 0;
    root.querySelector('.next').hidden = index === steps.length - 1;
    root.querySelector('.finish').hidden = index !== steps.length - 1;
  }
  root.querySelector('.back').onclick = () => show(index - 1);
  root.querySelector('.next').onclick = () => show(index + 1);
  root.querySelector('.finish').onclick = () => { root.dataset.done = 'yes'; };
  steps.forEach((step, i) => {
    const link = step.querySelector('a');
    if (link) link.onclick = (event) => { event.preventDefault(); show(i); };
  });
  show(0);
</script>`;

const BUTTONS = `
  <button class="back">Back</button>
  <button class="next">Next</button>
  <button class="finish">Finish</button>`;

const PLAIN = `
<div data-testid="stepper">
  <ol>
    <li><span>Account</span></li>
    <li><span>Shipping</span></li>
    <li><span>Payment</span></li>
  </ol>${BUTTONS}
</div>${SCRIPT}`;

const LINKED = `
<div data-testid="stepper">
  <ol class="steps">
    <li><a href="#account">Account</a></li>
    <li><a href="#shipping">Shipping</a></li>
    <li><a href="#payment">Payment</a></li>
  </ol>
  <button class="back" aria-label="Previous step">Back</button>
  <button class="next" aria-label="Continue">Next</button>
  <button class="finish" aria-label="Complete">Finish</button>
</div>${SCRIPT}`;

const STEPS = { account: 'Account', shipping: 'Shipping', payment: 'Payment' };

test.describe('stepper component', () => {
    test('moves through the steps and finishes', async ({ page }) => {
        await page.setContent(PLAIN);
        const stepper = new Stepper(page.getByTestId('stepper'), { steps: STEPS });

        await stepper.expectStepCount(3);
        await stepper.expectCurrent('account');
        expect(await stepper.currentStep()).toBe('account');
        await stepper.next();
        await stepper.expectCurrent('shipping');
        await stepper.next();
        await stepper.expectCurrent('payment');
        await stepper.previous();
        await stepper.expectCurrent('shipping');
        await stepper.next();
        await stepper.finish();
        await expect(page.getByTestId('stepper')).toHaveAttribute('data-done', 'yes');
        await expect(stepper.locators.accountStep).toBeVisible();
        await stepper.step('payment').expectVisible();
    });

    test('treats earlier steps as completed by default', async ({ page }) => {
        await page.setContent(PLAIN);
        const stepper = new Stepper(page.getByTestId('stepper'), { steps: STEPS });

        expect(await stepper.isCompleted('account')).toBe(false);
        await stepper.next();
        await stepper.next();
        await stepper.expectCompleted('account');
        await stepper.expectCompleted('shipping');
        expect(await stepper.isCompleted('payment')).toBe(false);
    });

    test('accepts regular-expression names for steps and controls', async ({ page }) => {
        await page.setContent(LINKED);
        const stepper = new Stepper(page.getByTestId('stepper'), {
            steps: { account: /^Acc/, shipping: /^Ship/ },
            next: /continue/i,
            previous: /previous/i,
        });

        await stepper.next();
        await stepper.expectCurrent('shipping', { timeout: 1000 });
        await stepper.expectCompleted('account', { timeout: 1000 });
        await stepper.previous({ timeout: 1000 });
        await stepper.expectCurrent('account');
    });

    test('fails assertions that could pass when the stepper is missing', async ({ page }) => {
        await page.setContent('<p>No steps here</p>');
        const stepper = new Stepper(page.getByTestId('stepper'), {
            steps: STEPS,
            completed: async (step) => (await step.count()) === 0,
        });

        await expect(stepper.expectStepCount(0, { timeout: 200 })).rejects.toThrow(
            'Stepper is not on the page',
        );
        await expect(stepper.expectCompleted('account', { timeout: 200 })).rejects.toThrow(
            'Stepper is not on the page',
        );
    });

    test('uses a custom completed predicate', async ({ page }) => {
        await page.setContent(PLAIN);
        const stepper = new Stepper(page.getByTestId('stepper'), {
            steps: STEPS,
            completed: async (step) => ((await step.getAttribute('class')) ?? '').includes('done'),
        });

        await stepper.next();
        await stepper.expectCompleted('account');
        expect(await stepper.isCompleted('shipping')).toBe(false);
    });

    test('goTo clicks a linked step, and the current marker may sit on the link', async ({
        page,
    }) => {
        await page.setContent(LINKED);
        const stepper = new Stepper(page.getByTestId('stepper'), {
            steps: STEPS,
            list: (scope) => scope.locator('.steps'),
            previous: 'Previous step',
            next: 'Continue',
            finish: 'Complete',
        });

        await stepper.goTo('payment');
        await stepper.expectCurrent('payment');
        await stepper.expectCompleted('shipping');
        await stepper.previous();
        await stepper.expectCurrent('shipping');
        await stepper.next();
        await stepper.finish();
        await expect(page.getByTestId('stepper')).toHaveAttribute('data-done', 'yes');
    });

    test('accepts elements and unannotated nested resolvers', async ({ page }) => {
        await page.setContent(PLAIN);
        const stepper = new Stepper(page.getByTestId('stepper'), {
            steps: {
                account: (scope) => scope.getByRole('listitem').first(),
                shipping: 'Shipping',
            },
            elements: {
                restart: button((scope) => scope.locator('.back')),
                all: (scope) => scope.locator('li').first(),
            },
        });

        await stepper.expectCurrent('account');
        await stepper.elements.restart.expectDisabled();
        await stepper.elements.all.expectVisible();
        await expect(stepper.locators.restart).toBeVisible();
    });

    test('goTo on a non-interactive stepper leaves the current step unchanged', async ({
        page,
    }) => {
        await page.setContent(PLAIN);
        const stepper = new Stepper(page.getByTestId('stepper'), { steps: STEPS });

        await stepper.goTo('payment');
        await stepper.expectCurrent('account');
    });

    test('rejects duplicate names', ({ page }) => {
        const root = page.locator('body');
        expect(
            () => new Stepper(root, { steps: { a: 'A' }, elements: { nextButton: root } }),
        ).toThrow(/nextButton/);
        expect(
            () =>
                new Stepper(root, {
                    steps: { a: 'A' },
                    elements: { aStep: (scope) => scope.locator('b') },
                }),
        ).toThrow(/aStep/);
    });

    test('types are enforced at compile time', ({ page }) => {
        const root = page.locator('body');
        // @ts-expect-error -- steps are required
        const noSteps = (): unknown => new Stepper(root, {});
        interface IDeclared {
            steps: { a: string };
            elements: { b: ElementDescriptor<Button> };
        }
        // @ts-expect-error -- declared elements must be supplied
        const elements = new Stepper<IDeclared>(root, { steps: { a: 'A' } });
        const stepper = new Stepper(root, { steps: { a: 'A' } });
        // @ts-expect-error -- b was not configured
        const unknownStep = (): unknown => stepper.step('b');
        expect(unknownStep).toThrow('Stepper has no item "b". Configured: "a".');
        expect([noSteps, elements]).toBeDefined();
    });
});

test.describe('stepper waiting and scoping', () => {
    test('goTo looks for named steps inside the configured list', async ({ page }) => {
        await page.setContent(`<div data-testid="stepper"><ol class="steps"><li><a href="#" onclick="this.setAttribute('aria-current', 'step'); return false">Payment</a></li></ol>
            <ul><li>Payment</li></ul></div>`);
        const stepper = new Stepper(page.getByTestId('stepper'), {
            steps: { payment: 'Payment' },
            list: (root) => root.locator('.steps'),
        });

        await stepper.goTo('payment');
        await stepper.expectCurrent('payment');
    });

    test('next and previous wait for the current step to change', async ({ page }) => {
        await page.setContent(`<div data-testid="stepper"><ol><li aria-current="step">A</li><li>B</li></ol>
            <button>Next</button><button>Back</button></div>
            <script>document.querySelectorAll('button').forEach((button) => button.onclick = () => setTimeout(() => {
                document.querySelectorAll('li').forEach((li) => li.toggleAttribute('data-x'));
                const [a, b] = document.querySelectorAll('li');
                const [from, to] = a.hasAttribute('aria-current') ? [a, b] : [b, a];
                from.removeAttribute('aria-current');
                to.setAttribute('aria-current', 'step');
            }, 300));</script>`);
        const stepper = new Stepper(page.getByTestId('stepper'), { steps: { a: 'A', b: 'B' } });

        await stepper.next();
        expect(await stepper.currentStep()).toBe('b');
        await stepper.previous();
        expect(await stepper.currentStep()).toBe('a');
    });

    test('next is not fooled by a mark that goes away and returns to the same step', async ({
        page,
    }) => {
        await page.setContent(`<div data-testid="stepper"><ol><li aria-current="step">A</li><li>B</li></ol>
            <button>Next</button></div>
            <script>
                const [a, b] = document.querySelectorAll('li');
                const mark = (step) => step.setAttribute('aria-current', 'step');
                document.querySelector('button').onclick = () => {
                    a.removeAttribute('aria-current');
                    setTimeout(() => mark(a), 50);
                    setTimeout(() => { a.removeAttribute('aria-current'); mark(b); }, 250);
                };
            </script>`);
        const stepper = new Stepper(page.getByTestId('stepper'), { steps: { a: 'A', b: 'B' } });

        await stepper.next();
        expect(await stepper.currentStep()).toBe('b');
    });

    test('next accepts that no step is marked after the last one', async ({ page }) => {
        await page.setContent(`<div data-testid="stepper"><ol><li aria-current="step">A</li></ol>
            <button onclick="document.querySelector('li').removeAttribute('aria-current')">Next</button></div>`);
        const stepper = new Stepper(page.getByTestId('stepper'), { steps: { a: 'A' } });

        await stepper.next();
        expect(await stepper.currentStep()).toBeUndefined();
    });

    test('next only clicks when no step is marked', async ({ page }) => {
        await page.setContent(
            `<div data-testid="stepper"><ol><li>A</li></ol><button>Next</button></div>`,
        );
        const stepper = new Stepper(page.getByTestId('stepper'), { steps: { a: 'A' } });

        await expect(stepper.next()).resolves.toBeUndefined();
    });

    test('next says to click the button itself when the step does not move', async ({ page }) => {
        await page.setContent(
            `<div data-testid="stepper"><ol><li aria-current="step">A</li></ol><button>Next</button></div>`,
        );
        const stepper = new Stepper(page.getByTestId('stepper'), { steps: { a: 'A' } });

        await expect(stepper.next()).rejects.toThrow('nextButton.click()');
    });
});
