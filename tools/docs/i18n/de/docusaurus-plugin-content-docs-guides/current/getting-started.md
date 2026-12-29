---
description: Erstelle mit einem Befehl ein Playwright-Test-Projekt und schreibe dann einen Test für deine eigene Website.
---

# Erste Schritte

Erstelle mit einem Befehl ein funktionierendes Playwright-Test-Projekt und schreibe dann einen Test für deine eigene Website. [Zurück zur Übersicht](README.md).

## Bevor du dich entscheidest {#before-you-choose}

`npm init playwright` ist der eigene Einstieg von Playwright. Er bietet TypeScript oder JavaScript, kann einen GitHub-Actions-Workflow hinzufügen und die Browser installieren. Wenn dir eine Konfiguration und Beispieltests reichen, nimm ihn.

Dieses Paket ergänzt den normalen Test-Runner um drei optionale Schichten:

| Schicht           | Option   | Import aus            | Anleitung                              |
| ----------------- | -------- | --------------------- | -------------------------------------- |
| Page Objects      | `--pom`  | `pw-booty-strap/pom`  | [Page Objects](page-objects.md)        |
| API-Tests         | `--api`  | `pw-booty-strap/api`  | [API-Tests](api-testing.md)            |
| Authentifizierung | `--auth` | `pw-booty-strap/auth` | [Authentifizierung](authentication.md) |

