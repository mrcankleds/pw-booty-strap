---
description: Les guides de pw-booty-strap, classés selon ce que vous voulez faire.
---

# Documentation

Première visite ? Lisez d’abord [Commencer](getting-started.md), puis choisissez les guides dont vous avez besoin. Chaque guide se lit seul et commence par un court résumé.

## Débuter {#start}

| Guide                                       | Lisez-le quand vous voulez                                                                |
| ------------------------------------------- | ----------------------------------------------------------------------------------------- |
| [Commencer](getting-started.md)             | Créer un projet, choisir des options et comprendre ce qui a été généré.                   |
| [Projets existants](existing-projects.md)   | Ajouter des page objects, des tests d’API ou la connexion à un projet que vous avez déjà. |
| [Exemples](examples.md)                     | Voir un projet complet : sa configuration, ses pages et ses parcours.                     |
| [Identités et tests d’API](examples-api.md) | Voir ce même projet se connecter, créer des données et tester ses API.                    |

## Page objects {#page-objects}

| Guide                                              | Lisez-le quand vous voulez                                                                       |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| [Page objects](page-objects.md)                    | Organiser les tests d’interface en pages et en composants (`--pom`).                             |
| [Bibliothèque de composants](components.md)        | Consulter les composants prêts à l’emploi : accordéon, onglets, tableau, boîte de dialogue, etc. |
| [Accessibilité](accessibility.md)                  | Chercher dans les pages les problèmes qui empêchent les personnes handicapées de les utiliser.   |
| [Lighthouse](lighthouse.md)                        | Vérifier la vitesse, les bonnes pratiques, le SEO et les agents d’IA.                            |
| [Tests d’interface générés](generated-ui-tests.md) | Faire écrire des tests pour vos page objects (`generate-ui`).                                    |

## API {#api}

| Guide                               | Lisez-le quand vous voulez                                                                                                       |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| [Tests d’API](api-testing.md)       | Appeler des endpoints avec des méthodes typées, les relier à des pages et les simuler, à partir d’un document OpenAPI (`--api`). |
| [Backends](backends.md)             | Trouver l’adresse OpenAPI de votre framework : Java, .NET, Python, PHP, Ruby, Node.js ou Go.                                     |
| [Tests générés](generated-tests.md) | Faire écrire des tests d’API à partir de votre document OpenAPI.                                                                 |
| [Nettoyage](cleaning-up.md)         | Supprimer ce que vos tests créent via vos API.                                                                                   |

## Connexion {#sign-in}

| Guide                                 | Lisez-le quand vous voulez                                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| [Authentification](authentication.md) | Obtenir, conserver et renouveler des jetons, ou vous connecter une seule fois dans l’interface (`--auth`). |

## Exécution {#running}

| Guide                                 | Lisez-le quand vous voulez                                                                               |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| [Tags](tags.md)                       | Regrouper des tests et n’en exécuter que certains.                                                       |
| [CI et débogage](ci-and-debugging.md) | Exécuter des tests sur un serveur d’intégration, lire des traces et partager des sessions entre workers. |
| [Dépannage](troubleshooting.md)       | Corriger une erreur courante ou activer les messages de débogage.                                        |

## Référence {#reference}

| Guide                                 | Lisez-le quand vous voulez                                                                    |
| ------------------------------------- | --------------------------------------------------------------------------------------------- |
| [Versions et stabilité](stability.md) | Consulter les versions prises en charge, mettre à jour sans risque et voir ce qui est public. |

La référence générée de chaque classe, fonction et type exporté se trouve sur le [site de documentation](https://mrcankleds.github.io/pw-booty-strap/), sous **Référence de l’API**. Elle est en anglais.
