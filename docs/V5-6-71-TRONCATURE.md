# V5-6.71 — La troncature silencieuse, traquée et tenue

**Date :** 2026-11-24 · **Lot :** 6.71 · **Installeur :** `install_v5_6_71.py`
**Migration :** aucune (ce lot ne touche pas au schéma) · **Précédent :** 6.70

---

## 1. Le motif, tel que la feuille de route le décrit

> « traquer la troncature silencieuse (motif `.slice(0, 40)`, `grep -rn "slice(0, "`)
> → pagination ou « voir tout » explicite, jamais un silence »

La consigne ne demande pas de supprimer les listes courtes. Une carte de tableau
de bord n'a pas la place d'un registre, et couper une liste est légitime. Ce qui
ne l'est pas, c'est **de ne pas le dire** : une école qui compte 180 élèves, voit
cinq noms et croit que c'est la liste ne lit pas un raccourci, elle lit une
information fausse.

## 2. Le balayage : 242 occurrences, dont 101 coupes de liste

`grep -rn "slice(0, " src/` donne **242** lignes. Elles ne se valent pas :

| Famille | Exemple | Traitement |
| --- | --- | --- |
| Date ISO | `date.toISOString().slice(0, 10)` | hors sujet — ce n'est pas une liste |
| Initiales | `name.split(" ").map(p => p[0]).slice(0, 2)` | hors sujet |
| Échantillon pédagogique | `shuffle(pool).slice(0, 12)` (jeux, nourania) | **légitime** : un exercice doit être court, il n'a pas de « reste » |
| Aperçu de carte | `hStudents.slice(0, 6)` suivi de `+N` | **déjà explicite** — conservé tel quel |
| Coupe muette | `hAttendance.slice(0, 25)` | **le défaut** — corrigé ici |

Après filtrage des dates, des initiales et des textes, **101** coupes portent sur
des listes. Elles sont toutes inventoriées dans
`tests/unit/truncation-baseline.json`, avec le texte exact de la ligne.

## 3. Le remède, en deux pièces

### `src/components/show-more.tsx`

```
<LimitedRows rows={liste} limit={25} lang={lang}>
  {(lignes) => lignes.map(…) }        ← la coupe ET le bouton « Voir les N autres »
</LimitedRows>
```

- la coupe reste possible, mais **le reste est annoncé, avec son nombre exact** ;
- le bouton est **réversible** (« Réduire ») : rien ne devient inaccessible ;
- il parle les trois langues de la plateforme ;
- `resteLabel(n)` pour les endroits où aucun bouton n'a sa place (cellule de
  calendrier, ligne imprimée) : on écrit `+4 autres`, on ne se tait pas.

Là où la liste **est** le sujet de l'écran, c'est `src/lib/table-page.ts`
(recherche + pagination, lot 6.53) qui s'applique — pas ce composant. La frontière
est écrite dans le fichier pour qu'elle ne se perde pas.

### `tests/unit/truncation-guard.test.ts`

Un balayage manuel ne protège rien : la coupe revient au lot suivant, sous une
autre forme. Le test transforme la chasse en **état mesuré** :

- il scanne `src/components` et `src/app` ;
- une coupe **nouvelle** fait échouer la suite, avec un message qui explique les
  deux issues possibles (déplier, ou justifier dans l'inventaire) ;
- les commentaires sont ignorés — une phrase qui cite `.slice(0, 12)` pour
  expliquer qu'on l'a retirée n'est pas une coupe.

## 4. Les sept écrans corrigés

| Fichier | Avant | Après |
| --- | --- | --- |
| `attendance/attendance-stats-panel.tsx` | liste « à surveiller » coupée **deux fois** (12 puis 5), sans un mot | liste entière, cinq affichés, « Voir les N autres » |
| `reports/monthly-report-panel.tsx` | « N de plus dans le CSV » — le manque dit, le moyen non | liste dépliable sur place |
| `ahl-alquran/halaqa-workspace.tsx` | registre d'assiduité arrêté à 25 lignes | dépliable |
| `ahl-alquran/modals.tsx` | progrès (8), évaluations (5), assiduité (12), muets | trois listes dépliables |
| `ahl-alquran/aq-dashboard.tsx` | seules 5 cibles de révision transmises au studio | liste entière ; le studio choisit et dit |
| `studio/recitation-studio.tsx` | six cibles de révision, sans le dire | dépliable |
| `quran-games/live-arena.tsx` | six salles récentes, invisibles au-delà | dépliable |

Deux écrans ont été **examinés et laissés tels quels**, à dessein :

- `aq-dashboard.tsx` — les six membres d'une halaqa sont suivis d'un `+N` : la
  coupe est déjà explicite ;
- `replacements-calendar.tsx` — les trois remplacements d'une case de calendrier
  sont suivis de `+N autres` : une case n'a pas la place d'un bouton, et le
  `+N` est la forme juste.

## 5. L'audit des lots 6.48 → 6.53, et le mois clos

Deux documents joints, demandés au point 5 de la feuille de route :

- **`docs/AUDIT-6.48-6.53.md`** — chaque promesse confrontée au code d'aujourd'hui.
  Trois lots tiennent (6.48, 6.49/6.50, 6.52), un lot tient avec réserve (6.53),
  un lot **ne tenait pas** (6.51) et se referme autrement au 6.70.
- **`docs/V5-6-71-MOIS-CLOS.md`** — la conception du « mois clos » : deux tables
  (`month_closures`, `month_reopenings`), déclencheurs plutôt qu'un `CHECK`,
  découpage en deux lots (6.72 schéma, 6.73 écran), critères d'acceptation, et
  **quatre décisions à confirmer** avant d'écrire la première ligne. Le principe
  des lots additifs est tenu : tant que rien n'est clos, le comportement de la
  plateforme est identique à aujourd'hui.

## 6. Preuves

| Contrôle | Résultat |
| --- | --- |
| `tsc --noEmit` | 0 erreur |
| `eslint` sur les fichiers du lot | 0 avertissement |
| `tests/unit/show-more.test.ts` | 6 tests (repli, langue, pas de bouton menteur) |
| `tests/unit/truncation-guard.test.ts` | 3 tests (aucune coupe nouvelle, inventaire lisible, écrans corrigés nets) |
| Inventaire | 101 coupes, chacune avec sa ligne de code |

## 7. Fichiers du lot

```
src/components/show-more.tsx
src/components/attendance/attendance-stats-panel.tsx
src/components/reports/monthly-report-panel.tsx
src/components/ahl-alquran/halaqa-workspace.tsx
src/components/ahl-alquran/modals.tsx
src/components/ahl-alquran/aq-dashboard.tsx
src/components/quran-games/live-arena.tsx
src/components/studio/recitation-studio.tsx
tests/unit/show-more.test.ts
tests/unit/truncation-guard.test.ts
tests/unit/truncation-baseline.json
docs/V5-6-71-TRONCATURE.md
docs/V5-6-71-MOIS-CLOS.md
docs/AUDIT-6.48-6.53.md
docs/HISTORIQUE-DES-LOTS.md
```
