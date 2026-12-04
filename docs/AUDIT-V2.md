# Genius Agency HT V2.0 — Phase 1 : Audit

Date : 1er décembre 2026 · Basé sur le code du dépôt `Cgenius77/genius-site`, la base Firestore du projet
`genius-agency-dd98a` et des mesures Lighthouse réelles. Aucun site de référence (Clay, Ramotion, Awwwards…)
n'a été consulté pour cet audit : les recommandations s'appuient sur les bonnes pratiques connues, sans prétendre les avoir analysés.

---

## 1. Architecture actuelle

| Élément | Réalité |
|---|---|
| Front-end | React 19 + Vite 6 + TypeScript, CSS maison (`src/styles.css`, 477 lignes) + Tailwind (utilitaires) |
| Routage | Par **hash** (`#/services`, `#/formations/…`) — 15 routes dans `src/router.tsx` |
| Back-end | Firebase (plan gratuit Spark) : Authentication (e-mail/mot de passe) + Firestore. **Pas de Cloud Functions, pas de Storage** |
| Sites | Client : `geniusagency.net` (aussi `genius-agency-dd98a.web.app`) · Admin séparé : `genius-agency-admin.web.app` (`admin.html`, `src/admin/`) |
| Sécurité | `firestore.rules` : admins dans une collection `admins` non modifiable depuis le site ; paiements par solde vérifiés côté règles |
| Images | Compressées dans le navigateur et stockées en Firestore (data URL JPEG) car Storage exige le plan payant |

### Collections Firestore
`users`, `admins`, `wallets`, `orders`, `enrollments`, `formations`, `formationCovers`, `formationContent/{id}/lessons`,
`deposits`, `depositProofs`, `paymentMethods`, `gallery`, `galleryFull`, `referralCodes`, `settings`.

### Routes client
accueil · services · formations · formation/{id} · paiement/{id} · cours/{id} · affiliation · contact ·
inscription · connexion · compte · depot · mot-de-passe-oublie · reinitialiser · verification

### Onglets admin
Tableau de bord (finances) · Demandes · Dépôts · Formations · Contenu des formations · Clients et soldes ·
Moyens de paiement · Galerie

---

## 2. Fonctionnalités opérationnelles à préserver

- Comptes : inscription en 3 étapes, connexion, mot de passe oublié (lien sécurisé), vérification e-mail, profil modifiable, changement de mot de passe.
- Solde HTG / USD : dépôt (MonCash, NatCash, USDT TRC20) avec ID de transaction + preuve image → validation admin qui crédite.
- Formations : fiche détaillée, prix + prix promotionnel (avec date de fin), paiement par solde (accès immédiat, vérifié par les règles) ou manuel (validation admin), espace de cours (vidéos, textes, documents).
- Services : catalogue, accordéons Design avec galerie + lightbox, boostage Facebook (3 plans) et TikTok (journalier × jours), commande WhatsApp.
- Admin : tableau de bord financier, validation des demandes et dépôts, gestion des formations, du contenu, des clients/soldes, des moyens de paiement, de la galerie.
- Sécurité testée (scripts de test sur la vraie base) : impossible de payer moins, de se créditer, de se donner un rôle, de lire les données d'un autre client.

---

## 3. Mesures réelles (Lighthouse 12, build de production servi en local)

| | Perf | Accessibilité | Bonnes pratiques | SEO | LCP | CLS |
|---|---|---|---|---|---|---|
| Mobile — avant | 86 | 99 | 100 | 92 | 3,4 s | 0,019 |
| Desktop — avant | 99 | 99 | 100 | 92 | 0,7 s | 0,046 |
| Mobile — après correctifs phase 1 (2 mesures) | 83–86 | **100** | 100 | **100** | 3,2 s | 0,024 |

Objectif non atteint : **performance mobile ≥ 90 / LCP ≤ 2,5 s**. Cause principale : un seul gros fichier JavaScript
(≈ 858 Ko, dont Firebase) et le CSS (57 Ko avec les polices) doivent être chargés avant le premier affichage.
INP non mesurable par Lighthouse en mode laboratoire.

---

## 4. Problèmes identifiés

