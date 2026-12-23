import type { ITarget } from './manifest.ts';

/** Whole pages that other people wrote, and the scripts that they load from a CDN. */
export const SITE_TARGETS = {
    adminlte: {
        name: 'adminlte',
        host: 'github',
        source: 'ColorlibHQ/AdminLTE',
        revision: '3bd60e3e60d574f7fa1f9eac419931921230d0b0',
        licence: 'MIT',
        licencePath: 'LICENSE',
        files: [
            {
                path: 'LICENSE',
                sha256: '9e8b0d4e7ce8c13e67a2373d5094910c263fd95b1e49bdf45dc2a9813be5996b',
            },
            {
                path: 'dist/examples/login.html',
                sha256: '37ad59e8baefe594bbfd1548384bd34c4cbf416c80796fb33fb8bfef0bd8447a',
            },
            {
                path: 'dist/mailbox/inbox.html',
                sha256: '5c837db27d05cd613cf6ef6d3824b16e00ed3ae2ed663d53c853b97ebd58ddd0',
            },
            {
                path: 'dist/tables/data.html',
                sha256: '94d292984ed4ede809c824d970820ae65f6614fb414e4a2b7e9c6537376b183c',
            },
            {
                path: 'dist/css/adminlte.css',
                sha256: '1b0f192a7f2d1fe6daa4553de1392721a2cfaf5c4ac0bb982db0573ad507e427',
            },
            {
                path: 'dist/js/adminlte.js',
                sha256: '4a2a9679b677e2f142d5ed3908d1d1915312bd174951702feb56df6be9292d44',
            },
        ],
    },
    bootstrap: {
        name: 'bootstrap',
        host: 'npm',
        source: 'bootstrap',
        revision: '5.3.9',
        licence: 'MIT',
        licencePath: 'LICENSE',
        files: [
            {
                path: 'LICENSE',
                sha256: 'bc0cd18d94c028f1c0b62ec9fdaddcb9921c1e07c29cf52dc7df8cca9daf2488',
            },
            {
                path: 'dist/js/bootstrap.min.js',
                sha256: 'aecf7c4f6420b9362bcac4b723f20b617835b9f2dc5b07b1e95a63000e2ceb6c',
            },
        ],
    },
    popper: {
        name: 'popper',
        host: 'npm',
        source: '@popperjs/core',
        revision: '2.11.8',
        licence: 'MIT',
        licencePath: 'LICENSE.md',
        files: [
            {
                path: 'LICENSE.md',
                sha256: 'bf67e2c9b7974543bb18ced3a0b37f53729aaff953b442dd89a3adaf90fd93e8',
            },
            {
                path: 'dist/umd/popper.min.js',
                sha256: 'c212f4b505a86352aed62b24a8f16f999f821ecbe6456c7f3c8a04bc87968782',
            },
        ],
    },
    overlayScrollbars: {
        name: 'overlayscrollbars',
        host: 'npm',
        source: 'overlayscrollbars',
        revision: '2.17.1',
        licence: 'MIT',
        licencePath: 'package.json',
        files: [
            {
                path: 'package.json',
                sha256: '8fa4f84bbe1064a5d1e453d30cd4f8f78441e206bb1cca527ccccfb5c60b49de',
            },
            {
                path: 'browser/overlayscrollbars.browser.es6.min.js',
                sha256: '43f7c18224235e7567da01c72ecb959ff44c9b0d7df369d0ff5c52d8c761a602',
            },
        ],
    },
    tabulator: {
        name: 'tabulator',
        host: 'npm',
        source: 'tabulator-tables',
        revision: '6.7.1',
        licence: 'MIT',
        licencePath: 'LICENSE',
        files: [
            {
                path: 'LICENSE',
                sha256: '191a2ee554684e1064c897b432f0e1bc6dfa714ca045d3f6ea2cf692cbd398b7',
            },
            {
                path: 'dist/js/tabulator.min.js',
                sha256: '4e218e8d309e9b704089e7808f5484f5257ea645ba4e4808c0ae13969500d55c',
            },
            {
                path: 'dist/css/tabulator_bootstrap5.min.css',
                sha256: 'f1fe11a28e4f1a1ecd690b3ed32d8665534a7970b1c6a37d97a6dccc5537c437',
            },
        ],
    },
    selenium: {
        name: 'selenium',
        host: 'github',
        source: 'SeleniumHQ/selenium',
        revision: 'e94ca22b45c51f641c1cf2f687aa95a3952f89bc',
        licence: 'Apache-2.0',
        licencePath: 'LICENSE',
        files: [
            {
                path: 'LICENSE',
                sha256: '307012b4481479a56605420e81db14686a0274d246d06d224c363ee09297d330',
            },
            {
                path: 'common/src/web/formPage.html',
                sha256: '78d336d9cd11bed99c3352b50057861db559973930a1c288b37274ac37847bde',
            },
            {
                path: 'common/src/web/iframes.html',
                sha256: '8dffebda299b4e8e8a1de3ad58879757dc1678c9ff430f758c83dfd0107bdf21',
            },
            {
                path: 'common/src/web/web-form.html',
                sha256: 'fbf64bd0731a21f7e77abfde1b3bfc01377215783952facaccc8ed5eb105c6c3',
            },
            {
                path: 'common/src/web/submitted-form.html',
                sha256: '19d08bd2eac9ce687f54e8e941096630036cbe5b52a4329046388f918ddc94a2',
            },
            {
                path: 'common/src/web/shadowRootPage.html',
                sha256: 'c7e7d4fae8c2e68af0cb89f79e015cf06cc9b6355dd996aeba272a165d9e8265',
            },
            {
                path: 'common/src/web/tables.html',
                sha256: '0e9fcaaa77f3806860789fe7657460153653bce7ed89d907d5da7e2b89d2165b',
            },
        ],
    },
} as const satisfies Record<string, ITarget>;
