---
description: Créez un projet Playwright Test en une seule commande, puis écrivez un test de votre propre site.
---

# Commencer

Créez en une seule commande un projet Playwright Test qui fonctionne, puis écrivez un test de votre propre site. [Retour à l’index](README.md).

## Avant de choisir {#before-you-choose}

`npm init playwright` est le point de départ de Playwright lui-même. Il propose TypeScript ou JavaScript, peut ajouter un workflow GitHub Actions et peut installer les navigateurs. S’il ne vous faut qu’une configuration et des tests d’exemple, utilisez-le.

Ce paquet ajoute trois couches facultatives au lanceur de tests standard :

| Couche           | Option   | Importée depuis       | Guide                                 |
| ---------------- | -------- | --------------------- | ------------------------------------- |
| Page objects     | `--pom`  | `pw-booty-strap/pom`  | [Page objects](page-objects.md)       |
| Tests d’API      | `--api`  | `pw-booty-strap/api`  | [Tests d’API](api-testing.md)         |
| Authentification | `--auth` | `pw-booty-strap/auth` | [Authentification](authentication.md) |

Vous pouvez écrire vos tests en TypeScript ou en JavaScript. Un nouveau projet est en TypeScript : pour JavaScript, [ajoutez les couches](existing-projects.md#javascript-projects) à un projet à vous.

Ce n’est pas le bon choix pour la bibliothèque de bas niveau `playwright`, les tests de composants ou Yarn Plug'n'Play. Il n’a pas encore atteint la version 1.0 (voir [Stabilité](stability.md)) et n’écrit pas de workflow de CI. Il n’installe des paquets et des navigateurs que si vous le demandez, avec [`--install`](#install-everything-at-once).

## Prérequis {#requirements}

- Node.js 22.18 ou plus récent, sur lequel la ligne de commande s’exécute. `generate-api` et `generate-ui` fonctionnent aussi avec Bun.
- npm, pnpm, yarn ou bun pour le projet que vous générez.

Les versions testées figurent dans [Versions prises en charge](stability.md#supported-versions).

## Créer un projet {#create-a-project}

```sh
npx pw-booty-strap my-tests --install

cd my-tests
npm test
```

Le nouveau projet contient un test d’exemple, qui réussit sans réseau. Pour d’autres navigateurs que Chromium, ajoutez `--browsers chromium,firefox,webkit`. Si vous ne donnez pas de nom de dossier, le projet va dans le dossier courant.

Avec un autre gestionnaire de paquets, remplacez `npx` par l’une de ces commandes. Le nouveau projet utilise alors aussi ce gestionnaire, et la commande affiche les étapes suivantes qui lui correspondent.

| Gestionnaire de paquets | Commande                           |
| ----------------------- | ---------------------------------- |
| pnpm                    | `pnpm dlx pw-booty-strap my-tests` |
| Yarn 2 ou plus récent   | `yarn dlx pw-booty-strap my-tests` |
| Bun                     | `bunx pw-booty-strap my-tests`     |

Yarn 1 n’a pas de `dlx` : utilisez `npx pw-booty-strap my-tests --package-manager yarn`.

### Tout installer d’un coup {#install-everything-at-once}

`--install` installe les paquets, télécharge les navigateurs choisis et, avec `--pom` ou `--api`, génère les premiers fichiers. Il affiche chaque commande et n’exécute pas vos tests. Pour voir d’abord les commandes, ajoutez `--dry-run`.

Sans `--install`, rien n’est installé. La commande affiche les étapes, que vous exécutez vous-même :

```sh
npx pw-booty-strap my-tests

cd my-tests
npm install
npx playwright install chromium
npm test
```

Si une étape de `--install` échoue, tout s’arrête avec le code de sortie 1, vos fichiers sont conservés et les étapes restantes sont affichées. Sous Linux, les navigateurs peuvent avoir besoin de bibliothèques système, qui ne sont pas installées. Playwright le signale, et `npx playwright install-deps` les ajoute.

## Écrire un test de votre propre site {#write-a-test-of-your-own-site}

Si vous avez créé le projet avec `--url https://your-site.example`, l’étape 1 est déjà faite.

1. Dans `playwright.config.ts`, trouvez la ligne `baseURL` en commentaire sous `use`. Retirez `//` et indiquez l’adresse de votre site. Gardez vos autres réglages.

    ```ts
    // playwright.config.ts, showing only the line to change
    export default defineConfig({
        use: {
            baseURL: 'https://your-site.example',
        },
    });
    ```

2. Créez `tests/home.spec.ts` :

    ```ts
    import { expect, test } from '@playwright/test';

    test('the home page has a title', async ({ page }) => {
        await page.goto('/'); // the address is `baseURL` followed by this path
        await expect(page).toHaveTitle(/.+/);
    });
    ```

3. Si votre site tourne sur votre propre machine, démarrez-le. Lancez ensuite le test :

    ```sh
    npx playwright test tests/home.spec.ts
    ```

Playwright indique que le test a réussi : votre site s’est ouvert et possède un titre. À vous de l’adapter. Remplacez `/.+/` par des mots de votre titre, comme `/Acme/`, et ajoutez une étape que font vos utilisateurs, avec `page.getByRole` pour trouver ce sur quoi ils cliquent. Avec un autre gestionnaire de paquets, utilisez sa commande à la place de `npx`, comme `pnpm exec`, `yarn` ou `bunx`.

### L’adresse de votre site {#the-address-of-your-site}

`--url` écrit seulement l’adresse dans votre configuration. Il n’ouvre pas le site et ne change pas la destination des requêtes de vos tests d’API : celle-ci dépend du [`baseUrl`](api-testing.md) de chaque API.

- Donnez l’adresse complète, avec `https://` ou `http://`.
- N’y mettez ni nom d’utilisateur, ni mot de passe, ni rien à partir d’un `?` ou d’un `#`. La configuration est un fichier que vous partagez. Pour un site protégé par la fenêtre de connexion du navigateur, utilisez [`httpCredentials`](https://playwright.dev/docs/api/class-testoptions#test-options-http-credentials) de Playwright et lisez le mot de passe dans une variable d’environnement.
- Si l’adresse contient un chemin, comme `https://example.com/shop/`, ouvrez les pages avec `./login`. Playwright comprend `/login` comme `https://example.com/login`.

## Faire écrire vos tests {#get-tests-written-for-you}

Avec `--pom`, le paquet peut écrire les premiers tests d’une page. Indiquez l’adresse de votre site, et l’une de ses pages à la place de `/login`. Si le site tourne sur votre propre machine, démarrez-le d’abord. Si vous avez déjà un dossier `my-tests`, choisissez un autre nom.

1. Créez le projet, puis une ébauche de page object à partir de la page :

    ```sh
    npx pw-booty-strap my-tests --pom --url https://your-site.example --install

    cd my-tests
    npx pw-booty-strap draft /login
    ```

2. Collez la ligne `export` affichée par `draft` à la fin de `tests/pages/index.ts`.
3. Ouvrez le nouveau fichier dans `tests/pages/`. Les noms qu’il contient viennent de la page : vérifiez qu’aucun n’est privé avant de l’enregistrer dans Git.
4. Faites écrire les tests, puis lancez-les :

    ```sh
    npm run ui:generate
    npm test
    ```

Les tests vérifient que la page s’ouvre, affiche ses éléments et tient sur un petit écran, que ses liens fonctionnent, ainsi que son accessibilité, sa vitesse et son SEO. Si l’un d’eux échoue, il a peut-être trouvé quelque chose à améliorer sur votre page. Voir [Tests d’interface générés](generated-ui-tests.md) pour savoir ce qui est testé et comment en désactiver des parties, et [Ébaucher une page](page-objects.md#draft-a-page-from-your-site) pour les pages qui demandent une connexion.

Si vous avez déjà un projet sans `--pom`, exécutez-y `npx pw-booty-strap add pom` au lieu de l’étape 1, suivez [ce qui s’affiche](existing-projects.md), puis lancez `draft`.

## Étapes suivantes {#next-steps}

- Organiser les tests d’interface : [Page objects](page-objects.md).
- Ajouter une couche à ce projet : [Projets existants](existing-projects.md).
- Tester votre backend : [Tests d’API](api-testing.md).
- N’exécuter que certains tests : [Tags](tags.md).
- Vérifier vos pages : [Accessibilité](accessibility.md) et [Lighthouse](lighthouse.md).
- Se connecter avec différents utilisateurs : [Authentification](authentication.md).
- Exécuter en CI : [CI et débogage](ci-and-debugging.md).
- Voir un projet de test terminé : [Exemples](examples.md).

## Ce que vous obtenez {#what-you-get}

```text
package.json            scripts: test, test:ui, typecheck, install:browsers
playwright.config.ts    one project per chosen browser, and more by tag with --pom or --api
tsconfig.json           strict, noEmit
tests/example.spec.ts   self-contained example that passes offline
.gitignore
```

`--package-manager yarn` ajoute aussi `.yarnrc.yml`. Les options ajoutent ces fichiers :

| Option   | Fichiers                                                                                                                                           |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--pom`  | `tests/pages/example.page.ts`, `tests/pages/index.ts`, `tests/pages/page-data.ts`, `tests/example-pom.spec.ts` et `ui` dans `playwright.config.ts` |
| `--api`  | `docs/api-schema/` et `api` dans `playwright.config.ts`                                                                                            |
| `--auth` | `tests/auth/identities.ts`, `tests/auth/example-auth.spec.ts`                                                                                      |

`--pom` et `--api` ajoutent aussi `tests/tags.ts` et des projets Playwright qui choisissent les tests par [tag](tags.md). Le projet `api` (avec `--api`) et les projets `accessibility` et `lighthouse` (avec `--pom`) exécutent leurs tests une seule fois. Les projets de navigateur exécutent tout le reste. `--pom` ajoute également [`@axe-core/playwright`](accessibility.md) et [`lighthouse`](lighthouse.md) à `devDependencies`, et un interrupteur pour chaque vérification à `playwright.config.ts`.

Les fichiers générés sont du Playwright ordinaire, et vous pouvez les modifier.

Un projet créé avec `--api` ou `--auth` désactive les traces et le rapport HTML, car les deux peuvent contenir des jetons : voir [Traces et rapports](ci-and-debugging.md#traces-and-reports).

## Sûr par défaut {#safe-by-default}

Les fichiers existants ne sont jamais écrasés. Si l’un des fichiers cibles, ou un `playwright.config.*`, existe déjà, rien n’est écrit et les conflits sont listés. Utilisez `--dry-run` pour vérifier d’abord.

## Ajouter à un projet existant {#add-to-an-existing-project}

Dans un projet qui a un `package.json`, `pw-booty-strap add pom api auth` ajoute les couches que vous nommez et n’écrase rien : voir [Projets existants](existing-projects.md).

## Options {#options}

Exécutez chaque commande avec `npx`, ou l’équivalent de votre gestionnaire de paquets. `[directory]` est par défaut le dossier courant, et toutes les commandes acceptent `--help`.

| Commande ou option                                 | Signification                                                                                                                                     |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`pw-booty-strap [directory]`**                   | Créer un projet.                                                                                                                                  |
| `--browsers`, `-b <chromium,firefox,webkit>`       | Navigateurs à configurer. Par défaut `chromium`.                                                                                                  |
| `--package-manager`, `-p <bun\|npm\|pnpm\|yarn>`   | Par défaut : le gestionnaire de paquets qui a lancé la commande, sinon `npm`.                                                                     |
| `--url <address>`                                  | Le site à tester, comme `https://staging.example.com`. Définit `baseURL`. Voir [L’adresse de votre site](#the-address-of-your-site).              |
| `--install`                                        | Installer aussi les paquets et les navigateurs, puis générer. Voir [Tout installer d’un coup](#install-everything-at-once).                       |
| `--pom`                                            | Ajouter des page objects, des tests d’interface générés et des vérifications d’accessibilité et Lighthouse. Voir [Page objects](page-objects.md). |
| `--api`                                            | Ajouter la prise en charge typée d’OpenAPI. Voir [Tests d’API](api-testing.md).                                                                   |
| `--auth`                                           | Ajouter la gestion des jetons. Voir [Authentification](authentication.md).                                                                        |
| `--dry-run`, `-n`                                  | Chercher les conflits et lister les fichiers qui seraient créés. N’écrit rien.                                                                    |
| `--verbose`                                        | Messages de diagnostic. Voir [Dépannage](troubleshooting.md#debugging).                                                                           |
| `--help`, `-h`                                     | Afficher l’aide.                                                                                                                                  |
| `--version`                                        | Afficher la version.                                                                                                                              |
| **`pw-booty-strap add <layers> [directory]`**      | Ajouter `pom`, `api`, `auth` ou plusieurs d’entre eux à un projet existant. Voir [Projets existants](existing-projects.md).                       |
| `--package-manager`, `-p <bun\|npm\|pnpm\|yarn>`   | Les commandes à afficher. Par défaut : celles du gestionnaire dont le projet a le fichier de verrouillage.                                        |
| `--url <address>`                                  | Le site à tester. Va dans la configuration si `add` en crée une ; sinon, il est affiché comme un réglage à ajouter.                               |
| `--install`                                        | Installer aussi les paquets, mais pas les navigateurs.                                                                                            |
| `--dry-run`, `-n`                                  | Chercher les conflits et lister les fichiers. N’écrit rien.                                                                                       |
| `--verbose`                                        | Messages de diagnostic.                                                                                                                           |
| `--help`, `-h`                                     | Afficher l’aide.                                                                                                                                  |
| **`pw-booty-strap generate`**                      | Exécuter `generate-api`, puis `generate-ui`, selon ce que contient votre configuration. Voir [Tout générer](#generate-everything).                |
| `--offline`, `--project <name>`, `--config <path>` | Comme pour les deux commandes ci-dessous.                                                                                                         |
| `--verbose`                                        | Messages de diagnostic.                                                                                                                           |
| `--help`, `-h`                                     | Afficher l’aide.                                                                                                                                  |
| **`pw-booty-strap generate-api`**                  | Écrire les clients d’API typés, et des tests si `generateTests` est activé.                                                                       |
| `--offline`                                        | Utiliser les copies enregistrées du schéma au lieu de le télécharger.                                                                             |
| `--config <path>`                                  | La configuration Playwright avec vos API. Par défaut `playwright.config.ts`, ou `.js`, `.mts`, etc.                                               |
| `--verbose`                                        | Messages de diagnostic.                                                                                                                           |
| `--help`, `-h`                                     | Afficher l’aide.                                                                                                                                  |
| **`pw-booty-strap generate-ui`**                   | Écrire des tests pour vos page objects. Voir [Tests d’interface générés](generated-ui-tests.md).                                                  |
| `--config <path>`                                  | La configuration Playwright. Par défaut `playwright.config.ts`, ou `.js`, `.mts`, etc.                                                            |
| `--project <name>`                                 | Le projet Playwright dans lequel ouvrir les pages. Par défaut : le premier qui exécute des tests `@ui`.                                           |
| `--verbose`                                        | Messages de diagnostic.                                                                                                                           |
| `--help`, `-h`                                     | Afficher l’aide.                                                                                                                                  |
| **`pw-booty-strap draft <address>`**               | Écrire un premier page object à partir d’une page en ligne. Voir [Ébaucher une page](page-objects.md#draft-a-page-from-your-site).                |
| `--name <name>`                                    | Le nom du page object. Par défaut : tiré de l’adresse.                                                                                            |
| `--identity <name>`                                | Qui ouvre la page : l’une de vos identités.                                                                                                       |
| `--project <name>`, `--config <path>`              | Comme pour `generate-ui`.                                                                                                                         |
| `--verbose`                                        | Messages de diagnostic.                                                                                                                           |
| `--help`, `-h`                                     | Afficher l’aide.                                                                                                                                  |
| **`pw-booty-strap clean-up`**                      | Supprimer ce que des exécutions interrompues ont laissé. Voir [Nettoyage](cleaning-up.md).                                                        |
| `--dry-run`, `-n`                                  | Lister ce qui reste, sans rien supprimer.                                                                                                         |
| `--config <path>`                                  | La configuration Playwright avec vos API. Par défaut `playwright.config.ts`, ou `.js`, `.mts`, etc.                                               |
| `--help`, `-h`                                     | Afficher l’aide.                                                                                                                                  |

## Tout générer {#generate-everything}

Une seule commande écrit d’abord le client d’API, puis les tests d’interface, qui peuvent l’utiliser :

```sh
npx pw-booty-strap generate
```

- Elle exécute la partie API si votre configuration a `api`, et la partie interface si elle a `ui`. Elle indique ce qu’elle saute.
- Si la partie API échoue, elle s’arrête.
- Démarrez d’abord votre site, sauf si la configuration a un `webServer`.

Un projet créé avec `--api` et `--pom` l’a comme script : `npm run generate`. Les deux sections suivantes expliquent chaque partie et comment l’exécuter seule.

## Générer le client d’API {#generate-the-api-client}

`--api` ajoute un script `api:generate` à `package.json`. Exécutez-le avant le premier test, puis après chaque changement de la configuration ou du schéma :

```sh
npm run api:generate
npm run api:generate -- --offline   # use the saved schema snapshots
```

Il exécute `pw-booty-strap generate-api`, dont les [options](#options) sont ci-dessus, avec Node 22.18 ou plus récent, ou avec Bun. Il a besoin de `zod` et des paquets générateurs `@hey-api/*`. Ces derniers sont des dépendances facultatives, que seuls `--api` et `add api` installent : `--api` les inscrit dans `package.json`, et `add api` les met dans la commande d’installation qu’il affiche.

## Générer les tests d’interface {#generate-the-ui-tests}

`--pom` ajoute un script `ui:generate`, qui écrit des tests pour vos page objects dans `tests/generated/ui/`. Démarrez d’abord votre site, sauf si la configuration a un `webServer` :

```sh
npm run ui:generate
```

Voir [Tests d’interface générés](generated-ui-tests.md).
