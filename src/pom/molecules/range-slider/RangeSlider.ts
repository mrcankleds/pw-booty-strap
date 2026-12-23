import { expect, type Locator } from '@playwright/test';
import { Slider } from '../../atoms/form/index.ts';
import type { TElementInstances, TRoleElements } from '../../atoms/types.ts';
import { assertConfigured, BaseComponent, ItemMapBuilder, itemNamed } from '../../base/index.ts';
import type {
    TAssertionOptions,
    TConfigElements,
    TConfigItemName,
    TConfigItems,
    TInferableConfig,
} from '../../base/index.ts';
import type { IRangeSliderConfig, TRangeSliderLocators, TRangeSliderValues } from './types.ts';

/** Builds a range slider's `thumbs` map. */
const ITEMS = new ItemMapBuilder<IRangeSliderConfig, 'thumbs', Slider, 'Thumb'>({
    owner: 'RangeSlider',
    key: 'thumbs',
    role: 'slider',
    suffix: 'Thumb',
    create: (locator) => new Slider(locator),
});

/**
 * A multi-thumb slider, such as a price range, following the WAI-ARIA multi-thumb slider pattern.
 *
 * @remarks
 * Each thumb is an element with the `slider` role, resolved from `root` by accessible name: an
 * ARIA slider, or a native `<input type="range">`.
 * The thumbs constrain each other through `aria-valuemin` and `aria-valuemax`, so the order in
 * which values are applied matters. {@link RangeSlider.setRange} chooses an order that never asks
 * a thumb to pass another. A single slider needs no component; use {@link Slider} directly.
 *
 * @example
 * ```ts
 * const price = new RangeSlider(page.getByTestId('price'), {
 *     thumbs: { lower: 'Minimum price', upper: 'Maximum price' },
 *     elements: { output: (scope) => scope.locator('output') },
 * });
 * await price.setRange({ lower: 60, upper: 90 });
 * await price.expectValues({ lower: 60, upper: 90 });
 * ```
 *
 * @typeParam TConfig - The range slider configuration, inferred from the constructor argument.
 * @public
 */
export class RangeSlider<TConfig extends IRangeSliderConfig> extends BaseComponent<
    TRangeSliderLocators<TConfig>
> {
    /** Semantic sliders generated from the configured thumb map. */
    public readonly thumbs: TRoleElements<TConfigItems<TConfig, 'thumbs'>, Slider>;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;
    /** The configured thumb names, in declaration order. */
    private readonly names: readonly TConfigItemName<TConfig, 'thumbs'>[];

    /**
     * Creates a range slider from its container and a configuration.
     *
     * @param root - The locator for the element that contains the thumbs.
     * @param config - The thumbs and optional extra elements.
     * @throws If two entries expose the same locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, IRangeSliderConfig>);
    public constructor(
        root: Locator,
        config: TInferableConfig<IRangeSliderConfig, IRangeSliderConfig>,
    ) {
        const maps = ITEMS.build<TConfig>(root, config);
        super(root, maps.locators);
        this.thumbs = maps.items;
        this.elements = maps.elements;
        this.names = maps.names;
    }

    /**
     * Moves one thumb to a value with the keyboard.
     *
     * @param name - The configured thumb name.
     * @param value - The value to reach, within the thumb's current bounds.
     * @throws If the value is outside the thumb's current range or cannot be reached.
     */
    public async setValue(name: TConfigItemName<TConfig, 'thumbs'>, value: number): Promise<void> {
        await itemNamed('RangeSlider', this.thumbs, name).setValue(value);
    }

    /**
     * Moves several thumbs to values, in an order that never violates their bounds.
     *
     * @remarks
     * Thumbs that need to rise are moved first, highest current value first, so a thumb never has
     * to pass one that has not moved yet. Thumbs that need to fall follow, lowest current value
     * first. Thumbs that are not named, or already at their value, are left alone.
     *
     * @param values - The target value of each thumb to move.
     * @throws If a target is invalid for the thumb's bounds once earlier moves have been applied.
     */
    public async setRange(values: Partial<TRangeSliderValues<TConfig>>): Promise<void> {
        assertConfigured('RangeSlider', this.thumbs, Object.keys(values));
        const current = await this.values();
        const moves = this.names.flatMap((name) => {
            const target = values[name];
            return target === undefined || target === current[name]
                ? []
                : [{ name, target, from: current[name] }];
        });
        const rising = moves.filter((move) => move.target > move.from);
        const falling = moves.filter((move) => move.target < move.from);
        rising.sort((a, b) => b.from - a.from);
        falling.sort((a, b) => a.from - b.from);
        for (const move of [...rising, ...falling]) {
            await this.thumbs[move.name].setValue(move.target);
        }
    }

    /**
     * Reads the value of every thumb. Reads once and does not retry.
     *
     * @returns The value of each configured thumb, by name.
     * @throws If a thumb has no numeric value.
     */
    public async values(): Promise<TRangeSliderValues<TConfig>> {
        const read = await Promise.all(
            this.names.map(async (name) => [name, await this.thumbs[name].value()] as const),
        );
        // `Object.fromEntries` loses the key type; one entry was read for every configured name.
        return Object.fromEntries(read) as TRangeSliderValues<TConfig>;
    }

    /**
     * Asserts the value of the named thumbs, retrying each until it matches or times out.
     *
     * @param expected - The expected value of each thumb to check.
     * @param options - How long to retry each check.
     * @throws An assertion error if the range slider is missing or a value still differs at the
     * timeout.
     */
    public async expectValues(
        expected: Partial<TRangeSliderValues<TConfig>>,
        options?: TAssertionOptions,
    ): Promise<void> {
        assertConfigured('RangeSlider', this.thumbs, Object.keys(expected));
        await expect(this.root, 'RangeSlider is not on the page').toBeAttached(options);
        for (const name of this.names) {
            const value = expected[name];
            if (value !== undefined) {
                await this.thumbs[name].expectValueNow(value, options);
            }
        }
    }
}
