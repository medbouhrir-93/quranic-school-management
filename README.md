# Quranic School Management — VS Code

Projet Next.js / React / TypeScript, avec PostgreSQL et Drizzle ORM.

## Installation locale
1. Installer Node.js (version compatible avec Next.js 16), npm et PostgreSQL.
2. Ouvrir ce dossier dans Visual Studio Code.
3. Dans le terminal : `npm install` puis `npm run dev`.
4. Ouvrir http://localhost:3000.
5. Configurer les variables d’environnement nécessaires à la connexion PostgreSQL avant d’utiliser les fonctions dépendantes de la base. Examiner `src/lib` et `drizzle.config.json` pour les paramètres attendus.

Commandes de vérification : `npm run typecheck`, `npm run build`.

**Attention :** version refactorisée non validée par compilation ni tests fonctionnels. Les comptes de démonstration doivent être sécurisés avant mise en production. Voir `REFACTOR_NOTES.md`.
