# Tests

À lancer depuis la racine du projet, avec le Node du dossier `.tooling` dans le PATH.

| Commande | Ce qui est testé |
|---|---|
| `npm run test:rules` | Règles de sécurité Firestore sur le vrai projet : avis clients, services, tarifs, réglages, rôles, soldes, dépôts, promotions. |
| `npm run test:ui` | Compile le site, puis vérifie les formulaires et toutes les pages à 6 largeurs (erreurs JS, débordement, liens, images, accessibilité). |
| `npm test` | Les deux. |

Conditions :

- **Tests de sécurité** : il faut être connecté avec le compte propriétaire dans Firebase CLI (`firebase login`) et avoir `.env.local`. Ils créent un compte jetable, qui reçoit temporairement les droits admin pour vérifier les contrôles côté admin, puis suppriment tout : compte, droits et documents de test. Les réglages réels existants ne sont jamais modifiés, et aucun paiement réel n'est effectué.
- **Tests de l'interface** : il faut Microsoft Edge ou Google Chrome (ou indiquer le chemin du navigateur dans la variable `CHROME_PATH`).

Chaque ligne affiche `PASS` ou `FAIL`, et le résumé final indique `OK` ou `ÉCHEC` par fichier.
