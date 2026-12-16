# V5-6.44 — Le chronomètre ne dépasse plus la durée

**Livré le 1er décembre 2026.** Aucune migration. Correctif né d'un échec réel à
l'installation du lot 6.41.

---

## 1. Ce qui s'est passé

```
× V5-6.18 — vrai/faux, association, examen chronométré
  > le chronomètre démarre côté serveur et ne repart pas à zéro au rechargement
  → expected 421 to be less than or equal to 420
```

Un examen de **420 secondes** affichait **421 secondes restantes**. Ce n'est pas
un test capricieux : c'est un compte à rebours qui offre une seconde de plus que
ce qui a été fixé.

## 2. La cause

Deux horloges calculent le même instant :

| Qui | Précision |
| --- | --- |
| PostgreSQL (`now()`), qui écrit `deadline_at` | microseconde |
| Le serveur applicatif (`Date` JavaScript), qui lit l'heure | milliseconde, **arrondie vers le bas** |

L'écart est une fraction de milliseconde. `Math.ceil` la transforme en **une
seconde entière** — dans le sens qui avantage l'élève, donc dans le sens qui
fausse un examen chronométré.

## 3. La correction

`remainingSeconds` accepte la durée de l'examen et **borne** son résultat :

```ts
remainingSeconds({ deadlineAt, now, limitSeconds })
// 0 ≤ résultat ≤ limitSeconds, toujours
```

La route `GET /api/ahl-alquran/quizzes?view=quiz` transmet `quiz.timeLimitSeconds`.
Ce n'est pas un rafistolage de l'arrondi : c'est l'invariant qu'on veut tenir —
un compte à rebours va de zéro à la durée, jamais au-delà.

Sans `limitSeconds` (appel direct, autre usage), le calcul reste celui d'avant :
la fonction ne peut pas deviner une borne qu'on ne lui donne pas, et le test le
dit explicitement.

## 4. Vérifications

- 3 tests unitaires nouveaux dans `tests/unit/tajweed-exam.test.ts` : borne
  exacte, fraction de milliseconde (le cas réel), dépassement d'une seconde,
  décompte normal préservé, comportement inchangé sans durée connue.
- 22 tests unitaires verts dans ce fichier (19 + 3).
- L'échec d'intégration du client
  (`tests/integration/tajweed-quizzes.test.ts`, `toBeLessThanOrEqual(420)`) est
  conservé tel quel : c'est lui qui a vu le défaut, il doit continuer de le voir.
- Dépôt complet : **786 passés / 1 ignoré**, `tsc` 0, `eslint` 0,
  `next build` OK.

## 5. Rappel — les deux autres échecs de ton installation 6.41

Les deux échecs `teacher_payroll_paid_date` de la même étape 8 **ne viennent pas
de 6.41** : ta base porte une contrainte de date que nos migrations ne créaient
pas, et qui interdisait l'annulation d'une paie payée. C'est corrigé par la
migration **0019**, livrée avec **6.42 et 6.43**, et reproduite dans
`tests/integration/payroll-paid-date.test.ts`.

**Ordre d'installation à jour : 6.42 → 6.43 → 6.44.**

## 6. Fichiers

| Fichier | Rôle |
| --- | --- |
| `src/lib/tajweed-exam.ts` | `remainingSeconds` borné par la durée |
| `src/app/api/ahl-alquran/quizzes/route.ts` | transmet `limitSeconds` |
| `tests/unit/tajweed-exam.test.ts` | 3 tests de l'invariant |
