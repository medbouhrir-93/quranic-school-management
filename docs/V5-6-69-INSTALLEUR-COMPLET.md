# V5-6.69 — Un installeur doit pouvoir compiler seul

**Date :** 2026-12-02 · **Lot :** 6.69 · **Installeur :** `install_v5_6_69.py`

## Les deux échecs signalés, et leur cause

### 1. « Cannot find module '@/components/school-admin/role-manager' »

L'installation du 6.65 s'est arrêtée à l'étape 7, après 345 fichiers écrits et la
migration appliquée :

```
src/components/ahl-alquran/aq-dashboard.tsx(55,29): error TS2307:
  Cannot find module '@/components/school-admin/role-manager'
src/components/views/school-admin.tsx(24,29): error TS2307: …
src/i18n/index.ts(12,25): error TS2307: Cannot find module './dict/domain-f'
```

**Cause.** Le gabarit embarque la version **courante** de chaque fichier de sa
liste. Or la liste historique (`FILES`, 309 fichiers) contient
`school-admin.tsx`,  `aq-dashboard.tsx` et `dashboard-app.tsx`. À l'heure du
6.65, ces fichiers importaient déjà des modules **nés dans les lots suivants** :
le `RoleManager` (6.66), `domain-f.ts` (6.66), `use-granted-permissions.ts`
(6.68). L'installeur écrivait donc un écran qui appelait un fichier qu'il
n'embarquait pas. TypeScript refusait — trop tard.

Autrement dit : chaque installeur n'était complet que par rapport au présent du
jour où on le construisait, jamais par rapport à lui-même de façon vérifiée.

### 2. « The syntax of the command is incorrect »

Le contrôle ESLint des fichiers du lot passait **220 chemins** dans une seule
ligne de commande. Windows plafonne une ligne à ~8191 caractères : `cmd.exe`
répondait par cette phrase, l'installation échouait au bilan (étape 9), alors que
le dépôt complet, lui, était propre (code 0).

## Les corrections

| Correction | Où |
|---|---|
| **Fermeture sur les imports** : la liste d'un lot est étendue, jusqu'à point fixe, à tout fichier local qu'un fichier embarqué importe (`@/…`, `./…`, `../…`) | `scripts/build_installer_v6.py` (`close_over_imports`) |
| **Contrôle d'auto-complétude à la construction** : si un import pointe hors du payload, la construction **échoue** au lieu de produire un installeur cassé | `scripts/build_installer_v6.py` |
| **Contrôle avant écriture, chez le client** : étape « 2bis — Contrôle de complétude » ; si un import local n'a pas son fichier, l'installation s'arrête **avant** la sauvegarde, avant la migration, en nommant les lignes | `scripts/installer_template_v6.py` (`unresolved_imports`) |
| **ESLint par paquets de 20 fichiers** : 293 fichiers ⇒ 15 invocations courtes | `scripts/installer_template_v6.py` (`ESLINT_BATCH`) |
| **Vérificateur autonome** : `python3 scripts/check_installer_payload.py install_v5_6_6x.py` rouvre un installeur, décode son payload et vérifie la fermeture — utilisable sur un fichier livré, sans le dépôt | `scripts/check_installer_payload.py` |
| **La version du payload est celle du lot** (le 6.65 s'annonçait « V5-BATCH-6.62 » dans son propre payload) | `scripts/build_installer_v6.py` |

## Ce que ça change concrètement

Les installeurs passent de 352 à **423 fichiers** : ils embarquent désormais
`role-manager.tsx`, `domain-f.ts`, `use-granted-permissions.ts`,
`request-origin.ts` et la soixantaine de modules que les écrans déjà livrés
importaient sans qu'ils soient dans le payload (dont `src/lib/tajweed-quiz.ts`,
`src/lib/nourania*.ts`, `src/i18n/dict/domain-c.ts`…).

Un installeur livré seul, sur une machine à l'état du lot précédent, **compile**
— c'était l'exigence, ce n'était pas le cas.

## Vérifications

| Contrôle | Résultat |
|---|---|
| `python3 scripts/check_installer_payload.py` sur 6.65 → 6.69 | **payload fermé sur ses imports** pour les cinq |
| Scénario de l'incident rejoué : machine au 6.64 (sans `role-manager.tsx`, sans `domain-f.ts`, imports retirés de `i18n/index.ts` et `school-admin.tsx`), puis `install_v5_6_65.py` | **tsc OK · eslint (fichiers du lot) OK · next build OK** |
| `npx tsc --noEmit`, `npx eslint . --max-warnings=0` | 0 erreur |
| `npx vitest run` | 1022 passés / 1 ignoré |
| Recette `recette-667.sh` (avec les nouveaux installeurs) | **8/8 — EXIT=0** |

## Leçon retenue

Un installeur n'est pas un sac de fichiers : c'est **un état du projet qui doit
tenir debout tout seul**. La règle est désormais mécanique — deux contrôles
(à la construction, avant l'écriture) plutôt qu'une promesse dans un document.
