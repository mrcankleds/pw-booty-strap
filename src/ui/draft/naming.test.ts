import { describe, expect, test } from 'bun:test';
import { parsePagePattern } from '../page-pattern.ts';
import {
    classNameOf,
    fileNameOf,
    isClassName,
    matchingFileName,
    NameGiver,
    propertyName,
    pythonFileName,
} from './naming.ts';

describe('the name of a page object', () => {
    test.each([
        ['/', 'HomePage'],
        ['/login', 'LoginPage'],
        ['login', 'LoginPage'],
        ['./login/', 'LoginPage'],
        ['/sign-in?next=/basket', 'SignInPage'],
        ['/login.html', 'LoginPage'],
        ['/shop/account/order-history', 'AccountOrderHistoryPage'],
        ['/orders/17', 'OrdersPage'],
        ['/orders/6f1c2a34-90ab-4cde-8f01-23456789abcd/edit', 'OrdersEditPage'],
        ['/#/settings?tab=1', 'SettingsPage'],
        ['https://shop.example.com/checkout', 'CheckoutPage'],
        ['/landing-page', 'LandingPage'],
        ['/caf%C3%A9', 'CafePage'],
        ['/sale%zz', 'SaleZzPage'],
    ])('%s is %s', (address, name) => {
        expect(classNameOf(address)).toBe(name);
    });

    test.each(['/17', '/2026-report', '/%E6%A4%9C'])('%s needs one from the user', (address) => {
        expect(classNameOf(address)).toBeUndefined();
    });

    test('starts with a capital letter', () => {
        expect(isClassName('LoginPage')).toBe(true);
        for (const name of ['', 'loginPage', 'Login Page', '../LoginPage', 'Login.Page']) {
            expect(isClassName(name)).toBe(false);
        }
    });
});

test('the file is named like the others', () => {
    expect(fileNameOf('LoginPage', ['index.ts', 'HomePage.ts'], '.ts')).toBe('LoginPage.ts');
    expect(fileNameOf('LoginPage', [], '.js')).toBe('LoginPage.js');
    expect(fileNameOf('SignInPage', ['example.page.ts'], '.ts')).toBe('sign-in.page.ts');
    expect(fileNameOf('Page', ['example.page.ts'], '.ts')).toBe('page.page.ts');
});

test.each([
    ['Sign in', 'signIn'],
    ['PIN', 'pin'],
    ['Subscribe to our weekly newsletter', 'subscribeToOurWeekly'],
    ['Prénom', 'prenom'],
    ["Don't show again", 'dontShowAgain'],
    ['検索', '検索'],
    ['»', ''],
])('the property for "%s" is "%s"', (text, name) => {
    expect(propertyName(text)).toBe(name);
});

test('sections have the usual names, and never one that every page has', () => {
    const names = new NameGiver();
    const areas = [
        { role: 'banner' },
        { role: 'main', name: 'Shop' },
        { role: 'navigation' },
        { role: 'navigation', name: 'Main' },
        { role: 'navigation', name: 'Site nav' },
        { role: 'region', name: 'Basket' },
        { role: 'form', name: 'Basket' },
        { role: 'dialog', name: 'API' },
        { role: 'region', name: 'Constructor' },
        { role: 'region', name: 'Path' },
        { role: 'complementary' },
        { role: 'contentinfo' },
        { role: 'alertdialog' },
        { role: 'dialog' },
    ];

    expect(areas.map((area) => names.section(area))).toEqual([
        'header',
        'main',
        'navigation',
        'mainNavigation',
        'siteNav',
        'basket',
        'basketForm',
        'apiDialog',
        'constructorRegion',
        'pathRegion',
        'sidebar',
        'footer',
        'dialog',
        'dialogSection',
    ]);
});

test('parts of one section have different names', () => {
    const parts = [
        { role: 'heading', level: 1 },
        { role: 'heading', name: 'Email' },
        { role: 'textbox', name: 'Email' },
        { role: 'link', name: 'Email' },
        { role: 'link', name: 'email!' },
        { role: 'link', name: 'EMAIL' },
        { role: 'table' },
        { role: 'menuitem', name: 'Email' },
    ];

    expect(new NameGiver().parts(parts)).toEqual([
        'title',
        'emailHeading',
        'email',
        'emailLink',
        'emailLink2',
        'emailLink3',
        'table',
        'emailMenuItem',
    ]);
    expect(new NameGiver().items(['Price', 'price', '»'])).toEqual(['price', 'item', 'item2']);
});

test.each([
    ['LoginPage', 'pages/*.page.ts', 'login.page.ts'],
    ['SignInPage', 'pages/*.page.js', 'sign-in.page.js'],
    ['LoginPage', 'pages/*Page.ts', 'LoginPage.ts'],
    ['LoginPage', 'pages/*.ts', 'LoginPage.ts'],
    ['LoginPage', 'pages/page-*.ts', 'page-login.ts'],
])('%s is found by %s as %s', (className, text, name) => {
    const pattern = parsePagePattern(text);
    expect(pattern && matchingFileName(className, pattern)).toBe(name);
});

test.each([
    ['LoginPage', 'login_page.py'],
    ['SignInPage', 'sign_in_page.py'],
    ['Help', 'help_page.py'],
    ['Page', 'page.py'],
])('names the file of %s in Python', (className, name) => {
    expect(pythonFileName(className)).toBe(name);
});
