# V5-6.80 — Un seul système de design pour toute la plateforme

**Date :** 2026-12-04 · **Branche de travail :** `C:\Projects\Quranic-School-Management`
**Portée :** Prompt 4 (`04_Global_UI_UX.md`) — Otrojah, Ahl Al-Quran, Administration générale, tous les rôles.

---

## 1. Le diagnostic, mesuré (pas deviné)

| Mesure | Avant | Après cette étape |
|---|---|---|
| Couleurs hexadécimales écrites en dur dans `src/` | **4 156** | **4 070** (−86) |
| Fichiers concernés | 78 | **77** |
| Couleurs en dur dans les 5 écrans de la direction | **51** (2 / 16 / 14 / 11 / 8) | **0** |
| Gris différents pour la même intention dans `globals.css` | 5 (`#879189`, `#7f8a82`, `#9aa29b`, `#7c877f`, `#637268`) | 1 jeton (`--ink-muted` / `--ink-faint`) |
| Filets différents pour la même ligne | 4 (`#e4e8e0`, `#e3e8df`, `#dfe5dc`, `#dfe5dd`) | 2 jetons (`--line`, `--line-strong`) |
| Utilitaires **physiques** (cassent le RTL : `ml-`, `pr-`, `text-left`…) | 3 occurrences dans 2 fichiers | **2 occurrences, toutes deux justifiées** (`dir="rtl"` explicite dans le studio de récitation ; commentaire dans `align.ts`) |

Le constat qui commande tout le reste : `globals.css` **déclarait déjà** des jetons sémantiques
(`--ink-muted`, `--line`, `--surface-2`…), mais le JSX ne les employait presque pas. Deux écrans
écrits à trois mois d'intervalle ne pouvaient pas tomber juste — c'est la définition même d'une
« collection de modules ».

## 2. Ce qui a été construit

### 2.1 `src/lib/design-system.ts` (nouveau)

Les jetons **utilisables depuis le JSX**, plus les mesures qui les protègent :

- `TEXT`, `SURFACE`, `LINE`, `TYPE` (5 tailles, pas 12), `RADIUS` (3), `SPACE`, `ICON`, `ALERT_TONE` ;
- `countRawHex()`, `hexColors()` — le même comptage que le diagnostic ;
- `DESIGN_PROTECTED_FILES` (les 5 écrans de la direction), `RAW_HEX_BUDGET` (77 fichiers),
  `RAW_HEX_TOTAL_BUDGET = 4070`, `isProtectedFile()`.

### 2.2 `src/components/ui.tsx` (étendu, jamais dupliqué)

Ajoutés à la fin du fichier, à côté de `Button`, `IconButton`, `Modal`, `SectionHeading`,
`EmptyState`, `Progress`, `Toasts` qui existaient déjà et restent la référence :

| Primitive | Rôle | Employée dans |
|---|---|---|
| `Panel` | la carte-section (surface, filet, padding) | 7 fichiers |
| `DataTable` | le cadre du tableau (défilement, largeur, `minWidth`) | 4 fichiers |
| `Th` / `Td` | en-tête et cellule, `scope`, `colSpan`, alignement **logique** (`text-start`) | 4 fichiers |
| `AlertBanner` | erreur / avertissement / info / succès, `role="alert"` sur les deux graves | 4 fichiers |
| `Segmented` | contrôle segmenté avec `aria-pressed` | 2 fichiers (semaine/mois/corrections, liste/calendrier) |
| `Toolbar`, `StatTile` | barre d'actions, tuile de chiffre | **à employer dans les écrans suivants** (aucun usage encore) |

### 2.3 Les cinq écrans de la direction, convertis

- `teacher-attendance-panel.tsx` — pointage des enseignants
- `teacher-hours-board.tsx` — heures et relevé (semaine / mois / corrections)
- `school-admin/replacements-panel.tsx` — remplacements temporaires
- `school-admin/replacements-calendar.tsx` — calendrier des remplacements
- `school-admin/audit-panel.tsx` — journal d'audit

