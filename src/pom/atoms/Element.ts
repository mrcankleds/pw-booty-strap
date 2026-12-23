import { BaseLocator } from '../BaseLocator.ts';

/**
 * A semantic wrapper for one element inside a component.
 *
 * @remarks
 * Extend this class when a project has a reusable control or content element that needs behaviour
 * beyond the common actions and assertions provided by {@link BaseLocator}.
 *
 * @example
 * ```ts
 * import { Element } from 'pw-booty-strap/pom';
 *
 * class PriceTag extends Element {
 *     public async expectPrice(price: string): Promise<void> {
 *         await this.expectText(price);
 *     }
 * }
 *
 * await new PriceTag(page.locator('.price')).expectPrice('£9');
 * ```
 *
 * @public
 */
export class Element extends BaseLocator {}
