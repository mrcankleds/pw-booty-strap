import type { ITarget } from './manifest.ts';

/** One Angular package: its licence file, and each script that our page loads, all by SHA-256. */
function angularPackage(
    name: string,
    revision: string,
    licence: string,
    scripts: Readonly<Record<string, string>>,
): ITarget {
    return {
        name: `angular-${name}`,
        host: 'npm',
        source: `@angular/${name}`,
        revision,
        licence: 'MIT',
        licencePath: 'LICENSE',
        files: [
            { path: 'LICENSE', sha256: licence },
            ...Object.entries(scripts).map(([script, sha256]) => ({
                path: `fesm2022/${script}.mjs`,
                sha256,
            })),
        ],
    };
}

/**
 * Angular and Angular Material. They have their own file because each package is split into many small
 * scripts. Our page compiles its component in the browser, so there is no build step.
 */
export const ANGULAR_TARGETS = {
    angularCdk: angularPackage(
        'cdk',
        '22.3.5',
        'adb40d7d256e33c3c20a67869de175e7ca249afee92f587ccc48b5bec0ac24e4',
        {
            '_activedescendant-key-manager-chunk':
                '0f307044bf6fbc2dd99b2cbbc5f2ccb56e7bc0b570ef9215fa92527e7b0af705',
            '_array-chunk': 'a641d8d02f153d4f5d06afe2ee047e054aa4a24234237101eb60ecbcf930fe8a',
            '_array-data-source-chunk':
                'fcab7761d545e2b6a1c2d2d10793fc938804937b286bea7b15d0f1c93b47b99e',
            '_breakpoints-observer-chunk':
                '1f329157c396a1351e9fa457b84dd7acb2c0f66b1e5173e518fba248d3b90234',
            '_css-pixel-value-chunk':
                'a30ca5bb8390b275b9755b0bb0dacc959d67166f8f7e04b050a4d05fcd8aa983',
            '_data-source-chunk':
                '31d219c893ebad02623af3fbbd63cb9474de9d165d2936f07f9e9bb91ae4780f',
            '_directionality-chunk':
                '216be66fe14b874265c5f630e9f9ab204e826df8bdc92e2655cc9eeb594ab06f',
            '_dispose-view-repeater-strategy-chunk':
                'abdfe679ed7fc91cb4495428e82a8ad329bceca2766d9f5ecc6c5fb77dab2679',
            '_dom-portal-outlet-chunk':
                '228d2bdd5d4680e51cabc860749fa8c6ad067063f375cdab785b76d70ca65c3e',
            '_element-chunk': '2978c236f17317a9d4f21f9bf0e647727f5ab9293d98260d430d7ed8414b4e27',
            '_fake-event-detection-chunk':
                'c0a3ee4354b15e99157782330c2fa18e026943c189b6f3c46496b4dc400e01cf',
            '_focus-key-manager-chunk':
                'b3a2c9bfbdf59f114ab30953f388a23c82c422f6d97383e60162707208ddb72b',
            '_focus-monitor-chunk':
                'd1eef14b3d99e92126aeb9057f095c7f07ec415d3db6945629417f78c2bdbd9c',
            '_focus-trap-chunk': 'ad5713a10dfe506f2a7c1bbd08ae2b253c13c3d794e604dee6729337f3312297',
            '_id-generator-chunk':
                '5fb07da32425dabe14efde5cd7d1478e1c9d8693b7044599dc1ab4e5ac5c5805',
            '_keycodes-chunk': '10cf8994eb3d386a63c108ada09be71aed34e66c35fd6efbfa9fbdf2cae6a636',
            '_list-key-manager-chunk':
                '63042ad0a8264bfedfaac1c03d2b0eee450bcd7890a09792dc83256195e00057',
            '_number-property-chunk':
                'a64e817e3034bd3e404995f0c7187dc437b7d8834084b9aec5e690b5202ef7a5',
            '_overlay-module-chunk':
                '026b71ad6eba56b297e4017acd09ce529bedff96d0ad63c6673b9871f1d5dcfe',
            '_passive-listeners-chunk':
                '7773842912be5590f727ca1fbbbc349fa71b4fb0d9d5ee125aa0ad88de9e3cbe',
            '_platform-chunk': '4b6d9da7211b08f682567f4fab2c11eb5b1e0b030a9580d02f365def07e4ed9d',
            '_recycle-view-repeater-strategy-chunk':
                '2020b61d691adecd161fd1a77cebb31c2599a580dd6e55eaf52a26f2b2715eb4',
            '_scrolling-chunk': '289d7933348deaa4bcef0144b24dff2fff2f564ac301fd4457aee0b4c615380b',
            '_selection-model-chunk':
                '50b8f7f87988cb7688ec24e672a603feefdfeeb667db63f37d1ff76c332b2c79',
            '_shadow-dom-chunk': 'ba6a8afdd5fde4736ff8fe14ed7c2caaf06041a247ab20d083b7fc7bc4309f8a',
            '_style-loader-chunk':
                '0ae2d83c91f0bd469457ee056b7c221c718b1908b945418b48aec2c37503d948',
            '_test-environment-chunk':
                'eadc3bea0cdf6e7980d006104e62cfc857f245c3ae9b65f98f128dc8ca26af19',
            '_tree-key-manager-chunk':
                '1b5beabef89aae841c5accc47b0b07b74717a47ce8b33cfd11d7587541aaa9c9',
            '_typeahead-chunk': 'c26eed04140a44b175020b75b3a16bf73c2913a064ae61c79dc744d5fa3e4622',
            '_unique-selection-dispatcher-chunk':
                'd5795e63d0f2068239b8145aa286612c42684d57691c8488af265942ce3915ef',
            '_virtual-scroll-viewport-chunk':
                '572edb0c4366fb80b787961dc2958c5614a1d4876b58a7ef35d2c648c0c6d363',
            '_visually-hidden-chunk':
                '9e0de1ecfa9e4763251dbff65c839d05da86306ededf53651048f9cd1daf5e74',
            a11y: '4a507730fba6afff99757b273bbf40be84de56917bc52839b36073ba8234fbdb',
            accordion: '401f2acb9b0e9c72df212441a0e286a3588fc5240759cb9e2c61270d7b836000',
            bidi: '131b9ecbf433a9fdd43d1f18bb01070ae2de57b122c4051ea2c56085b7c3495d',
            'coercion-private': '0c7bbd4ea0fb0c0350dbabb8ce7a00e42aa7ca21abd9a1b9219ec48466056cd6',
            coercion: '6e6a175c8065f59276539d0fdf4ce60cd705f127479540e14a3bb3c71d321ed5',
            collections: '53509c94195a631d53cf17e62f4eccca65ad0305ccc69beccf8e06ca6e643047',
            dialog: '2f9fb632af787a641ce6599a11b857339986d3d23bc0475f75ab5e6e7722632c',
            keycodes: 'f64ba3991b14005735e51dd63e780d5eccd10ea1ae42542dbd6d24dc0189f13c',
            layout: '5dc96514f2ce6de30cf0fc7daa318d586be99c7a2c4ab91a2337e89980e81209',
            'observers-private': '97d0dba3958d4024eec81c70f45358c9ac859415abec334ebbcf749f10d6259d',
            observers: 'ab84a7b671e3fd2d221674eff7241674481c11930e86f58e534628d8e7044d67',
            overlay: '5cf728ffa85bc9b821eda186f079ac43b787f7c31cf2c32a252546275ad9b766',
            platform: 'b3b5a48e385077bcb7e7d5e902f512c369f03dd5bf73c7e2f4ce54a8a492ca03',
            portal: '34dcb67ad4cef95169e99b204765bd8598625c7d1c2f3402bef4a9aab585433a',
            private: 'bfff5e78c6f7e578893c28bbf5b3f4b8518e2ac538cce5e76e4921d70a427b63',
            scrolling: 'af03a78ca9699de481fe9d7affc9bbe2135f22e69e9c172f6c4759dfd4d147dd',
            table: '87daf0ce22bd9900dd43704816f7babe2ed982d1cbd07a16176cb86a10b58b26',
            'text-field': '6ceea8e8450a7f53f9efff0423378fc206e0f12088439d203141dfab041383cf',
        },
    ),
    angularCommon: angularPackage(
        'common',
        '22.3.4',
        '15e77c4692114f87c2020353626c868472c23954a4ed37ecc4c1522d14be1eb7',
        {
            '_common_module-chunk':
                'd1c6b8ca4f324111ea3ac69560a662e373fc3b7de8c63098c3421e4516e96825',
            '_location-chunk': '32376041d451d0569816c632a4fcba5fa849db0209e653c236a3de1d56a45426',
            '_module-chunk': 'd0ec960471cf71bd01e87d121a659d5a5e4ea1b6c54c42d26aa94076c0047898',
            '_platform_location-chunk':
                '768b270ae57d74749f84dc54691a6158575a17c9407f09c66a7c65fc8dc44efe',
            '_platform_navigation-chunk':
                '84f9bb03f4952b9327224cdcaeb7c5ec986d257ba939fe0f98accaec1b4e4f6d',
            '_xhr-chunk': 'fdec4e8cbf871e25537d92a1f9c1de00da4c8c994c9d144bb4ac96b9c9238fcd',
            common: '658f73ba25f5de2da538b32467adb7b305b23007a1e3ecdfd6da66f30abb6060',
            http: '26159783f05a00227f2053df9e81c7b077a8b5e60425e322c3765061c62675d8',
        },
    ),
    angularCompiler: angularPackage(
        'compiler',
        '22.3.4',
        '15e77c4692114f87c2020353626c868472c23954a4ed37ecc4c1522d14be1eb7',
        {
            '_index-chunk': '619b008a5b2776941204171319670a2c7f4384c0c1bd94f0d990514692692acf',
            compiler: '9defbb7ac1b395411640e657c209c99b146f8d3c239393a4654e66e5a8a837eb',
        },
    ),
    angularCore: angularPackage(
        'core',
        '22.3.4',
        '15e77c4692114f87c2020353626c868472c23954a4ed37ecc4c1522d14be1eb7',
        {
            '_attribute-chunk': '242e9f5b3f133fa0580cf6ae474d038a1d09bfc579428e980ae763ae91b7ab63',
            '_debug_node-chunk': '7ab3d47ce5bb9b502cda17044c2c90b04905da4494394aab6a5155b0e52738d9',
            '_effect-chunk': '582e3b8340a283eb2ff2d78ddf3ee753cd0e1cba59ca9d3534d73b73749ff66a',
            '_not_found-chunk': '6ee4c0f340e42c0a385fd07e3476e5305bef022208a8738c2e825faa169831e0',
            '_pending_tasks-chunk':
                '8c671ab308a45bfe22f450d7cab9afb6eb66cfa0b7b0d9a35d14646a362b278e',
            '_resource-chunk': '0b1db074977b239739c806e86ad3b44e9577ea7fa5419a8b53b275d37a4f04dd',
            '_untracked-chunk': '7a846971943b7281301ed6cc579a7eb2260e64350fe9d7ee72f3854422ac6374',
            '_weak_ref-chunk': 'bf308aa307bd1b08ef21d9304163ccb1e4add70f0f9d8c8ba2734b27580bbbb2',
            core: 'ce530dd0d526722d8e87e432799a50e24ac39c51806e642968099652521c73e3',
            'primitives-di': '18031ecf09ebbb98e23744005b3c77bff2f8d0e1384c9480d38ae00322e65458',
            'primitives-event-dispatch':
                'e1b5ebbf671ea3e30cb466abf578b53d586865f381963b7960216e76aa319c55',
            'primitives-signals':
                'f42271ff811d6f1367b026afb022112c23b7371ba743bb5dc0d8dd9bd3da2a98',
        },
    ),
    angularForms: angularPackage(
        'forms',
        '22.3.4',
        '15e77c4692114f87c2020353626c868472c23954a4ed37ecc4c1522d14be1eb7',
        {
            '_validation_errors-chunk':
                '2c9c71d022bef41d3c0e004aa6749d6c5d1ddca98657e269002eb8ad16ba20d3',
            forms: 'af7bbf899610343deb94e8414402a9cb3f6b1ce529aa98e50fe67bfb62521490',
            signals: '221bc0500deb8efb1ea9f635265f74812f5b4256ef796bb942836a8c87cf983f',
        },
    ),
    angularMaterial: angularPackage(
        'material',
        '22.3.5',
        'adb40d7d256e33c3c20a67869de175e7ca249afee92f587ccc48b5bec0ac24e4',
        {
            '_animation-chunk': 'aee503778d1b8828786122a1a322d53115159461ef0a96b09a84d87bdb36b37e',
            '_button-base-chunk':
                'bb796bea4b6fc13dbe17aee7c0233bc1ea19798f8108722395f0c1640ce57280',
            '_button-chunk': 'a5f428f4fc68f08b50e7243049df366e9339fb57c7be6f3bcb20d81e32e19ff0',
            '_date-formats-chunk':
                '972df8ecfd7159f6c070f9cc172dd519ff2a5f90da9917c5391ff7d0eba8b420',
            '_error-options-chunk':
                '76207bf68c7739e89cb82f23f84b5c0dd355762bef5b7c53520a449e7b2a9c08',
            '_error-state-chunk':
                'bebc63f4b9be0941a4861dbc7343ee9d443e74ab250f231f91984a1c9329a45a',
            '_form-field-chunk': '7579d0b570fb2c6cf887c4af973e44b903f1028e1a909eb3a8dde8de4a3d1038',
            '_icon-button-chunk':
                'e82d1fd345913c5e0053287d41892deb4d38e202eb8dfd8dbef6f7c8bf1e01fc',
            '_input-value-accessor-chunk':
                'eb1f063049f0fed33e2a6728ae71dd104d5df5a5eb40c6ff6cfa7f24bedd78b4',
            '_internal-form-field-chunk':
                '3074538f61f4a3a3470bb3c3ce7917af97c39a30b9592d822612931b6ec3854d',
            '_line-chunk': '5d5bd9252c8afb5bf6cd2308e23e580ac1b0267d3b3829ad5d1f6cc63f54d15d',
            '_option-chunk': 'b70d6a489ac0c7bcbef2d8d30514c770c836d2cfe1672a1953cb3503d478c20c',
            '_option-module-chunk':
                'f6b855f4959a9cd8ae95c06ecc5f9f1bd2f11e89b03511f27fe8d36328fa8287',
            '_pseudo-checkbox-chunk':
                '05438990ca3cfece6c1e60120a1c4ae7b17b009cd32aac21cbd3c6b79f7bb86f',
            '_ripple-chunk': 'e6440922a9bd7087c7c6b84fe2346d86352037c2c226423c31e436c531f52454',
            '_ripple-loader-chunk':
                '5c629bd978163dfe5043fa77febfd7d2c033d0be78c9fe097757fd5f2f894167',
            '_select-chunk': '9bc3bee1551319548bdee2d28ffe1f4053e000d6a95212bb81dcc39475bae2b8',
            '_structural-styles-chunk':
                'f58be5543d56602ed86c2793d11018a498b84e0da9c31fe40790775e32aeaf6c',
            '_tooltip-chunk': '368085cd160326d8ef6a58d208c2e8208105d8f831dd1be728a451104d268d56',
            autocomplete: '7d777949007cf420d9f6e3c7e6305f2da1d4ba2ebbc8c2f613438795d2478a41',
            button: 'f7ad71ce59861399c3880e5e9e2792fc008b90aa627134f526b1c9a256b2f0fe',
            checkbox: '6bc637dead8bd4aa17533bc4bc1811310133cb81c4dec5d0f0c756596366f2bd',
            core: '3ea0a08884eafce6f4de4f2d6a10c60663d1454e011c46a0f88e359e918dc3ea',
            datepicker: 'd8989b37185886bc634dd3745f47015ea5d2c080cfdfd844fb1907f122e5712e',
            dialog: 'a4eb6b2d465525068a4aa8fa1b8df16af3aa6fc899347973db27f24e576f156b',
            expansion: '5bf2da8df8f80964db78f4dfe92a76f3ffeba4699faacd27cc1f51ea6c800cbe',
            'form-field': 'f8771981605d27b29de83029389bdcd922b42c55c1edc761e2d26fd6cdb0ef77',
            input: '4efc59148e82ae77e09a14f80775b1386990b3739e9a27abe5d8c2fb7998f419',
            menu: '8c4a26ea7b04921004665bf461102dddb23431017e78b19710d0c7b799644b1a',
            select: 'dff1a02e5dfe02c5f47267a6a8312b9f9f81abd92cdef98408527e56610736c2',
            'slide-toggle': 'eb9ed79b8cfff10ff38fd7388472f635e8772d484872b80d2cc76285cb5f1771',
            sort: '353324e62b21293b24f6110ccd782e8cdbdaa4ccff495339ffef097e2c46a9a4',
            table: '65a1fdfeffb9f5ec896a72a91aa29ab024e8764345ae68dbd26e7485fc4904a4',
            tabs: '04ef9df7a43763ab4ed3fca264b3d6b359b84535f8f0743a757ba055a82f3058',
        },
    ),
    angularPlatformBrowser: angularPackage(
        'platform-browser',
        '22.3.4',
        '15e77c4692114f87c2020353626c868472c23954a4ed37ecc4c1522d14be1eb7',
        {
            '_browser-chunk': 'e63806127978c1f772b92f349f92dc52297baf52fd31c37d6f8d2068909212af',
            '_dom_renderer-chunk':
                '26d75ca4ad7ace64012711811effdfb2d994704ed7ed07f2ae8c7a477ef5a14f',
            'platform-browser': '328f9b9ba13635dbab4a0cc64359ec9a25701ab5db146795d92ad843b95b35c8',
        },
    ),
    rxjs: {
        name: 'rxjs',
        host: 'npm',
        source: 'rxjs',
        revision: '7.8.2',
        licence: 'Apache-2.0',
        licencePath: 'LICENSE.txt',
        files: [
            {
                path: 'LICENSE.txt',
                sha256: '81c407ac717813b0e3795402960e04003c7bba8ba59b621624707028531c9ade',
            },
            {
                path: 'dist/bundles/rxjs.umd.min.js',
                sha256: '2152e8a794982170a4c1dae32a74e31a81218fd74781c27b0d628a02bf532413',
            },
        ],
    },
} as const satisfies Record<string, ITarget>;