Conversion effective, pas cosmétique : `<section>` → `Panel`, `<table>` → `DataTable` +
`Th`/`Td` (`colSpan` respecté, `<tfoot>` **à l'intérieur** du cadre), `<p role="alert">` →
`AlertBanner`, groupes de boutons semaine/mois/corrections et liste/calendrier → `Segmented`
(les deux toggles artisanaux ont disparu), palettes Tailwind résiduelles (`emerald`, `amber`,
`red-50`) → jetons `--success`, `--warning`, `--danger`.

### 2.4 Ce qui était déjà bon et n'a **pas** été refait

- `BackButton` — une forme, une place (tête de page, début logique), destination **parente**
  autorisée, jamais `history.back()`, chevron `rtl:rotate-180`, marge `-ms-1`. 4 usages, 1 définition.
- `LanguageSwitcher` → `LanguageSelector` — un seul contrôle pour toute la plateforme.
- `setLocale` — état React + cookie + `POST /api/preferences/language` : **aucun rechargement**.
- `Toasts`, `SectionHeading`, échelle `forest / sage / cream / gold`.

### 2.5 Deux défauts réels corrigés au passage

1. **Le sélecteur de langue disparaissait sur téléphone** dans l'en-tête d'Otrojah
   (`className="hidden sm:inline-flex"`), alors qu'Ahl Al-Quran et les finances l'affichaient à
   toutes les largeurs. Il est désormais visible partout — même place, même contrôle, même
   comportement.
2. **`LanguageSelector` était le dernier composant partagé à citer des couleurs en dur**
   (`#66776d`, `#f4f7f1`) : passé aux jetons, sans changer son apparence.

## 3. Ce qui empêche la dette de repousser (tests)

`tests/unit/design-system.test.ts` — 10 tests :

1. les 5 fichiers protégés existent **réellement** (un fichier renommé ne protège plus rien) ;
2. ils ne contiennent **aucune** couleur en dur, zéro sans exception ;
3. `isProtectedFile` reconnaît les chemins Windows comme Unix ;
4. **cliquet** : aucun fichier ne dépasse son budget, et un fichier absent du budget n'a droit à
   **aucune** couleur en dur — un écran neuf démarre propre ;
5. le **total** ne monte pas, même si une baisse compensait une hausse ;
6. aucune entrée de budget morte (fichier supprimé/renommé) ;
7. `ALERT_TONE` ne cite aucune couleur en dur et passe par `var(--…)`.

`tests/unit/ui-langue-et-rtl.test.ts` — 11 tests, sur les deux exigences qui ne se voient pas :

1. `setLocale` = état + cookie + préférence, **et rien d'autre** ;
2. aucun `location.reload` / `window.location` / `router.refresh` dans le fournisseur de langue ;
3. aucun `location.reload` nulle part dans `src/` ;
4. `router.refresh()` reste réservé à la connexion et à la déconnexion (3 occurrences, vérifiées) ;
5. `syncLocale` reste local (mémoriser une préférence ne la renvoie pas au serveur) ;
6. un seul `LanguageSwitcher`, un seul `LanguageSelector`, aucune liste de langues recopiée ;
7. **le sélecteur n'est jamais masqué** (`hidden`) : caché sur téléphone = inexistant sur téléphone ;
8. aucun utilitaire physique dans les écrans protégés (`ml-`, `text-left`, `border-l`…) ;
9. un seul `BackButton`, qui porte un `href` et jamais `history.back` ;
10. la flèche tourne (`rtl:rotate-180`) et la marge est logique (`-ms-1`).

## 4. Mesures finales (exécutées, pas annoncées)

```
npx tsc --noEmit                         → 0 erreur
npx eslint src tests --max-warnings=0    → 0 (0 erreur, 0 avertissement)
npx vitest run --config vitest.unit.config.ts → 66 fichiers, 886 tests, 886 réussis
npm run i18n:check                       → 0 défaut bloquant (2 avertissements inchangés)
```

Rappel de la mesure précédente (V5-6.79) : **865** tests. Les **21** tests ajoutés ici portent
exactement sur le design system et le comportement du changement de langue.

Divergence d'outillage inchangée et hors périmètre : `npx eslint .` à la racine signale
**15 erreurs** dans `scripts/*.js` (`@typescript-eslint/no-require-imports`), préexistantes ;
`src/` et `tests/` sont propres.

## 5. Deux clés de traduction ajoutées

`src/i18n/dict/domain-h.ts` : `"View": ["Vue", "عرض"]`, `"Period view": ["Vue par période", "عرض حسب الفترة"]`
— nécessaires aux deux `Segmented`. `npm run i18n:check` refuse désormais une clé utilisée mais
absente des trois dictionnaires : c'est ce qui les a fait apparaître.

## 6. Ce qui reste (ordre proposé, par valeur pour la direction)

Le chantier des couleurs est un travail **écran par écran** : 4 070 occurrences dans 77 fichiers,
dont les 5 écrans critiques sont désormais à zéro. Le cliquet garantit que rien ne remonte pendant
la résorption. Prochain lot proposé, dans cet ordre :

| Lot | Fichiers | Hex | Pourquoi eux |
|---|---|---|---|
| B1 | `views/overview.tsx` (106), `school-admin.tsx`, `finance/school-finance-management.tsx` (130) | ~300 | l'accueil et les finances : ce que la direction regarde chaque matin |
| B2 | `ahl-alquran/aq-dashboard.tsx` (209), `halaqa-workspace.tsx` (164), `modals.tsx` (132) | ~505 | l'école Ahl Al-Quran, exigence « les deux écoles » |
| B3 | `studio/recitation-studio.tsx` (211), `views/quran-studio.tsx` (107) | ~318 | le studio : déjà audité en V5-6.78 |
| B4 | `quran-games/*` (`core-games` 273, `studio-and-admin` 210, `arcade-games` 152), `nourania/games.tsx` (132) | ~767 | interfaces adaptées à l'âge : ne pas aplatir leur identité, convertir les couleurs seulement |
| B5 | les 60 fichiers restants (< 100 hex chacun) | ~2 100 | dernier kilomètre, mécanique |

À chaque lot : `tsc` → `eslint` → tests, budget réécrit **à la baisse** (modification relue, jamais
un effet de bord), et `RAW_HEX_TOTAL_BUDGET` resserré de la même quantité.

### Reste ouvert, non réalisable ici

- **Validation « deux écoles × trois langues »** : elle exige l'application lancée (PostgreSQL 18,
  bases `quranic_school` et Ahl Al-Quran) et les captures d'écran correspondantes. Le code et les
  tests garantissent le comportement (aucun rechargement, RTL logique, un seul contrôle) ; la
  recette visuelle reste à faire sur le poste Windows.
- **`Toolbar` et `StatTile`** existent mais ne sont pas encore employés : ils attendent le lot B1.
- **`bottom`/`top` physiques et les ombres/rayons hors échelle** n'ont pas encore leurs jetons ;
  à faire avec le lot B1 plutôt que d'inventer une quatrième échelle maintenant.
