---
description: Crea un proyecto de Playwright Test con un solo comando y escribe una prueba de tu propio sitio.
---

# Empezar

Crea con un solo comando un proyecto de Playwright Test que funciona y escribe después una prueba de tu propio sitio. [Volver al índice](README.md).

## Antes de elegir {#before-you-choose}

`npm init playwright` es el punto de partida del propio Playwright. Ofrece TypeScript o JavaScript, puede añadir un flujo de trabajo de GitHub Actions y puede instalar los navegadores. Si solo necesitas una configuración y pruebas de ejemplo, úsalo.

Este paquete añade tres capas opcionales sobre el ejecutor de pruebas estándar:

| Capa           | Opción   | Se importa de         | Guía                               |
| -------------- | -------- | --------------------- | ---------------------------------- |
| Page objects   | `--pom`  | `pw-booty-strap/pom`  | [Page objects](page-objects.md)    |
| Pruebas de API | `--api`  | `pw-booty-strap/api`  | [Pruebas de API](api-testing.md)   |
| Autenticación  | `--auth` | `pw-booty-strap/auth` | [Autenticación](authentication.md) |

Puedes escribir tus pruebas en TypeScript o JavaScript. Un proyecto nuevo usa TypeScript, así que, para JavaScript, [añade las capas](existing-projects.md#javascript-projects) a un proyecto tuyo.

No es la opción adecuada para la biblioteca de bajo nivel `playwright`, las pruebas de componentes ni Yarn Plug'n'Play. Todavía no ha llegado a la versión 1.0 (consulta [Estabilidad](stability.md)) y no escribe un flujo de trabajo de CI. Solo instala paquetes y navegadores cuando se lo pides con [`--install`](#install-everything-at-once).

## Requisitos {#requirements}

- Node.js 22.18 o posterior, con el que se ejecuta la línea de comandos. `generate-api` y `generate-ui` también funcionan con Bun.
- npm, pnpm, yarn o bun para el proyecto que generes.

Las versiones probadas están en [Versiones compatibles](stability.md#supported-versions).

## Crear un proyecto {#create-a-project}

```sh
npx pw-booty-strap my-tests --install

cd my-tests
npm test
```

El proyecto nuevo tiene una prueba de ejemplo, que pasa sin conexión a la red. Para usar más navegadores además de Chromium, añade `--browsers chromium,firefox,webkit`. Si no das un nombre de carpeta, el proyecto se crea en la carpeta actual.

Con otro gestor de paquetes, cambia `npx` por uno de estos. El proyecto nuevo también usará ese gestor, y el comando mostrará los pasos siguientes que correspondan.

| Gestor de paquetes | Comando                            |
| ------------------ | ---------------------------------- |
| pnpm               | `pnpm dlx pw-booty-strap my-tests` |
| Yarn 2 o posterior | `yarn dlx pw-booty-strap my-tests` |
| Bun                | `bunx pw-booty-strap my-tests`     |

Yarn 1 no tiene `dlx`, así que usa `npx pw-booty-strap my-tests --package-manager yarn`.

### Instalarlo todo de una vez {#install-everything-at-once}

`--install` instala los paquetes, descarga los navegadores que hayas elegido y, con `--pom` o `--api`, genera los primeros archivos. Muestra cada comando y no ejecuta tus pruebas. Para ver antes los comandos, añade `--dry-run`.

Sin `--install` no se instala nada. El comando muestra los pasos para que los ejecutes tú:

```sh
npx pw-booty-strap my-tests

cd my-tests
npm install
npx playwright install chromium
npm test
```

Si falla un paso de `--install`, se detiene con el código de salida 1, conserva tus archivos y muestra los pasos que faltan. En Linux, los navegadores pueden necesitar bibliotecas del sistema, que no se instalan. Playwright te avisa, y `npx playwright install-deps` las añade.

## Escribir una prueba de tu propio sitio {#write-a-test-of-your-own-site}

Si creaste el proyecto con `--url https://your-site.example`, el paso 1 ya está hecho.

1. En `playwright.config.ts`, busca la línea `baseURL` comentada dentro de `use`. Quita `//` y pon la dirección de tu sitio. Conserva el resto de tus ajustes.

    ```ts
    // playwright.config.ts, showing only the line to change
    export default defineConfig({
        use: {
            baseURL: 'https://your-site.example',
        },
    });
    ```

2. Crea `tests/home.spec.ts`:

    ```ts
    import { expect, test } from '@playwright/test';

    test('the home page has a title', async ({ page }) => {
        await page.goto('/'); // the address is `baseURL` followed by this path
        await expect(page).toHaveTitle(/.+/);
    });
    ```

3. Si tu sitio se ejecuta en tu propio equipo, inícialo. Después, ejecuta la prueba:

    ```sh
    npx playwright test tests/home.spec.ts
    ```

Playwright indica que la prueba ha pasado: tu sitio se ha abierto y tiene un título. Ahora hazla tuya. Cambia `/.+/` por palabras de tu título, como `/Acme/`, y añade un paso que den tus usuarios, con `page.getByRole` para encontrar lo que pulsan. Con otro gestor de paquetes, usa su comando en lugar de `npx`, como `pnpm exec`, `yarn` o `bunx`.

### La dirección de tu sitio {#the-address-of-your-site}

`--url` solo escribe la dirección en tu configuración. No abre el sitio ni cambia adónde envían las peticiones tus pruebas de API: eso lo decide el [`baseUrl`](api-testing.md) de cada API.

- Escribe la dirección completa, con `https://` o `http://`.
- No incluyas nombres de usuario, contraseñas ni nada a partir de un `?` o un `#`. La configuración es un archivo que compartes. Para un sitio protegido por la ventana de acceso del navegador, usa [`httpCredentials`](https://playwright.dev/docs/api/class-testoptions#test-options-http-credentials) de Playwright y lee la contraseña de una variable de entorno.
- Si la dirección tiene una ruta, como `https://example.com/shop/`, abre las páginas con `./login`. Playwright interpreta `/login` como `https://example.com/login`.

## Obtener pruebas ya escritas {#get-tests-written-for-you}

Con `--pom`, el paquete puede escribir las primeras pruebas de una página. Pon la dirección de tu sitio, y una de sus páginas en lugar de `/login`. Si el sitio se ejecuta en tu propio equipo, inícialo antes. Si ya tienes una carpeta `my-tests`, elige otro nombre.

1. Crea el proyecto y un borrador de page object a partir de la página:

    ```sh
    npx pw-booty-strap my-tests --pom --url https://your-site.example --install

    cd my-tests
    npx pw-booty-strap draft /login
    ```

2. Pega la línea `export` que muestra `draft` al final de `tests/pages/index.ts`.
3. Abre el archivo nuevo de `tests/pages/`. Los nombres que contiene vienen de la página, así que comprueba que ninguno sea privado antes de confirmarlo en Git.
4. Genera las pruebas y ejecútalas:

    ```sh
    npm run ui:generate
    npm test
    ```

Las pruebas comprueban que la página se abre, muestra sus partes y cabe en una pantalla pequeña, que sus enlaces funcionan, y también su accesibilidad, velocidad y SEO. Si una falla, puede que haya encontrado algo que mejorar en tu página. Consulta [Pruebas de interfaz generadas](generated-ui-tests.md) para saber qué se prueba y cómo desactivar partes, y [Crear un borrador de una página](page-objects.md#draft-a-page-from-your-site) para las páginas que requieren iniciar sesión.

Si ya tienes un proyecto sin `--pom`, ejecuta en él `npx pw-booty-strap add pom` en lugar del paso 1, sigue [lo que muestra](existing-projects.md) y ejecuta después `draft`.

## Siguientes pasos {#next-steps}

- Organizar las pruebas de interfaz: [Page objects](page-objects.md).
- Añadir una capa a este proyecto: [Proyectos existentes](existing-projects.md).
- Probar tu backend: [Pruebas de API](api-testing.md).
- Ejecutar solo algunas pruebas: [Etiquetas](tags.md).
- Comprobar tus páginas: [Accesibilidad](accessibility.md) y [Lighthouse](lighthouse.md).
- Iniciar sesión con distintos usuarios: [Autenticación](authentication.md).
- Ejecutar en CI: [CI y depuración](ci-and-debugging.md).
- Ver un proyecto de pruebas terminado: [Ejemplos](examples.md).

## Qué obtienes {#what-you-get}

```text
package.json            scripts: test, test:ui, typecheck, install:browsers
playwright.config.ts    one project per chosen browser, and more by tag with --pom or --api
tsconfig.json           strict, noEmit
tests/example.spec.ts   self-contained example that passes offline
.gitignore
```

`--package-manager yarn` añade también `.yarnrc.yml`. Las opciones añaden estos archivos:

| Opción   | Archivos                                                                                                                                        |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `--pom`  | `tests/pages/example.page.ts`, `tests/pages/index.ts`, `tests/pages/page-data.ts`, `tests/example-pom.spec.ts` y `ui` en `playwright.config.ts` |
| `--api`  | `docs/api-schema/` y `api` en `playwright.config.ts`                                                                                            |
| `--auth` | `tests/auth/identities.ts`, `tests/auth/example-auth.spec.ts`                                                                                   |

`--pom` y `--api` añaden también `tests/tags.ts` y proyectos de Playwright que eligen las pruebas por [etiqueta](tags.md). El proyecto `api` (con `--api`) y los proyectos `accessibility` y `lighthouse` (con `--pom`) ejecutan sus pruebas una sola vez. Los proyectos de navegador ejecutan todo lo demás. `--pom` añade además [`@axe-core/playwright`](accessibility.md) y [`lighthouse`](lighthouse.md) a `devDependencies`, y un interruptor para cada comprobación a `playwright.config.ts`.

Los archivos generados son Playwright normal y puedes editarlos.

Un proyecto creado con `--api` o `--auth` desactiva las trazas y el informe HTML, porque ambos pueden guardar tokens: consulta [Trazas e informes](ci-and-debugging.md#traces-and-reports).

## Seguro por defecto {#safe-by-default}

Los archivos existentes nunca se sobrescriben. Si ya existe alguno de los archivos de destino, o cualquier `playwright.config.*`, no se escribe nada y se muestra la lista de conflictos. Usa `--dry-run` para comprobarlo antes.

## Añadir a un proyecto existente {#add-to-an-existing-project}

En un proyecto que tenga `package.json`, `pw-booty-strap add pom api auth` añade las capas que nombres y no sobrescribe nada: consulta [Proyectos existentes](existing-projects.md).

## Opciones {#options}

Ejecuta cada comando con `npx` o el equivalente de tu gestor de paquetes. `[directory]` es, por defecto, la carpeta actual, y todos los comandos aceptan `--help`.

| Comando u opción                                   | Significado                                                                                                                                                       |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`pw-booty-strap [directory]`**                   | Crear un proyecto.                                                                                                                                                |
| `--browsers`, `-b <chromium,firefox,webkit>`       | Navegadores que se configuran. Por defecto, `chromium`.                                                                                                           |
| `--package-manager`, `-p <bun\|npm\|pnpm\|yarn>`   | Por defecto, el gestor de paquetes que ejecutó el comando o, si no, `npm`.                                                                                        |
| `--url <address>`                                  | El sitio que se prueba, como `https://staging.example.com`. Establece `baseURL`. Consulta [La dirección de tu sitio](#the-address-of-your-site).                  |
| `--install`                                        | Instalar también los paquetes y navegadores, y generar después. Consulta [Instalarlo todo de una vez](#install-everything-at-once).                               |
| `--pom`                                            | Añadir page objects, pruebas de interfaz generadas y comprobaciones de accesibilidad y Lighthouse. Consulta [Page objects](page-objects.md).                      |
| `--api`                                            | Añadir compatibilidad tipada con OpenAPI. Consulta [Pruebas de API](api-testing.md).                                                                              |
| `--auth`                                           | Añadir la gestión de tokens. Consulta [Autenticación](authentication.md).                                                                                         |
| `--dry-run`, `-n`                                  | Buscar conflictos y mostrar los archivos que se crearían. No escribe nada.                                                                                        |
| `--verbose`                                        | Mensajes de diagnóstico. Consulta [Solución de problemas](troubleshooting.md#debugging).                                                                          |
| `--help`, `-h`                                     | Mostrar la ayuda.                                                                                                                                                 |
| `--version`                                        | Mostrar la versión.                                                                                                                                               |
| **`pw-booty-strap add <layers> [directory]`**      | Añadir `pom`, `api`, `auth` o varias de ellas a un proyecto que ya tienes. Consulta [Proyectos existentes](existing-projects.md).                                 |
| `--package-manager`, `-p <bun\|npm\|pnpm\|yarn>`   | Qué comandos se muestran. Por defecto, los del gestor cuyo archivo de bloqueo tenga el proyecto.                                                                  |
| `--url <address>`                                  | El sitio que se prueba. Va en la configuración si `add` crea una; si no, se muestra como un ajuste que debes añadir.                                              |
| `--install`                                        | Instalar también los paquetes, pero no los navegadores.                                                                                                           |
| `--dry-run`, `-n`                                  | Buscar conflictos y mostrar los archivos. No escribe nada.                                                                                                        |
| `--verbose`                                        | Mensajes de diagnóstico.                                                                                                                                          |
| `--help`, `-h`                                     | Mostrar la ayuda.                                                                                                                                                 |
| **`pw-booty-strap generate`**                      | Ejecutar `generate-api` y después `generate-ui`, según lo que indique tu configuración. Consulta [Generarlo todo](#generate-everything).                          |
| `--offline`, `--project <name>`, `--config <path>` | Como en los dos comandos siguientes.                                                                                                                              |
| `--verbose`                                        | Mensajes de diagnóstico.                                                                                                                                          |
| `--help`, `-h`                                     | Mostrar la ayuda.                                                                                                                                                 |
| **`pw-booty-strap generate-api`**                  | Escribir los clientes de API tipados, y pruebas si `generateTests` está activado.                                                                                 |
| `--offline`                                        | Usar las copias guardadas del esquema en lugar de descargarlo.                                                                                                    |
| `--config <path>`                                  | La configuración de Playwright con tus API. Por defecto, `playwright.config.ts`, o `.js`, `.mts`, etc.                                                            |
| `--verbose`                                        | Mensajes de diagnóstico.                                                                                                                                          |
| `--help`, `-h`                                     | Mostrar la ayuda.                                                                                                                                                 |
| **`pw-booty-strap generate-ui`**                   | Escribir pruebas para tus page objects. Consulta [Pruebas de interfaz generadas](generated-ui-tests.md).                                                          |
| `--config <path>`                                  | La configuración de Playwright. Por defecto, `playwright.config.ts`, o `.js`, `.mts`, etc.                                                                        |
| `--project <name>`                                 | El proyecto de Playwright en el que se abren las páginas. Por defecto, el primero que ejecute pruebas `@ui`.                                                      |
| `--verbose`                                        | Mensajes de diagnóstico.                                                                                                                                          |
| `--help`, `-h`                                     | Mostrar la ayuda.                                                                                                                                                 |
| **`pw-booty-strap draft <address>`**               | Escribir un primer page object a partir de una página en funcionamiento. Consulta [Crear un borrador de una página](page-objects.md#draft-a-page-from-your-site). |
| `--name <name>`                                    | El nombre del page object. Por defecto, se toma de la dirección.                                                                                                  |
| `--identity <name>`                                | Quién abre la página: una de tus identidades.                                                                                                                     |
| `--project <name>`, `--config <path>`              | Como en `generate-ui`.                                                                                                                                            |
| `--verbose`                                        | Mensajes de diagnóstico.                                                                                                                                          |
| `--help`, `-h`                                     | Mostrar la ayuda.                                                                                                                                                 |
| **`pw-booty-strap clean-up`**                      | Borrar lo que dejaron las ejecuciones interrumpidas. Consulta [Limpieza](cleaning-up.md).                                                                         |
| `--dry-run`, `-n`                                  | Mostrar lo que queda, sin borrar nada.                                                                                                                            |
| `--config <path>`                                  | La configuración de Playwright con tus API. Por defecto, `playwright.config.ts`, o `.js`, `.mts`, etc.                                                            |
| `--help`, `-h`                                     | Mostrar la ayuda.                                                                                                                                                 |

## Generarlo todo {#generate-everything}

Un solo comando escribe primero el cliente de API y después las pruebas de interfaz, que pueden usarlo:

```sh
npx pw-booty-strap generate
```

- Ejecuta la parte de API si tu configuración tiene `api`, y la de interfaz si tiene `ui`. Indica lo que omite.
- Si falla la parte de API, se detiene.
- Inicia antes tu sitio, salvo que la configuración tenga un `webServer`.

Un proyecto creado con `--api` y `--pom` lo tiene como script: `npm run generate`. Los dos apartados siguientes explican cada parte y cómo ejecutarla por separado.

## Generar el cliente de API {#generate-the-api-client}

`--api` añade un script `api:generate` a `package.json`. Ejecútalo antes de la primera prueba y cada vez que cambies la configuración o el esquema:

```sh
npm run api:generate
npm run api:generate -- --offline   # use the saved schema snapshots
```

Ejecuta `pw-booty-strap generate-api`, cuyas [opciones](#options) están más arriba, con Node 22.18 o posterior, o con Bun. Necesita `zod` y los paquetes generadores `@hey-api/*`. Estos últimos son dependencias opcionales, así que solo los instalan `--api` y `add api`: `--api` los incluye en `package.json`, y `add api` los pone en el comando de instalación que muestra.

## Generar las pruebas de interfaz {#generate-the-ui-tests}

`--pom` añade un script `ui:generate`, que escribe pruebas para tus page objects en `tests/generated/ui/`. Inicia antes tu sitio, salvo que la configuración tenga un `webServer`:

```sh
npm run ui:generate
```

Consulta [Pruebas de interfaz generadas](generated-ui-tests.md).