Du kannst deine Tests in TypeScript oder JavaScript schreiben. Ein neues Projekt verwendet TypeScript. Für JavaScript [füge die Schichten](existing-projects.md#javascript-projects) einem eigenen Projekt hinzu.

Für die Low-Level-Bibliothek `playwright`, Komponententests oder Yarn Plug'n'Play ist es nicht die richtige Wahl. Es hat Version 1.0 noch nicht erreicht (siehe [Stabilität](stability.md)) und schreibt keinen CI-Workflow. Pakete und Browser installiert es nur, wenn du es mit [`--install`](#install-everything-at-once) verlangst.

## Voraussetzungen {#requirements}

- Node.js 22.18 oder neuer, womit die Kommandozeile läuft. `generate-api` und `generate-ui` laufen auch mit Bun.
- npm, pnpm, yarn oder bun für das Projekt, das du generierst.

Die getesteten Versionen stehen unter [Unterstützte Versionen](stability.md#supported-versions).

## Ein Projekt erstellen {#create-a-project}

```sh
npx pw-booty-strap my-tests --install

cd my-tests
npm test
```

Das neue Projekt enthält einen Beispieltest, der ohne Netzwerk erfolgreich ist. Für weitere Browser neben Chromium ergänze `--browsers chromium,firefox,webkit`. Wenn du keinen Ordnernamen angibst, landet das Projekt im aktuellen Ordner.

Mit einem anderen Paketmanager ersetze `npx` durch einen dieser Befehle. Das neue Projekt verwendet dann ebenfalls diesen Paketmanager, und der Befehl zeigt die passenden nächsten Schritte.

| Paketmanager      | Befehl                             |
| ----------------- | ---------------------------------- |
| pnpm              | `pnpm dlx pw-booty-strap my-tests` |
| Yarn 2 oder neuer | `yarn dlx pw-booty-strap my-tests` |
| Bun               | `bunx pw-booty-strap my-tests`     |

Yarn 1 hat kein `dlx`. Verwende dort `npx pw-booty-strap my-tests --package-manager yarn`.

### Alles auf einmal installieren {#install-everything-at-once}

`--install` installiert die Pakete, lädt die gewählten Browser herunter und generiert mit `--pom` oder `--api` die ersten Dateien. Es zeigt jeden Befehl an und führt deine Tests nicht aus. Um die Befehle vorher zu sehen, ergänze `--dry-run`.

Ohne `--install` wird nichts installiert. Der Befehl zeigt dir die Schritte, die du selbst ausführst:

```sh
npx pw-booty-strap my-tests

cd my-tests
npm install
npx playwright install chromium
npm test
```

Schlägt ein Schritt von `--install` fehl, endet der Befehl mit Exit-Code 1, behält deine Dateien und zeigt die restlichen Schritte. Unter Linux brauchen Browser manchmal Systembibliotheken, die nicht installiert werden. Playwright weist darauf hin, und `npx playwright install-deps` ergänzt sie.

## Einen Test für deine eigene Website schreiben {#write-a-test-of-your-own-site}

Wenn du das Projekt mit `--url https://your-site.example` erstellt hast, ist Schritt 1 schon erledigt.

1. Suche in `playwright.config.ts` unter `use` die auskommentierte Zeile `baseURL`. Entferne `//` und trage die Adresse deiner Website ein. Behalte deine übrigen Einstellungen.

    ```ts
    // playwright.config.ts, showing only the line to change
    export default defineConfig({
        use: {
            baseURL: 'https://your-site.example',
        },
    });
    ```

2. Erstelle `tests/home.spec.ts`:

    ```ts
    import { expect, test } from '@playwright/test';

    test('the home page has a title', async ({ page }) => {
        await page.goto('/'); // the address is `baseURL` followed by this path
        await expect(page).toHaveTitle(/.+/);
    });
    ```

3. Wenn deine Website auf deinem eigenen Rechner läuft, starte sie. Führe dann den Test aus:

    ```sh
    npx playwright test tests/home.spec.ts
    ```

Playwright meldet den Test als erfolgreich: Deine Website hat sich geöffnet und hat einen Titel. Jetzt mach den Test zu deinem. Ersetze `/.+/` durch Wörter aus deinem Titel, etwa `/Acme/`, und ergänze einen Schritt, den deine Nutzer machen. Mit `page.getByRole` findest du, was sie anklicken. Mit einem anderen Paketmanager verwende dessen Befehl statt `npx`, etwa `pnpm exec`, `yarn` oder `bunx`.

### Die Adresse deiner Website {#the-address-of-your-site}

`--url` schreibt nur die Adresse in deine Konfiguration. Es öffnet die Website nicht und ändert auch nicht, wohin deine API-Tests Anfragen senden: Das bestimmt der [`baseUrl`](api-testing.md) der jeweiligen API.

- Gib die ganze Adresse an, mit `https://` oder `http://`.
- Lass Benutzernamen, Passwörter und alles ab einem `?` oder `#` weg. Die Konfiguration ist eine Datei, die du mit anderen teilst. Für eine Website hinter der Anmeldeabfrage des Browsers verwende [`httpCredentials`](https://playwright.dev/docs/api/class-testoptions#test-options-http-credentials) von Playwright und lies das Passwort aus einer Umgebungsvariablen.
- Hat die Adresse einen Pfad, etwa `https://example.com/shop/`, dann öffne Seiten mit `./login`. Playwright versteht `/login` als `https://example.com/login`.

## Tests schreiben lassen {#get-tests-written-for-you}

Mit `--pom` kann das Paket die ersten Tests einer Seite schreiben. Trage die Adresse deiner Website ein und statt `/login` eine ihrer Seiten. Wenn die Website auf deinem eigenen Rechner läuft, starte sie zuerst. Wenn du schon einen Ordner `my-tests` hast, wähle einen anderen Namen.

1. Erstelle das Projekt und aus der Seite einen Entwurf für ein Page Object:

    ```sh
    npx pw-booty-strap my-tests --pom --url https://your-site.example --install

    cd my-tests
    npx pw-booty-strap draft /login
    ```

2. Füge die `export`-Zeile, die `draft` ausgibt, am Ende von `tests/pages/index.ts` ein.
3. Öffne die neue Datei in `tests/pages/`. Die Namen darin stammen von der Seite. Prüfe vor dem Commit, dass keiner davon privat ist.
4. Lass die Tests schreiben und führe sie aus:

    ```sh
    npm run ui:generate
    npm test
    ```

Die Tests prüfen, ob sich die Seite öffnet, ihre Teile zeigt und auf einen kleinen Bildschirm passt, ob ihre Links funktionieren, und außerdem Barrierefreiheit, Geschwindigkeit und SEO. Schlägt einer fehl, hat er vielleicht etwas gefunden, das du an deiner Seite verbessern kannst. Unter [Generierte UI-Tests](generated-ui-tests.md) steht, was getestet wird und wie du Teile abschaltest, und unter [Eine Seite entwerfen](page-objects.md#draft-a-page-from-your-site), wie es mit Seiten hinter einer Anmeldung geht.

Wenn du schon ein Projekt ohne `--pom` hast, führe darin statt Schritt 1 `npx pw-booty-strap add pom` aus, folge [der Ausgabe](existing-projects.md) und starte dann `draft`.

## Nächste Schritte {#next-steps}

- UI-Tests ordnen: [Page Objects](page-objects.md).
- Diesem Projekt eine Schicht hinzufügen: [Bestehende Projekte](existing-projects.md).
- Dein Backend testen: [API-Tests](api-testing.md).
- Nur einige Tests ausführen: [Tags](tags.md).
- Deine Seiten prüfen: [Barrierefreiheit](accessibility.md) und [Lighthouse](lighthouse.md).
- Als verschiedene Nutzer anmelden: [Authentifizierung](authentication.md).
- In CI ausführen: [CI und Debugging](ci-and-debugging.md).
- Ein fertiges Testprojekt ansehen: [Beispiele](examples.md).

## Was du bekommst {#what-you-get}

```text
package.json            scripts: test, test:ui, typecheck, install:browsers
playwright.config.ts    one project per chosen browser, and more by tag with --pom or --api
tsconfig.json           strict, noEmit
tests/example.spec.ts   self-contained example that passes offline
.gitignore
```

`--package-manager yarn` ergänzt außerdem `.yarnrc.yml`. Die Optionen ergänzen diese Dateien:

| Option   | Dateien                                                                                                                                           |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--pom`  | `tests/pages/example.page.ts`, `tests/pages/index.ts`, `tests/pages/page-data.ts`, `tests/example-pom.spec.ts` und `ui` in `playwright.config.ts` |
| `--api`  | `docs/api-schema/` und `api` in `playwright.config.ts`                                                                                            |
| `--auth` | `tests/auth/identities.ts`, `tests/auth/example-auth.spec.ts`                                                                                     |

`--pom` und `--api` ergänzen außerdem `tests/tags.ts` und Playwright-Projekte, die Tests nach [Tag](tags.md) auswählen. Das Projekt `api` (mit `--api`) und die Projekte `accessibility` und `lighthouse` (mit `--pom`) führen ihre Tests einmal aus. Alles andere führen die Browser-Projekte aus. `--pom` ergänzt auch [`@axe-core/playwright`](accessibility.md) und [`lighthouse`](lighthouse.md) in `devDependencies` sowie einen Schalter für jede Prüfung in `playwright.config.ts`.

Die generierten Dateien sind normales Playwright, und du kannst sie bearbeiten.

Ein Projekt mit `--api` oder `--auth` schaltet Traces und den HTML-Bericht ab, weil beide Tokens enthalten können: siehe [Traces und Berichte](ci-and-debugging.md#traces-and-reports).

## Von Haus aus sicher {#safe-by-default}

Vorhandene Dateien werden nie überschrieben. Wenn eine der Zieldateien oder irgendein `playwright.config.*` schon existiert, wird nichts geschrieben und die Konflikte werden aufgelistet. Mit `--dry-run` kannst du das vorher prüfen.

## Zu einem bestehenden Projekt hinzufügen {#add-to-an-existing-project}

In einem Projekt mit einer `package.json` ergänzt `pw-booty-strap add pom api auth` die genannten Schichten und überschreibt nichts: siehe [Bestehende Projekte](existing-projects.md).

## Optionen {#options}

Führe jeden Befehl mit `npx` oder der Entsprechung deines Paketmanagers aus. `[directory]` ist standardmäßig der aktuelle Ordner, und jeder Befehl kennt `--help`.

| Befehl oder Option                                 | Bedeutung                                                                                                                                           |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`pw-booty-strap [directory]`**                   | Ein Projekt erstellen.                                                                                                                              |
| `--browsers`, `-b <chromium,firefox,webkit>`       | Browser, die eingerichtet werden. Standard: `chromium`.                                                                                             |
| `--package-manager`, `-p <bun\|npm\|pnpm\|yarn>`   | Standard: der Paketmanager, der den Befehl ausgeführt hat, sonst `npm`.                                                                             |
| `--url <address>`                                  | Die Website, die getestet wird, etwa `https://staging.example.com`. Setzt `baseURL`. Siehe [Die Adresse deiner Website](#the-address-of-your-site). |
| `--install`                                        | Auch die Pakete und Browser installieren und dann generieren. Siehe [Alles auf einmal installieren](#install-everything-at-once).                   |
| `--pom`                                            | Page Objects, generierte UI-Tests sowie Prüfungen für Barrierefreiheit und Lighthouse ergänzen. Siehe [Page Objects](page-objects.md).              |
| `--api`                                            | Typisierte OpenAPI-Unterstützung ergänzen. Siehe [API-Tests](api-testing.md).                                                                       |
| `--auth`                                           | Umgang mit Tokens ergänzen. Siehe [Authentifizierung](authentication.md).                                                                           |
| `--dry-run`, `-n`                                  | Nach Konflikten suchen und die Dateien auflisten, die erstellt würden. Schreibt nichts.                                                             |
| `--verbose`                                        | Diagnosemeldungen. Siehe [Fehlerbehebung](troubleshooting.md#debugging).                                                                            |
| `--help`, `-h`                                     | Hilfe anzeigen.                                                                                                                                     |
| `--version`                                        | Version anzeigen.                                                                                                                                   |
| **`pw-booty-strap add <layers> [directory]`**      | `pom`, `api`, `auth` oder mehrere davon zu einem vorhandenen Projekt hinzufügen. Siehe [Bestehende Projekte](existing-projects.md).                 |
| `--package-manager`, `-p <bun\|npm\|pnpm\|yarn>`   | Welche Befehle angezeigt werden. Standard: die des Paketmanagers, dessen Lockfile das Projekt hat.                                                  |
| `--url <address>`                                  | Die Website, die getestet wird. Kommt in die Konfiguration, wenn `add` eine erstellt, und wird sonst als Einstellung zum Ergänzen angezeigt.        |
| `--install`                                        | Auch die Pakete installieren, aber keine Browser.                                                                                                   |
| `--dry-run`, `-n`                                  | Nach Konflikten suchen und die Dateien auflisten. Schreibt nichts.                                                                                  |
| `--verbose`                                        | Diagnosemeldungen.                                                                                                                                  |
| `--help`, `-h`                                     | Hilfe anzeigen.                                                                                                                                     |
| **`pw-booty-strap generate`**                      | `generate-api` und dann `generate-ui` ausführen, je nachdem, was deine Konfiguration nennt. Siehe [Alles generieren](#generate-everything).         |
| `--offline`, `--project <name>`, `--config <path>` | Wie bei den beiden folgenden Befehlen.                                                                                                              |
| `--verbose`                                        | Diagnosemeldungen.                                                                                                                                  |
| `--help`, `-h`                                     | Hilfe anzeigen.                                                                                                                                     |
| **`pw-booty-strap generate-api`**                  | Die typisierten API-Clients schreiben, und Tests, wenn `generateTests` gesetzt ist.                                                                 |
| `--offline`                                        | Die gespeicherten Kopien des Schemas verwenden, statt es herunterzuladen.                                                                           |
| `--config <path>`                                  | Die Playwright-Konfiguration mit deinen APIs. Standard: `playwright.config.ts` oder `.js`, `.mts` und so weiter.                                    |
| `--verbose`                                        | Diagnosemeldungen.                                                                                                                                  |
| `--help`, `-h`                                     | Hilfe anzeigen.                                                                                                                                     |
| **`pw-booty-strap generate-ui`**                   | Tests für deine Page Objects schreiben. Siehe [Generierte UI-Tests](generated-ui-tests.md).                                                         |
| `--config <path>`                                  | Die Playwright-Konfiguration. Standard: `playwright.config.ts` oder `.js`, `.mts` und so weiter.                                                    |
| `--project <name>`                                 | Das Playwright-Projekt, in dem Seiten geöffnet werden. Standard: das erste, das `@ui`-Tests ausführt.                                               |
| `--verbose`                                        | Diagnosemeldungen.                                                                                                                                  |
| `--help`, `-h`                                     | Hilfe anzeigen.                                                                                                                                     |
| **`pw-booty-strap draft <address>`**               | Aus einer laufenden Seite ein erstes Page Object schreiben. Siehe [Eine Seite entwerfen](page-objects.md#draft-a-page-from-your-site).              |
| `--name <name>`                                    | Der Name des Page Objects. Standard: aus der Adresse.                                                                                               |
| `--identity <name>`                                | Wer die Seite öffnet: eine deiner Identitäten.                                                                                                      |
| `--project <name>`, `--config <path>`              | Wie bei `generate-ui`.                                                                                                                              |
| `--verbose`                                        | Diagnosemeldungen.                                                                                                                                  |
| `--help`, `-h`                                     | Hilfe anzeigen.                                                                                                                                     |
| **`pw-booty-strap clean-up`**                      | Löschen, was abgebrochene Testläufe übrig gelassen haben. Siehe [Aufräumen](cleaning-up.md).                                                        |
| `--dry-run`, `-n`                                  | Auflisten, was übrig ist, ohne etwas zu löschen.                                                                                                    |
| `--config <path>`                                  | Die Playwright-Konfiguration mit deinen APIs. Standard: `playwright.config.ts` oder `.js`, `.mts` und so weiter.                                    |
| `--help`, `-h`                                     | Hilfe anzeigen.                                                                                                                                     |

## Alles generieren {#generate-everything}

Ein Befehl schreibt zuerst den API-Client und dann die UI-Tests, die ihn verwenden können:

```sh
npx pw-booty-strap generate
```

- Er führt den API-Teil aus, wenn deine Konfiguration `api` hat, und den UI-Teil, wenn sie `ui` hat. Er sagt, was er überspringt.
- Wenn der API-Teil fehlschlägt, hört er auf.
- Starte zuerst deine Website, außer die Konfiguration hat einen `webServer`.

Ein Projekt mit `--api` und `--pom` hat dafür ein Skript: `npm run generate`. Die nächsten beiden Abschnitte erklären jeden Teil und wie du ihn einzeln ausführst.

## Den API-Client generieren {#generate-the-api-client}

`--api` ergänzt in `package.json` ein Skript `api:generate`. Führe es vor dem ersten Test aus und wieder, wenn du die Konfiguration oder das Schema änderst:

```sh
npm run api:generate
npm run api:generate -- --offline   # use the saved schema snapshots
```

Es führt `pw-booty-strap generate-api` aus, dessen [Optionen](#options) oben stehen, mit Node 22.18 oder neuer oder mit Bun. Es braucht `zod` und die Generator-Pakete `@hey-api/*`. Letztere sind optionale Abhängigkeiten, die nur `--api` und `add api` installieren: `--api` trägt sie in `package.json` ein, und `add api` nimmt sie in den Installationsbefehl auf, den es ausgibt.

## Die UI-Tests generieren {#generate-the-ui-tests}

`--pom` ergänzt ein Skript `ui:generate`, das Tests für deine Page Objects nach `tests/generated/ui/` schreibt. Starte zuerst deine Website, außer die Konfiguration hat einen `webServer`:

```sh
npm run ui:generate
```

Siehe [Generierte UI-Tests](generated-ui-tests.md).
