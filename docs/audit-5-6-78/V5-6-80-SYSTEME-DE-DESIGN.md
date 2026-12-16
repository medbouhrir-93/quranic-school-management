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

## 6 bis. Incident du 04/12 — trois tests rouges sur les en-têtes de frais

Remonté par l'exécution `npm run unit` sur le poste Windows : `tests/unit/entetes-uniques.test.ts`
échoue sur **3 cas**, tous pointés sur `src/components/finance/school-finance-management.tsx` :

| Cas | Symptôme mesuré |
|---|---|
| ne prennent jamais un libellé traduit pour clef | 4 × `<th key={h}>` |
| autant d'en-têtes que de cellules | `[w.receipt, w.student, w.due, w.amount, w.status, w.docColumn, w.document, w.actions]` → 8 pour 7 |
| traduits en arabe quand traduits en français | 0 ligne d'en-tête avec branche arabe |

**Cause, vérifiée et non supposée :** le correctif V5-6.76b a déposé le **test**
(`Deposer-Test-676b.ps1` : `tests/unit/entetes-uniques.test.ts` + `vitest.unit.config.ts`) mais
**pas le composant qu'il protège**. L'arborescence d'origine (`C:\Projects\Quranic-School-Archives`,
recopiée dans le bac `/tmp/dep680`) porte bien la génération fautive : `<th key={h}>` 4 fois et les
8 en-têtes. Le composant a donc été corrigé dans le dépôt de travail et jamais remis sur le poste ;
c'est le test qui est arrivé seul.

**Réparation livrée :** `Deposer-Finance-676b.ps1` (103 899 octets, ASCII pur, base64, SHA-256
`44B9E24B75702584B9D3B13A844BC084967FD56C5A63F803C14E05F0AFD13825`). Il ne remplace qu'un
fichier, refuse si la génération locale n'est pas celle du défaut (il affiche alors les deux
SHA-256 et n'écrit rien), sauvegarde en `.avant-676b.bak`, conserve les fins de ligne du fichier
(CRLF chez vous, LF ici) et **vérifie le SHA-256 après écriture**.

**Banc de vérification (pwsh 7.4.6), sur l'arborescence d'origine :**

```
avant   : 4 cas → 1 réussi, 3 échoués  (messages identiques à ceux du poste)
script  : 3 défauts constatés, CRLF conservé, SHA-256 A8BCC7A8… vérifié
après   : 4 cas → 4 réussis
relance : « Deja corrige : rien a faire », 0 écriture
```

Le composant réparé est **identique octet pour octet** (après normalisation des fins de ligne) à
celui du dépôt de travail, lui-même couvert par `tsc` 0, `eslint` 0 et 886 tests verts.

**Dépôt complémentaire :** `Deposer-Lot680.ps1` (292 936 octets, SHA-256
`27BAD602A7BD3F6B6E6CF9DF285A9929EBA64B742B57C5F00CFB886DCD6F04CD`, option `-DryRun`) dépose les
15 fichiers du lot : comparaison avant écriture, sauvegarde `.avant-680.bak`, vérification du
SHA-256, relance = 0 écriture. Banc : 15 créés/remplacés sur l'arborescence d'origine, puis
15 « déjà à jour », puis 16/16 fichiers identiques au dépôt de travail.

## 6 ter. Deuxième passe du 04/12 — deux causes distinctes, deux corrections

Après le dépôt de `Deposer-Finance-676b.ps1` (4/4 sur les en-têtes de frais), la suite complète
laisse **deux** échecs, qui n'ont rien à voir entre eux.

### a) Même défaut 6.76b dans `src/app/admin/finance/page.tsx`

Le test `entetes-uniques` ne regarde pas un fichier mais **cinq** ; le premier échec masquait le
second. `src/app/admin/finance/page.tsx` porte encore **2 × `<th key={h}>`** — même cause, même
correctif, autre fichier. C'est la démonstration qu'un dépôt « au fichier » laisse des trous : le
contrôle doit être **par règle**, pas par fichier livré.

### b) `tests/unit/eslint-config.test.ts` — expiration de délai, pas un défaut de code

```
× définit les règles Next, jsx-a11y, react et import  → Test timed out in 5000ms
```