### Design et identité
1. **Typographie** : Montserrat + Nunito Sans, avec un **sélecteur de police de test (« T ») encore visible en production**. Le prompt demande Plus Jakarta Sans + Inter.
2. **Couleurs** : proches de la palette demandée mais non formalisées (ex. `#020a1a` au lieu de `#050C1C`, `#ff7a00` au lieu de `#FF8500`). Pas de tokens centralisés complets.
3. **Hero** : titre très grand (4 à 5 lignes sur desktop), grand logo répété à droite (déjà dans le header).
4. Composants non uniformisés : plusieurs styles de boutons, cartes et badges coexistent (`button-glass`, `chip`, `price-tag`, `status`…).
5. Espacements irréguliers ; gros vides là où les sections « En chiffres » et « Témoignages » ont été retirées.

### Navigation et structure
6. **Routage par hash** : Google ne voit qu'une seule page (`/`). C'est le **principal frein SEO** (pages Services, Formations, fiches formation non indexables séparément).
7. Header : bouton « Réservez maintenant » + bouton WhatsApp + bouton flottant WhatsApp = actions en doublon.
8. Pas de pages légales (confidentialité, conditions, mentions légales).

### Contenu et administration
9. **Services codés en dur** (`src/data/services.ts`, `src/data/boost.ts`) : non modifiables depuis l'admin. Pas de prix réels pour la plupart.
10. **FAQ codée en dur** (`src/components/content.tsx`).
11. Pas de gestion admin pour : témoignages, portfolio global (seule la galerie Design existe), FAQ, notifications, paramètres du site.
12. Page **Affiliation statique** : aucune commission, aucun lien d'affiliation, aucun tableau de bord agent. Les **taux de commission n'ont jamais été fournis**.
13. Progression des cours stockée **dans le navigateur uniquement** (localStorage), pas dans la base.
14. Statuts de commande limités à : en attente / payée / refusée (pas « en cours », « terminée », « annulée »).

