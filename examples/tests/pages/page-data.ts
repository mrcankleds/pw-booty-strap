// What the generated UI tests cannot know about your pages. It is written once, and is yours to edit.
// Changes count at once. Run `pw-booty-strap generate-ui` again after adding a page object or changing its API.

import type { TPageData } from 'pw-booty-strap/pom';
import type { test } from '../fixtures.js';
import { TAGS } from '../tags.js';
import type * as pages from './index.js';

/**
 * Settings for each page object, all optional: which parts are hidden at first, who opens the page,
 * where its data comes from, which tests to skip, and more. Your editor lists every setting with what it
 * does, and completes the names of pages and parts. They are also in the guide:
 * https://mrcankleds.github.io/pw-booty-strap/docs/generated-ui-tests#your-settings
 */
export const PAGE_DATA: TPageData<typeof pages, typeof test> = {
    CataloguePage: {
        hiddenAtFirst: ['catalogue.noMatches', 'catalogue.loadError', 'basket'],
        whenApiFails: 'catalogue.loadError',
        whenEmpty: 'catalogue.noMatches',
    },
    CheckoutPage: {
        // Runs its generated tests together with your own of the same area.
        tags: [TAGS.checkout],
        hiddenAtFirst: ['confirmation'],
        // The shop sends everybody else to its login page, and a generated test checks that.
        needsSignIn: true,
        // Sends the form while it is empty, to see that it says what is missing.
        form: { submit: 'form.placeOrder', required: ['form.postcode'] },
    },
    CourierLoginPage: {
        form: { submit: 'form.submit', required: ['form.courier', 'form.pin'] },
    },
    LoginPage: {
        hiddenAtFirst: ['form.error'],
        form: { submit: 'form.submit', required: ['form.email', 'form.password'] },
    },
    // Couriers have their own site, which sends everybody else to its login page.
    ParcelsPage: {
        identity: { ui: 'courier' },
        needsSignIn: true,
        hiddenAtFirst: ['messages.loadError', 'messages.noParcels'],
        whenApiFails: 'messages.loadError',
        whenEmpty: 'messages.noParcels',
        // A parcel has no name to look for, so say how a person would find it.
        findRecord: (page, { orderId }) => page.parcel(orderId),
    },
};
