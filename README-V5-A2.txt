V5-A2 — Tableau de bord administratif consolidé (lecture seule)

Ajout : src/app/admin/overview/page.tsx
URL : http://localhost:3000/admin/overview

Le serveur vérifie le rôle administrateur de chaque école et ne charge que les statistiques de l'école autorisée.
Les statistiques ne modifient aucune donnée.
Les finances Otrojah sont des sommes historiques ; elles ne constituent pas un état comptable.
La paie et les finances Ahl Al-Quran ne sont PAS implémentées par ce correctif.

Installation : extraire l'archive à la racine du projet (fusionner src).
Validation : npx tsc --noEmit && npx eslint src --max-warnings 0 && npm run build

Aucune migration SQL et aucune variable d'environnement ajoutée.