### Performance
15. Bundle principal lourd (Firebase chargé dès l'accueil), polices non préchargées, CSS bloquant.
16. Logo de 110 Ko affiché en 57 px (corrigé en phase 1).

### SEO
17. Pas de `robots.txt` ni `sitemap.xml` (corrigé en phase 1), pas de données structurées (Organization, Course), titres de pages génériques côté HTML.

### Sécurité (bon niveau, quelques points)
18. Ancienne règle `settings/catalog` encore présente (inutilisée, sans risque).
19. Les validations de formulaires sont côté client + règles Firestore ; pas de validation serveur au-delà des règles (normal sans Cloud Functions).
20. Aucune clé privée dans le front (vérifié : seule la configuration web Firebase, publique par conception).

---

## 5. Points du prompt V2.0 en conflit avec des décisions précédentes

| Prompt V2.0 | Décision précédente du propriétaire |
|---|---|
| Footer complet (logo, navigation, services, légal…) | Footer réduit aux numéros + réseaux sociaux (30 nov.) |
| Section Témoignages | Section retirée (30 nov.) |
| Statistiques (clients, étudiants…) | Section « En chiffres » retirée (30 nov.) |

Proposition : réintroduire Témoignages et Statistiques **gérés depuis l'admin et masqués tant qu'ils sont vides** (aucune donnée inventée). Le footer complet nécessite votre arbitrage.

---

## 6. Changements nécessitant votre validation avant exécution

| Changement | Pourquoi | Risque |
|---|---|---|
| Passer du hash (`#/services`) aux URL réelles (`/services`) | Indispensable pour un SEO ≥ 95 réel par page | Les anciens liens `#/…` doivent rester compatibles (redirection prévue) ; lien e-mail de réinitialisation à revérifier |
| Nouvelles collections : `services`, `testimonials`, `portfolio`, `faq`, `notifications`, `siteSettings` | Rendre ces contenus administrables | Faible : ajout pur, règles à tester |
| Nouveaux statuts de commande (en cours, terminée, annulée) | Espace client demandé | Modifie la logique des commandes et le tableau de bord financier |
| Progression des cours en base (`progress/{uid}_{formation}`) | Donnée réelle et persistante | Faible |
| Affiliation fonctionnelle (liens, commissions, retraits) | Demandé | **Impossible sans les taux de commission réels** ; touche aux paiements |
| Polices Plus Jakarta Sans + Inter, retrait du sélecteur « T » | Design system | Visuel uniquement |
| Nom « Genius Academy » | Prompt | Seulement si c'est une appellation officielle |

Informations à fournir : textes légaux (raison sociale, adresse, responsable), taux de commission, certificats réellement délivrés ou non,
accès « à vie » ou limité des formations, délais de livraison réels par service, vrais témoignages et vrais chiffres.

---

## 7. Correctifs non destructifs appliqués en phase 1

| Correctif | Fichiers |
|---|---|
| Chargement à la demande des pages secondaires (code splitting) | `src/main.tsx` |
| Logo redimensionné : 120 px (8,5 Ko) dans le header, 480 px pour les grands emplacements | `public/logo-120.png`, `public/logo-480.png`, `src/components/ui.tsx` |
| Texte alternatif du logo rendu décoratif (le nom est déjà écrit à côté) | `src/components/ui.tsx` |
| `robots.txt` + `sitemap.xml` (site client uniquement ; exclus du site admin) | `public/robots.txt`, `public/sitemap.xml`, `firebase.json` |
| Balises canonical, Open Graph (url, image, site_name), Twitter card | `index.html` |

Aucune modification de la base de données, de l'authentification, des paiements ou des règles de sécurité.

---

## 8. Plan des phases suivantes

- **Phase 2 — Design system** : tokens couleur (palette V2), polices Plus Jakarta Sans + Inter (auto-hébergées), échelle typographique, composants unifiés (boutons, cartes, champs, badges, états), header compact, footer (selon votre arbitrage), retrait du sélecteur de police.
- **Phase 3 — Accueil** : hero 2-3 lignes + visuel digital (sans répéter le logo), avantages, domaines d'expertise, services populaires, formations réelles, pourquoi nous, réalisations (galerie existante étendue), comment ça marche, témoignages (admin, masqués si vides), affiliation, FAQ, CTA final.
- **Phase 4 — Pages secondaires** : services administrables par catégories, formations (recherche/filtres), affiliation, contact, espace client avec sidebar, cohérence admin.
- **Phase 5 — Technique** : URL réelles (si validé), Firebase chargé à la demande, préchargement des polices, données structurées, accessibilité, mesures Lighthouse.
- **Phase 6 — Tests** : routes, boutons, formulaires, commandes sans transaction réelle, permissions (scripts de test des règles), largeurs 320 → 1920 px, console.

---

## 9. Décisions du propriétaire (1er décembre 2026)

| Question | Décision |
|---|---|
| Footer | **Footer complet V2.0** (logo, description, navigation, services, formations, affiliation, coordonnées, réseaux sociaux, liens légaux, copyright dynamique) |
| Témoignages et statistiques | **Gérés depuis l'admin**, sections **masquées tant qu'elles sont vides** (aucune donnée inventée) |
| URL | **Vraies adresses** (`/services`, `/formations/…`) avec redirection automatique des anciens liens `#/…` |
| Typographie | **Plus Jakarta Sans** (titres) + **Inter** (textes), auto-hébergées ; retrait du sélecteur de police « T » |

Les pages légales seront créées avec une structure vide à compléter : aucun texte juridique ne sera inventé
(raison sociale, adresse, responsable du traitement des données à fournir).

---

## 10. Phase 6 — Résultats des tests (1er décembre 2026)

| Test | Résultat |
|---|---|
| TypeScript (`tsc --noEmit --noUnusedLocals`) | aucune erreur |
| Builds site public + admin (`npm run build:all`, avec pré-rendu de l'accueil) | réussis |
| Règles Firestore V2 (client, visiteur, admin temporaire) | 29/29 conformes |
| Règles achat par solde / dépôts / promotions (non-régression) | 10/10, 10/10, 6/6 |
| Formulaires et interactions (inscription, connexion, mot de passe oublié, contact, recherche et filtres, accordéons, barre mobile, pages protégées) | 16/16 |
| Balayage 17 adresses × 6 largeurs (320, 375, 768, 1024, 1280, 1920 px) : erreurs JS, débordement, liens, images, noms accessibles, h1 | 102 pages, aucun défaut (un h1 absent pendant le chargement de /cours, corrigé pour l'état « introuvable ») |
| Lighthouse ordinateur | 100 / 100 / 100 / 100 |
| Lighthouse mobile | performance 84–89, accessibilité 100, bonnes pratiques 100, SEO 100 |

Les tests de sécurité utilisent un compte jetable (rendu admin temporairement par le propriétaire),
supprimé à la fin avec toutes les données de test ; aucun paiement réel, aucun réglage réel modifié.
