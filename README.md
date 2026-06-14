# Épargne — PWA de suivi de virements

Application web progressive (PWA) légère pour suivre tes virements depuis ton compte épargne vers ton compte principal, voir combien tu as retiré au total, par catégorie, et combien tu dois remettre pour revenir à l'équilibre.

## ✨ Fonctionnalités

- **Plusieurs comptes virtuels** (chacun avec sa couleur et son lien vers l'appli banque)
- **Retraits et dépôts/remboursements** — le solde descend et remonte
- **Détail par dépense** — un retrait de 50€ peut être éclaté en plusieurs lignes (salle 29,98 + resto 20,02), chacune avec sa catégorie
- **Catégories** prédéfinies (12) + personnalisées (nom + emoji)
- **Statistiques** — diagramme camembert par catégorie, évolution mensuelle, moyenne par mois, solde à remettre
- **Filtres** par période (mois en cours, 3 mois, année, tout)
- **Bouton « Nouveau virement »** qui ouvre l'appli banque puis pré-affiche le formulaire
- **Verrouillage par code PIN** (4 chiffres, stocké hashé en PBKDF2)
- **Face ID / Touch ID** (WebAuthn natif iOS, optionnel en plus du code)
- **Verrouillage auto** configurable (immédiat, 30 s, 1 / 5 / 15 min, au lancement uniquement)
- **Écran privacy** instantané au passage en arrière-plan : tes données sont cachées dans le multitâche iOS
- **Stockage 100% local** — tes données ne quittent jamais ton téléphone
- **Export / import JSON** pour sauvegarde
- **Mode hors-ligne** complet (service worker)
- **Design Liquid Glass iOS 26** — translucide, animé, light/dark auto
- **Installable** sur l'écran d'accueil iOS / Android (PWA)

## 🚀 Déploiement sur GitHub Pages

1. Crée un nouveau repo sur GitHub (ex. `epargne`)
2. Pousse tous les fichiers de ce dossier à la racine du repo :
   ```
   index.html
   manifest.webmanifest
   sw.js
   css/style.css
   js/app.js
   js/store.js
   js/lock.js
   js/views.js
   js/chart.js
   icons/icon-192.png
   icons/icon-512.png
   icons/icon-maskable-512.png
   icons/apple-touch-icon.png
   icons/favicon.png
   ```
3. Va dans **Settings → Pages**, source **Deploy from a branch**, branche **main**, dossier **/ (root)**
4. Attends 1-2 minutes, ton app est en ligne à `https://<ton-pseudo>.github.io/epargne/`

## 📱 Installer sur iPhone

1. Ouvre l'URL dans **Safari** (obligatoire, pas Chrome)
2. Bouton Partager → **Sur l'écran d'accueil**
3. L'icône Épargne apparaît, l'app s'ouvre en plein écran
4. Toutes les données restent sur ton iPhone

## 🔒 Verrouillage de l'app

Réglages → **Code de verrouillage** → choisis un code à 4 chiffres (saisi 2 fois). Le code est hashé localement (PBKDF2, 100 k itérations, salt aléatoire), jamais stocké en clair.

Une fois activé, tu peux :
- **Activer Face ID / Touch ID** — proposé automatiquement après la création du code, ou via Réglages → Face ID / Touch ID. Utilise WebAuthn natif iOS (clé matérielle, biométrie jamais transmise à l'app). Le code reste utilisable en parallèle.
- **Régler le verrouillage auto** — Immédiat (défaut), 30 s, 1 / 5 / 15 min, ou seulement au lancement.

À chaque fois que l'app passe en arrière-plan, un **écran privacy** s'affiche immédiatement : si quelqu'un voit ton multitâche iOS, il ne verra que l'icône Épargne et pas tes données.

> ⚠️ Si tu perds ton code, le seul moyen de récupérer l'accès est de supprimer puis réinstaller l'app depuis l'écran d'accueil (= perte de toutes les données locales). Pense à **exporter une sauvegarde** régulièrement.
> ⚠️ Face ID via WebAuthn nécessite **HTTPS** — ça marche sur GitHub Pages, pas en `file://`.

## 🔗 Lien vers l'appli banque

Dans le formulaire d'un compte, le champ « Lien appli banque » accepte :

- **URL scheme iOS** : `boursorama://`, `bnpparibas://`, `creditagricole://`, etc.
- **Universal link** : `https://www.banquepopulaire.fr/...`
- **Vide** si tu préfères ouvrir ton appli toi-même

Quand tu appuies sur « Nouveau virement », l'app tente d'ouvrir le lien (donc ton appli banque), puis affiche le formulaire. Tu fais ton virement, tu reviens dans Épargne, tu remplis le détail.

> ⚠️ Tous les URL schemes ne sont pas officiellement supportés par toutes les banques. Si ton appli ne s'ouvre pas, laisse le champ vide et lance-la manuellement.

## 💾 Sauvegarde

Réglages → **Exporter les données (JSON)** te télécharge un fichier complet. Importable au même endroit. À faire de temps en temps avant de changer de téléphone (le stockage local du navigateur peut être effacé par iOS si l'app n'est pas utilisée longtemps).

## 🎨 Personnalisation rapide

- Couleurs et glass : `css/style.css` (variables CSS en haut du fichier)
- Catégories par défaut : `js/store.js` → `DEFAULT_CATEGORIES`
- Couleurs des comptes : `js/store.js` → `ACCOUNT_COLORS`

---

Vanilla JS, pas de build, pas de framework, pas de tracking.
