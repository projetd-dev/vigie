# Vigie

Application **personnelle** de suivi de prix et d'alertes de bonnes affaires, en **français**, pensée mobile (PWA).
Un seul utilisateur, budget **0 €**, 1 à 3 produits suivis au maximum.

## Usage visé

Je cherche un produit par son nom (« Pixel 10a »), je choisis le bon résultat, je le mets en favori. Vigie relève ses prix chez plusieurs marchands, affiche la courbe d'historique et envoie une alerte Discord en cas de vraie bonne affaire. Neuf uniquement, France, euros.

## Façon de travailler (important)

- Répondre en **français**. Utilisateur : développeur confirmé (TypeScript) ; explications courtes, centrées sur les choix de conception.
- **Une étape à la fois.** À la fin de chaque étape : expliquer comment la tester, puis attendre l'accord avant la suivante.
- **Proposer un plan avant d'écrire du code** pour toute étape non triviale.
- **Vérifier la documentation actuelle** (SerpApi, Cloudflare, Drizzle…) avant d'utiliser une bibliothèque ou une API ; ne pas se fier à la mémoire.
- **Demander avant d'ajouter un service payant** ou un compte externe. Ne jamais committer/pousser sans demande explicite.
- Si une solution plus simple existe, la proposer avant de commencer.

## Stack

- **Interface :** React + Vite + TypeScript (`src/`), **Material UI** (thème clair/sombre selon le système), PWA. Recherche : `Autocomplete` MUI (`src/SearchBox.tsx`), lancée sur Entrée ou sur le bouton uniquement (jamais à chaque frappe : quota SerpApi).
- **Serveur :** Cloudflare Worker (`worker/`) servant aussi les fichiers statiques (Workers Static Assets, plugin `@cloudflare/vite-plugin`).
- **Base :** Cloudflare D1 (SQLite) via Drizzle (`worker/db/schema.ts`). Prix en **centimes** (entiers).
- **Relevés :** cron Workers (`triggers.crons` dans `wrangler.jsonc`, heures en UTC), quelques fois par jour.
- **Alertes :** webhook Discord (Telegram / e-mail / push web plus tard).
- **Tests :** Vitest (`tests/`). Les connecteurs se testent sur des **réponses/pages enregistrées**, jamais sur le réseau.

## Commandes

```bash
npm run dev                 # app + Worker + D1 locale (http://localhost:5173)
npm test                    # Vitest
npm run typecheck           # tsc -b
npm run build               # build de production
npm run db:generate         # génère le SQL Drizzle dans migrations/ après un changement de schéma
npm run db:migrate:local    # applique les migrations à la D1 locale (sans confirmation)
npm run db:migrate:remote   # applique à la D1 de production
npm run deploy              # build + wrangler deploy
npm run cf-typegen          # régénère worker-configuration.d.ts après un changement de wrangler.jsonc
```

Migrations : Drizzle **génère** le SQL, **Wrangler l'applique**. Ne pas utiliser `drizzle-kit push` ni `drizzle-kit migrate`.

## Sources de prix

- **SerpApi Google Shopping** (`gl=fr`, `hl=fr`) : source principale, un résultat = une offre d'un marchand. Quota gratuit annoncé : 250 recherches/mois (à confirmer ; ne pas gaspiller). L'API « Google Product » est peut-être arrêtée : ne pas en dépendre.
  - Connecteur : `worker/connectors/serpapi.ts`. Filtres : pertinence du titre (tous les mots de la recherche, avant la médiane), mensualités (« /mois »), `second_hand_condition`, marchands de reconditionné/occasion (liste `EXCLUDED_MERCHANTS`), prix hors 30 %–300 % de la médiane. Les offres sont regroupées par `product_id` (Google sépare les variantes : un seul `product_id` ne couvre pas tous les marchands).
  - **Un produit est un modèle, pas une ligne de résultat** : requête + mots exigés dans le titre + variante facultative (`capacity_gb`, stockage en Go ; null = toutes). À chaque relevé, toutes les offres correspondantes sont gardées, toutes fiches Google confondues ; `product_id` n'est qu'une information. La capacité est extraite du titre (`extractCapacityGb`, RAM ≤ 16 Go ignorée) ; une offre sans capacité lisible est écartée quand une capacité est imposée.
