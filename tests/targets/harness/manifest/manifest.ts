/**
 * The single source of truth for the third-party test targets: which repository or package, at which
 * version, under which licence, and exactly which files (each with its SHA-256) the suite may use.
 *
 * Nothing listed here is committed to this repository. `fetch.ts` downloads each file into
 * `node_modules/.cache/targets/<name>/<revision>/` and refuses anything whose hash differs.
 */

import { LIBRARY_TARGETS } from './libraries.ts';
import { SITE_TARGETS } from './sites.ts';

/** One file of a target: its path in the repository or package and the expected SHA-256 (hex). */
export interface ITargetFile {
    readonly path: string;
    readonly sha256: string;
}

/** A pinned repository or npm package, and the files taken from it. */
export interface ITarget {
    /** Short name; the first URL segment the static server uses and the cache folder name. */
    readonly name: string;
    /** Where the files come from. */
    readonly host: 'github' | 'npm';
    /** `owner/repo` on GitHub, or the name of an npm package. */
    readonly source: string;
    /** The full commit SHA, or the exact version of the package. */
    readonly revision: string;
    /** SPDX identifier of the licence. */
    readonly licence: string;
    /** The licence file, or `package.json` if the package has none. Always also listed in `files`. */
    readonly licencePath: string;
    /** Every file the suite needs, including the licence file. */
    readonly files: readonly ITargetFile[];
}

