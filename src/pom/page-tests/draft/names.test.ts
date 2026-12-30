import { expect, test } from 'bun:test';
import { stableName } from './names.ts';

test.each([
    'Sign in',
    'Terms & Conditions',
    'Sign in with OAuth2',
    'Prénom',
    '検索',
    'Holanda',
    'Hallowed',
])('keeps the label "%s"', (name) => {
    expect(stableName(name, false)).toEqual({ name });
});

test.each([
    ['Basket (0)', 'Basket'],
    ['Basket (99+)', 'Basket'],
    ['Inbox [3]', 'Inbox'],
    ['Messages 14', 'Messages'],
    ['Notifications: 2', 'Notifications'],
    ['السلة (٣)', 'السلة'],
    ['カート（3）', 'カート'],
])('keeps the start of "%s", because the number changes', (name, start) => {
    expect(stableName(name, false)).toEqual({ name: start, piece: 'start' });
});

test.each([
    ['\uF015 Dashboard \uE802', 'Dashboard'],
    ['\uF0E0 Inbox 14', 'Inbox'],
    ['Overview\u200B', 'Overview'],
])('finds %j by the text that can be seen', (name, seen) => {
    expect(stableName(name, false)).toEqual({ name: seen, piece: 'part' });
});

test.each([
    'sam@example.com',
    'Email sam@example.com',
    '+44 20 7946 0000',
    'Account 12345678',
    'Pay £4.95',
    'Pay 5 USD today',
    'Save 20%',
    '12 May 2026',
    '3 days ago',
    'Hello, Sam',
    'Welcome back Sam',
    'Signed in as Sam',
    'Sam Smith Sam Smith',
    '\uF007 Sam Smith Sam Smith',
    '\uF007',
    "Sam's account",
    'Sam’s account',
    'Bonjour Zoé',
    'Bienvenue, Zoé',
    '¡Hola, Sam!',
    'Willkommen Sam',
    'مرحبا سامي',
    '田中様',
    '田中 さん',
    '3日前',
    '٣ أيام',
    '14',
    '»',
    '',
    'A long text that nobody would use as the label of a control on a page',
])('leaves out "%s"', (name) => {
    expect(stableName(name, false)).toBeUndefined();
});

test('a number belongs to the label of a field, but a detail never does', () => {
    expect(stableName('Address line 2', true)).toEqual({ name: 'Address line 2' });
    expect(stableName('Card ending 4111 1111', true)).toBeUndefined();
    expect(stableName('Code for sam@example.com', true)).toBeUndefined();
});