- Collecte : `worker/lib/collect.ts`. 1 relevé = 1 recherche ; meilleur prix par marchand (`cheapestPerMerchant`) ; une ligne `price_check` par marchand et par relevé ; marchand absent = ligne `missing` (indisponible) ; baisse > 60 % = `to_verify`, exclue des courbes. Chaque passage est consigné dans `collect_run` (base du suivi « 3 échecs de suite », étape 4). Cron quotidien (`wrangler.jsonc`, 07:00 UTC) + bouton « Relever maintenant ».
- Test local sans quota : `SERPAPI_BASE_URL=http://127.0.0.1:<port>` dans `.dev.vars` vers un faux serveur (accepté **uniquement vers localhost**, voir `resolveBase`).
- Budget SerpApi : 1 relevé = 1 recherche par produit → viser **1 relevé par jour et par produit** (≈ 90/mois pour 3 produits), pas 3.
- Garde-fou de quota : table `search_log`, 10 recherches/jour et 200/mois max (`worker/lib/quota.ts`). Ne jamais journaliser l'URL SerpApi (elle contient la clé).
  - Fixture de test `tests/fixtures/serpapi-pixel-10a.json` : reconstituée à la main, à remplacer par une réponse réelle nettoyée.
- **eBay** (API officielle Browse, gratuite) : plus tard.
- Pas de scraping direct d'Amazon, Cdiscount, Fnac ni eBay.
- **Idealo : abandonné** (décision de l'utilisateur). Pas d'API publique de prix (l'API Partner est réservée aux marchands) ; son `robots.txt` interdit les services de prix/historique et les redirections marchands, et ses CGU n'ont pas été lues. Ne pas y revenir sans demande explicite.
- Chaque source est un connecteur isolé : `fetchPrice(offer) -> { prix, devise, disponibilité }`.

## Règles de collecte (non négociables)

- Respecter les CGU et le `robots.txt` des sites.
- **Ne jamais contourner CAPTCHA ni protections anti-robots.** Si une source bloque : le signaler et chercher une autre source.
- Quelques relevés par jour au maximum, espacés.

## Règles d'alerte

Jugées sur **tout l'historique** (pas seulement 30 jours). Chaque alerte indique sa raison.

- Prix ≤ prix cible.
- Nouveau plus bas historique (minimum d'historique requis, ~14 jours).
- ≥ 15 % sous la médiane sur une fenêtre longue (seuil de départ, à ajuster avec de vraies données).
- Promo annoncée (ancien prix barré chez le marchand).
- Retour en stock.
- Pas de nouvelle alerte pour le même prix sur la même offre.
- Prévenir si un connecteur échoue 3 fois de suite.
- Baisse > 60 % : marquer « à vérifier » (statut `to_verify`), ne pas alerter comme une bonne affaire.

## Sécurité

- Secrets dans `.dev.vars` (local, ignoré par Git) et `wrangler secret put` (production). **Jamais dans Git.** Fournir/mettre à jour `.env.example`.
- URL saisies : `http(s)` uniquement, jamais vers le réseau local/privé (anti-SSRF).
- **Décision :** en production, l'accès est protégé par **Cloudflare Access** (connexion par code e-mail ou Google, activé en un clic sur `workers.dev`). Le jeton `API_TOKEN` ne sert plus qu'au **développement local**, où Access n'existe pas.
- Le Worker doit **vérifier lui-même** le JWT Access (en-tête `Cf-Access-Jwt-Assertion`, pas le cookie) : clés publiques sur `https://<équipe>.cloudflareaccess.com/cdn-cgi/access/certs`, algorithme RS256, contrôle de l'audience (`POLICY_AUD`) et de `TEAM_DOMAIN`. Doc : https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/ (bibliothèque `jose` suggérée). Ne jamais laisser l'API ouverte si ni jeton ni JWT valide.

## Feuille de route

0. ✅ Vérification de la documentation.
1. ✅ Socle : projet, D1, Drizzle, accès par jeton, ajout/liste/suppression de produits.
2. 🔄 Recherche par nom (SerpApi) + mise en favori : code et tests faits, reste la validation avec une vraie clé.
3. 🔄 Relevés planifiés, historique, courbe des prix : code et tests faits ; reste à valider le relevé réel (vraie clé) et le cron déployé.
4. Alertes Discord avec les règles ci-dessus.
5. PWA mobile (manifeste, service worker, responsive).
6. eBay, autres connecteurs, réglages fins, éventuel domaine.

Hors périmètre : application native/APK, multi-utilisateurs, affiliation, détection de codes promo.

## Références

- PriceBuddy (https://github.com/jez500/pricebuddy) : idées uniquement ; vérifier sa licence avant de reprendre du code.