Mesure : **4,3 s** ici, **16,7 s** sur le poste Windows (antivirus, disque, démarrage à froid du
sous-processus ESLint). Le délai par défaut de Vitest (5 s) expirait donc sur une machine plus
lente, alors que la règle vérifiée était respectée. Ce n'est **pas** un garde-fou de la suite :
c'est le coût du chargement de la configuration ESLint.

Correction : un délai **explicite et nommé** pour ce seul cas (`DEMARRAGE_ESLINT = 60_000`), avec
le motif écrit dans le fichier. Rien d'autre ne change : `expect(messages).toEqual([])` reste
identique, et `--max-warnings=0` n'est pas touché.

### Réparation livrée : `Deposer-Correctif-680b.ps1`

Deux fichiers, comparaison avant écriture, sauvegarde `.avant-680b.bak`, SHA-256 vérifié, option
`-DryRun`. Un fichier qui diffère **sans porter la signature du défaut** est **refusé** (les deux
SHA-256 sont affichés) : aucune génération inconnue n'est écrasée.

Banc (pwsh 7.4.6), arborescence où les deux défauts ont été réinjectés :

```
avant    : entetes-uniques 1 échoué / 3 réussis (message identique au poste)
script   : finance/page.tsx remplacé · eslint-config.test.ts refusé puis remplacé
           (signature corrigée : V5-6.30 présent ET délai absent)
relance  : 2 déjà à jour, 0 écrit
après    : entetes-uniques + eslint-config → 9/9
```

## 6 quater. Troisième passe du 04/12 — trois fichiers, et la fin de l'approche « un fichier à la fois »

Après 680b, la suite laissait encore **un** échec et `tsc` en laissait **sept** :

| Constat | Cause réelle |
|---|---|
| `entetes-uniques` → `<th key={label}>` dans `src/app/students/[id]/page.tsx` | **troisième** fichier du même défaut 6.76b |
| `tsc` → `Cannot find module './scratch-db'` (×2), `'./schema-snapshot'` (×2) | `tests/integration/scratch-db.ts` et `schema-snapshot.ts`, créés en V5-6.77, **jamais déposés** ; `tests/setup-db.ts` les importe aussi |
| 7 tests manquants (879 → 886) | `tests/unit/migrations-audit.test.ts` **absent** (7 cas) |

La leçon est nette : un dépôt au fichier, piloté par le message d'erreur, avance d'un cran par
aller-retour. Trois fichiers du même défaut ont donc été découverts en trois passes. C'est le
défaut de méthode, pas le défaut de code, qui coûtait le plus cher.

`Deposer-Etat-680c.ps1` corrige les quatre fichiers **puis imprime l'état des lieux** des
**409 fichiers** de `src/` et `tests/` :

- `identique` / `different` / `absent` pour chaque fichier de référence (SHA-256, fins de ligne
  normalisées) ;
- la liste des fichiers locaux **inconnus** de la référence (hors `.bak`) ;
- un CSV complet (`etat-680c.csv`), et au plus 40 lignes affichées par catégorie.

Une seule commande dit désormais **tout** ce qui reste, au lieu d'un fichier par aller-retour.

Banc (pwsh 7.4.6), arborescence où les quatre défauts ont été réinjectés :

```
avant  : tsc 6 erreurs · entetes-uniques 1 échoué
script : 4 déposés (1 remplacé, 3 créés) · 409 fichiers → 0 différent, 0 absent, 0 inconnu
après  : tsc 0 erreur · 66 fichiers, 886 tests, 886 réussis
relance: 0 déposé, 4 déjà à jour
```

### Reste ouvert, non réalisable ici

- **Validation « deux écoles × trois langues »** : elle exige l'application lancée (PostgreSQL 18,
  bases `quranic_school` et Ahl Al-Quran) et les captures d'écran correspondantes. Le code et les
  tests garantissent le comportement (aucun rechargement, RTL logique, un seul contrôle) ; la
  recette visuelle reste à faire sur le poste Windows.
- **`Toolbar` et `StatTile`** existent mais ne sont pas encore employés : ils attendent le lot B1.
- **`bottom`/`top` physiques et les ombres/rayons hors échelle** n'ont pas encore leurs jetons ;
  à faire avec le lot B1 plutôt que d'inventer une quatrième échelle maintenant.
