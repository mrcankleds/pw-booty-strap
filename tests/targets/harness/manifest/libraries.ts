import { npmTarget, type ITarget } from './target.ts';
import { ANGULAR_TARGETS } from './angular.ts';
import { WEB_AWESOME } from './web-awesome.ts';

/**
 * Component libraries, as published to npm. The pages that use them are ours: see `pages/`.
 *
 * MUI 5 is the last version with a file that runs without a build step. Its popups behave like those
 * of later versions.
 */
export const LIBRARY_TARGETS = {
    react: npmTarget('react', '18.3.1', {
        LICENSE: '52412d7bc7ce4157ea628bbaacb8829e0a9cb3c58f57f99176126bc8cf2bfc85',
        'umd/react.production.min.js':
            'd949f1c3687aedadcedac85261865f29b17cd273997e7f6b2bfc53b2f9d4c4dd',
    }),
    reactDom: npmTarget('react-dom', '18.3.1', {
        LICENSE: '52412d7bc7ce4157ea628bbaacb8829e0a9cb3c58f57f99176126bc8cf2bfc85',
        'umd/react-dom.production.min.js':
            '35f4f974f4b2bcd44da73963347f8952e341f83909e4498227d4e26b98f66f0d',
    }),
    mui: npmTarget(
        '@mui/material',
        '5.18.0',
        {
            LICENSE: 'f776953f07d3086635fd33953bcde47ba66fedaeb9a7cbc6ece2d4cb03cc56f8',
            'umd/material-ui.production.min.js':
                'b0107872b184c203e3bc9122d0744ebfa372f10399ede368d05d016f5a3195c6',
        },
        { name: 'mui' },
    ),
    antd: npmTarget('antd', '6.7.4', {
        LICENSE: '3c82654bb472ebbcacc4c1ff00f94aa8c60c4b7ee011b16bafcbacecc3703458',
        'dist/antd.min.js': '416daff25ad474d664cb3fbf2dcf7ddd74e1ab9b5da633f2955b117f894e1176',
    }),
    dayjs: npmTarget('dayjs', '1.11.23', {
        LICENSE: '5faab7526d055651be3aab769d58897be6bd91f3d39d137f25f12dba1b31d5dc',
        'dayjs.min.js': '0198dd0b1f760cded169c7e7ff7eaf56bc36c4c22c7c9b7c683e59437ed8700e',
    }),
    vue: npmTarget('vue', '3.5.48', {
        LICENSE: '1bb85cc9b13b81ef41c81c51866172fc345e0503c86726a6755b796590b70175',
        'dist/vue.global.prod.js':
            '9cbaaaee9dbf12051365b6564302bf263ba9bb1779a00ec4947e70e4521fde8e',
    }),
    vuetify: npmTarget(
        'vuetify',
        '3.13.8',
        {
            'LICENSE.md': '70bfef859a7eed41e630a7257ee3772cd98345d21219e3ae3c3e75f91ff55e9c',
            'dist/vuetify.min.js':
                '020501b1d58318dc1b054d381408ba56396215f0819dc09ba8e873230524bde5',
            'dist/vuetify.min.css':
                '734c87122088741eaf8f846ee03dc6dfed9e4aff9d39637f8e742a45757e3c31',
        },
        { licencePath: 'LICENSE.md' },
    ),
    fluent: npmTarget(
        '@fluentui/web-components',
        '2.6.1',
        {
            'package.json': 'b2f2a3cbe114bff780c58ecd2fe2ed115142c1b001e035398b6d1b0443184ce0',
            'dist/web-components.min.js':
                'fbe64c17af75e6020d5cf21e603c0364f9665fa0656b5bda397031f5eb9ab127',
        },
        { name: 'fluent', licencePath: 'package.json' },
    ),
    webAwesome: WEB_AWESOME,
    jquery: npmTarget(
        'jquery',
        '3.8.0',
        {
            'LICENSE.txt': 'd4db9ebe6f29f5168eac45ad713f055623ac5d0dcd5ba92da23d650ae012020d',
            'dist/jquery.min.js':
                '42c9beb67d11f78edb63796d0d9bfb074d0fc1a20b47ad72fcb7fb0f3dc6a6fe',
        },
        { licencePath: 'LICENSE.txt' },
    ),
    jqueryUi: npmTarget(
        'jquery-ui',
        '1.14.2',
        {
            'LICENSE.txt': 'f649025cf65c8dcd8588b0937883ba7a52bdb6d35129464a36a1602eb00250f1',
            'dist/jquery-ui.min.js':
                '99b95259f6d8cdaabf7fee1a93232113a5c42c2a2ee236e480fbfe2503c44763',
            'dist/themes/base/jquery-ui.min.css':
                '0bb07b014dcc118f5e98bab94cda92e630b0b9c464b1fc35a2acca752a7daf57',
        },
        { licencePath: 'LICENSE.txt' },
    ),
    govuk: npmTarget(
        'govuk-frontend',
        '5.14.0',
        {
            'package.json': 'dbf81306357cf6818adac3d581863f46f0141133055a34e11dae508437baf1d1',
            'dist/govuk/govuk-frontend.min.js':
                '61e9fa4a9620c755045151f462ae7fbfa9a15bd60a7856a1ce2e8fb3d525ebf2',
            'dist/govuk/govuk-frontend.min.css':
                'daef0ada20fb2a1e3dc79d2204b7eb4e348a9c26056e0b3a0f62a42578120ce5',
            'dist/govuk/components/accordion/fixtures.json':
                '382718f0f85bb066bfdc95e8d8673e1e6902131fe58f8281a3e1ef452f801eaa',
            'dist/govuk/components/tabs/fixtures.json':
                '2e0e4c7346f61b7c7db41b4704adcdcbe6b9f3dc3b6ed8ceb8abf3681de7ddaa',
            'dist/govuk/components/radios/fixtures.json':
                '792715c0104d1ab227ec9614aedbca2a2c946475d13d5e36afc295c9befbbe00',
            'dist/govuk/components/select/fixtures.json':
                '8a9b53bbc52bcf93c225bd7f492690e4cc2dcff14bc1700b1cf3a8c4029904a0',
            'dist/govuk/components/error-summary/fixtures.json':
                '6a95aa97381a55aa13ec1a6ce1d99a70906c9add1fc2e9bf6880b014f53841df',
            'dist/govuk/components/input/fixtures.json':
                'e824f3d99183b1a14075a25a8eec511ca19d37c24b507c047a8beb951c365a97',
        },
        { name: 'govuk', licencePath: 'package.json' },
    ),
    ...ANGULAR_TARGETS,
    kendo: npmTarget(
        'kendo-ui-core',
        '2026.4.1214',
        {
            LICENSE: '3ce393dfcfa0eab91dcb6a745d563b52ac3df87690429548423d89d1dd563ab2',
            'umd/kendo.ui.core.min.js':
                'f285c09998d852d628ae50e140a62b3f30800a8a36dfcbcd606915261c2f334a',
        },
        { name: 'kendo', licence: 'Apache-2.0' },
    ),
    kendoTheme: npmTarget(
        '@progress/kendo-theme-default',
        '14.12.0',
        {
            'LICENSE.md': 'd55ea5a239a13d97c79971b619237d0bc1f611fe8e81d08697c96651fb9621de',
            'dist/default-main.css':
                '0133a0e55311d1d66aa110c367431b62d462f0e36d0b33f4f5a8b07f1dfb70c3',
        },
        { name: 'kendo-theme', licence: 'Apache-2.0', licencePath: 'LICENSE.md' },
    ),
    primevue: npmTarget(
        'primevue',
        '4.5.5',
        {
            'LICENSE.md': '39a2ce8d759cfcb59eccc49b0a417ad5c943f960c1bcdfba4720ca7547029af7',
            'umd/primevue.min.js':
                '600167664863dde9bf2f80496dc90bb800e26cc1e8b8fd8f0ac04663dd3e8f9c',
        },
        { licencePath: 'LICENSE.md' },
    ),
    primevueThemes: npmTarget(
        '@primevue/themes',
        '4.5.4',
        {
            'LICENSE.md': '39a2ce8d759cfcb59eccc49b0a417ad5c943f960c1bcdfba4720ca7547029af7',
            'umd/aura.min.js': 'cb7bad47bfda754207f02bcca6102bf9c04e76b7c39affa869903e8849b2a7b5',
        },
        { name: 'primevue-themes', licencePath: 'LICENSE.md' },
    ),
    agGrid: npmTarget(
        'ag-grid-community',
        '37.0.0',
        {
            'LICENSE.txt': '31636f0472dda16bba11a7b78204e1f677b77452092e185a65cddd45b6c9fb29',
            'dist/ag-grid-community.min.js':
                '8a21e60dc31d69283bb09258feb85c4140e10814cedb4e72cf3c75b5f3810b82',
        },
        { name: 'ag-grid', licencePath: 'LICENSE.txt' },
    ),
    dataTables: npmTarget(
        'datatables.net',
        '3.1.8',
        {
            'License.txt': '62b5fdd54371b4f6bd07a60dbc78b38814f49a8028213f540dc2733cad605382',
            'js/dataTables.min.js':
                '0ed90f4fd0a1440a5eea9ace8c8f1796fe4b131625c4ffdf8799351e28b700c8',
        },
        { name: 'datatables', licencePath: 'License.txt' },
    ),
    dataTablesStyles: npmTarget(
        'datatables.net-dt',
        '3.1.8',
        {
            'License.txt': '62b5fdd54371b4f6bd07a60dbc78b38814f49a8028213f540dc2733cad605382',
            'css/dataTables.dataTables.min.css':
                '156624d53bf9385a37f857fbc290361d4104d3536d30930fb86bce5cc0f19387',
        },
        { name: 'datatables-dt', licencePath: 'License.txt' },
    ),
    select2: npmTarget(
        'select2',
        '4.2.0',
        {
            'LICENSE.md': '4ee0cbc51370afde358652a0f977972053729ed578b6a42f5e2a037d114f0b39',
            'dist/js/select2.min.js':
                '6320d9bf9444cf004198b957fa3d9ec506373ffc7a935609fd8fa099bbaa95fa',
            'dist/css/select2.min.css':
                'bc90534ad9dccf334329047777c8dcb681a67102f0f1300b72eae1af62acc3f9',
        },
        { licencePath: 'LICENSE.md' },
    ),
    flatpickr: npmTarget(
        'flatpickr',
        '4.6.13',
        {
            'LICENSE.md': '5fd57afc3905651175947ae44818e91ffcf5b605e4c88fac42d9700243bd9095',
            'dist/flatpickr.min.js':
                '1eeab1cb779471a0b0aaa93dd91c2eb1aa537d696f01ab05ea9dabc55e8525a1',
            'dist/flatpickr.min.css':
                '1b34a42552c96f10e4dfaaa4a367276b03868aacff63c1ac42ffe331352bc754',
        },
        { licencePath: 'LICENSE.md' },
    ),
} as const satisfies Record<string, ITarget>;