export const TARGETS = {
    ...LIBRARY_TARGETS,
    ...SITE_TARGETS,
    aria: {
        name: 'aria',
        host: 'github',
        source: 'w3c/aria-practices',
        revision: 'f14b2490a6728cda85fd7feafbd148b3c3eaf038',
        licence: 'W3C-Software-and-Document-License',
        licencePath: 'LICENSE.md',
        files: [
            {
                path: 'content/patterns/accordion/examples/accordion.html',
                sha256: '453dab3f73c2fd9d7bf180b55eb967672a46116e33da78c83a6db9ebfc08b341',
            },
            {
                path: 'content/patterns/accordion/examples/css/accordion.css',
                sha256: '2ebfee0983bbb7d4f0e7d40249ca9bc7d2b284e6a5f29ce6d977de095d0d92d8',
            },
            {
                path: 'content/patterns/accordion/examples/js/accordion.js',
                sha256: '91c470a0d52a50fa43f1400cc1f5bc9508ba26a222d97170d8aae0f3a0893788',
            },
            {
                path: 'content/patterns/tabs/examples/tabs-automatic.html',
                sha256: 'b7a43e3c1c024fc7bd72807c07f4e326652fe000f90c5eae1e3e6cdaa17f6fc1',
            },
            {
                path: 'content/patterns/tabs/examples/css/tabs.css',
                sha256: '88335e4cf3c790441dc4f79f235ae8718c86544e723f5327910c278d3c915b57',
            },
            {
                path: 'content/patterns/tabs/examples/js/tabs-automatic.js',
                sha256: '5759b7b6621ff0a064ad3c20c915dd49f0f7b72667ecc9c8a1d347cf141a3f6f',
            },
            {
                path: 'content/patterns/dialog-modal/examples/dialog.html',
                sha256: '9aad107e406869ca07b1da0483d766a4c270e279ac5b65c0d06b6b277918974d',
            },
            {
                path: 'content/patterns/dialog-modal/examples/css/dialog.css',
                sha256: 'dcd7c8e47e752cf6ad03682fb97f9347b1773b97137511839c81b2f10f1d36fc',
            },
            {
                path: 'content/patterns/dialog-modal/examples/js/dialog.js',
                sha256: 'b02981c533f33c3447b31292733e06d54bf92a8335b3bc41b5f4dcd2c61a6126',
            },
            {
                path: 'content/patterns/menu-button/examples/menu-button-actions.html',
                sha256: '547f65515adabb4ae4512f518733ac89fd4042674b411d636246a24dcb2e52ac',
            },
            {
                path: 'content/patterns/menu-button/examples/css/menu-button-actions.css',
                sha256: 'b91a74831611805d5848e8bf58c3026261ef6d31a4290c83f23051d0fb27da16',
            },
            {
                path: 'content/patterns/menu-button/examples/js/menu-button-actions.js',
                sha256: '8b1e63a2b4d223508b51ee7c72e657cec8f04b5fd351e0a54610b2d9c642613c',
            },
            {
                path: 'content/patterns/combobox/examples/combobox-autocomplete-list.html',
                sha256: 'ab0d4763da43a1306e756dfb0e910e4c3f120fe376757287d743b4724cb6435b',
            },
            {
                path: 'content/patterns/combobox/examples/css/combobox-autocomplete.css',
                sha256: '5d426a069b304d95e5f5c489f1d618cf4af5e7ccf0fe61b2353700d960aa289b',
            },
            {
                path: 'content/patterns/combobox/examples/js/combobox-autocomplete.js',
                sha256: '86ef48c9d2dc1a296823f1ab56aa7d328e865a043a45587eecbdadb46fe5aaea',
            },
            {
                path: 'content/patterns/slider/examples/slider-rating.html',
                sha256: '8f93b56502c1c2f77a141ae305ad556b0e6e172ce904c3fe55b8500c4cd8b926',
            },
            {
                path: 'content/patterns/slider/examples/css/slider-rating.css',
                sha256: 'b256579dacbd25a0c7ec39abf4b9b51a4a2d20571ae92e5a06151a3aa13607be',
            },
            {
                path: 'content/patterns/slider/examples/js/slider-rating.js',
                sha256: '88c9dfd6352c8fe61f458f29215492c551ac0eeaebdd623fb97a72cc1f498ab5',
            },
            {
                path: 'content/patterns/treeview/examples/treeview-navigation.html',
                sha256: '70f5d6da7f0c47f2fdc2e7ce2f3290e77617b07d66eb404763523e3c8678a626',
            },
            {
                path: 'content/patterns/treeview/examples/css/treeview-navigation.css',
                sha256: '8cc54e26c52425853e3dbfa2aef57eb0eb5f66d6cd72efb67385336c4b1afbb3',
            },
            {
                path: 'content/patterns/treeview/examples/js/treeview-navigation.js',
                sha256: '48199e2623a7fcbfb13610a90580c385f4a6eff9cbbfcd75e3931ebb09bb6dc0',
            },
            {
                path: 'content/patterns/table/examples/sortable-table.html',
                sha256: 'fb8cfef0e5b912dce69f525bfbc565150ef77dce213daebb128fa76d13911288',
            },
            {
                path: 'content/patterns/table/examples/css/sortable-table.css',
                sha256: 'b7ba2a5594502ad87e7b65e487114470d8d47e70a0ee6f706f6e31285349178e',
            },
            {
                path: 'content/patterns/table/examples/js/sortable-table.js',
                sha256: '5f60ae79805116678000510959f2d8d87976139eb761f63570c7e73bb9503c89',
            },
            {
                path: 'content/patterns/carousel/examples/carousel-1-prev-next.html',
                sha256: 'd0697d7be4c753b62c17f8d098d14dfe50503681c849e89b0f0b8ce50ba41271',
            },
            {
                path: 'content/patterns/carousel/examples/css/carousel-prev-next.css',
                sha256: '12e0b9adf122583a5039ac0fda574f37b0f183d68eec250d050ce3adc82bd4f9',
            },
            {
                path: 'content/patterns/carousel/examples/js/carousel-prev-next.js',
                sha256: '0693d032e20659957e67d2b0500cfa121050a196c2f6e8329bf9c5c4fcd5a5a1',
            },
            {
                path: 'content/patterns/switch/examples/switch.html',
                sha256: 'a6e9168a787fcf8cb1553b2f6cc350952b508de69f5cd4db6117ef897a2441f4',
            },
            {
                path: 'content/patterns/switch/examples/css/switch.css',
                sha256: '3088bc961d8e43d4de4682542ec285c5bdc785a2590ee999bb3b8ccbf38322fb',
            },
            {
                path: 'content/patterns/switch/examples/js/switch.js',
                sha256: '726ed7dbbe58c4e5af47c7ca2e8c68c32921dba20237ffd872dbed12add60765',
            },
            {
                path: 'content/patterns/checkbox/examples/checkbox.html',
                sha256: 'ad12e1075bf780c0d80c4582befa9443b24ef8da8d00b3c395600664ff1a1648',
            },
            {
                path: 'content/patterns/checkbox/examples/css/checkbox.css',
                sha256: 'ee4c2207e3ff6c0f4399dba4012e7ad715e51e8518fa97f1951297dc19bb9d4c',
            },
            {
                path: 'content/patterns/checkbox/examples/js/checkbox.js',
                sha256: 'cac2ee505252f9c47969c90b455364e1663c84b31edebb6f8c1d1907da034bc5',
            },
            {
                path: 'content/shared/css/core.css',
                sha256: 'c4e759265a9d148f5910b86d7bec9744f029bc74b537531fa1663891c2c87435',
            },
            {
                path: 'content/shared/js/examples.js',
                sha256: '3a9396be8aabdf187a1c3c2cef206a9b32c4a9e4a52dfc326e21d5b313f7c9b1',
            },
            {
                path: 'content/shared/js/highlight.pack.js',
                sha256: 'ec78036a7ee02aa56e7cfd7118b98c4373cbb11cb931487a4b78a9e14c2dd416',
            },
            {
                path: 'content/shared/js/app.js',
                sha256: '3f502cb135983d2a976a5035a720c7878b6f65e9a5e05435004b32fa6800925c',
            },
            {
                path: 'content/shared/js/utils.js',
                sha256: 'd695af6576102b5b4ced5ceb0c405f7c51d764044e951d28e7d0c11600fb6b59',
            },
            {
                path: 'content/shared/js/skipto.js',
                sha256: 'c624d4c5f22eca3f7b81a41571fdfa7ef37308c43b0785e6dfa8a21b11f3f3bc',
            },
            {
                path: 'content/patterns/carousel/examples/images/amsterdamslide__800x600.jpg',
                sha256: '39cde31caa8a98bfb3136837b94299e8ccc0eb3d08d5ab76951a8b139d5236e8',
            },
            {
                path: 'content/patterns/carousel/examples/images/lands-endslide__800x600.jpg',
                sha256: 'e03948052d3e19093ca69832d5d2a0c96819563c8fad0ce003e5ec21b3c5be7a',
            },
            {
                path: 'content/patterns/carousel/examples/images/trustslide-2__800x600.jpg',
                sha256: 'c4dee6b91d66d9f9ed25e4d2689df6ec2d8fa3ba421511b6db13a97e06f28dcb',
            },
            {
                path: 'content/patterns/carousel/examples/images/foyleswarslide__800x600.jpg',
                sha256: 'dac60589bb21f8d0f6094347a1e8c2cb5d6e51dd47bad281af1be9e381d17151',
            },
            {
                path: 'content/patterns/carousel/examples/images/britcomdavidslide__800x600.jpg',
                sha256: 'dce3ef176f5857e4b586a9afe799dc8a5b81106eafeb38b631b5e86203d87909',
            },
            {
                path: 'content/patterns/carousel/examples/images/mag800-2__800x600.jpg',
                sha256: '49db787c5b2a4582c370b55d90564526ae648ba9b88b5e58d43a34925d1f623a',
            },
            {
                path: 'LICENSE.md',
                sha256: '7519b8221b1bf98b4105477c2fec93323e97a1c9699b3856ec65f492e9076727',
            },
        ],
    },
    todomvc: {
        name: 'todomvc',
        host: 'github',
        source: 'tastejs/todomvc',
        revision: 'ff43b02e59dfa604386bb382034b2cd07c2bcd8a',
        licence: 'MIT',
        licencePath: 'license.md',
        files: [
            {
                path: 'license.md',
                sha256: '32238c5c6759b589ea768661b6eb0fcb42449b74d57cdf09928743f2e1eb748d',
            },
            {
                path: 'examples/react/dist/index.html',
                sha256: '23b40a8b71f26e44f3e72e682188a3ab238d17fd375ff0ec06295af9971fa959',
            },
            {
                path: 'examples/react/dist/app.bundle.js',
                sha256: '6197ad9358985fb3f745aef3fca9abbe2fc7f0cd35cd4525cb8570107ae6b78a',
            },
            {
                path: 'examples/react/dist/app.css',
                sha256: 'a0ccea8c39f22bcad35a2821b1e1009a05e028e51884649d0cd1552776b0fdef',
            },
            {
                path: 'examples/react/dist/base.js',
                sha256: '8cfbaa8d2bc03e2e52a8b7788e041efda231a17e2a25c8bc4bfe2659adc5bb90',
            },
            {
                path: 'examples/jquery/dist/index.html',
                sha256: 'c92956e1d10d94c955c9eb67582b4a1a9641e94a5cc3fbc686b8fe769bef84c9',
            },
            {
                path: 'examples/jquery/dist/app.js',
                sha256: 'e3a761a4d6089545d860efab915c92beecaf90b7b19d6b96631daefe96ae33c1',
            },
            {
                path: 'examples/jquery/dist/app.css',
                sha256: 'a67e10348af6df9f56d01976223b4ebf50901abed59da095c06125c1e1659800',
            },
            {
                path: 'examples/jquery/dist/base.css',
                sha256: '5c67ddc771b558bc07b58695c9c4b7f663d2ba813edb4810341799c47ba0822d',
            },
            {
                path: 'examples/jquery/dist/index.css',
                sha256: '9744ab180420e503eaa7e0c69c2a9a283ef68d99f9678cbb8167a7476aa2f04a',
            },
            {
                path: 'examples/jquery/dist/base.js',
                sha256: '84090789021f5f8206800503e18adbc38b5fddbfb0a84bfe36e86e683da60c20',
            },
            {
                path: 'examples/jquery/dist/jquery.min.js',
                sha256: 'a0fe8723dcf55da64d06b25446d0a8513e52527c45afcb37073465f9c6f352af',
            },
            {
                path: 'examples/jquery/dist/handlebars.min.js',
                sha256: '0e5416f145e7bf16c58504356c732fe7e99671f4696194c5b140a252db02f0af',
            },
            {
                path: 'examples/jquery/dist/director.min.js',
                sha256: 'd3c65d732442699329e80915f13f8f5bead4d89f6b1707e10686c21e97e955b2',
            },
        ],
    },
    realworld: {
        name: 'realworld',
        host: 'github',
        source: 'gothinkster/realworld',
        revision: '4248dbe042138a357578c15a655a38c12abba353',
        licence: 'MIT',
        licencePath: 'LICENSE',
        files: [
            {
                path: 'specs/api/openapi.yml',
                sha256: 'c5d1cfc6fad0d4c93d3294248e6521849255e17c084e5673204228154e80939b',
            },
            {
                path: 'LICENSE',
                sha256: '12714b2d6887e8c850f13faaf294e52a04eb485ec2ad6fa367d4431d72d0aaf5',
            },
        ],
    },
    petstore: {
        name: 'petstore',
        host: 'github',
        source: 'swagger-api/swagger-petstore',
        revision: '5cb909fc7780bc708151bce0014939acba8b212a',
        licence: 'Apache-2.0',
        licencePath: 'LICENSE',
        files: [
            {
                path: 'src/main/resources/openapi.yaml',
                sha256: '65cfe2e8826c81db0eea34c51d18da3a305ae4840f1a778cd63b89d396efb687',
            },
            {
                path: 'LICENSE',
                sha256: 'b40930bbcf80744c86c46a12bc9da056641d722716c378f5659b9e555ef833e1',
            },
        ],
    },
} as const satisfies Record<string, ITarget>;

/** Every target, as a list. */
export const ALL_TARGETS: readonly ITarget[] = Object.values(TARGETS);
