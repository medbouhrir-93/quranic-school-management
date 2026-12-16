# V5-6.45 — Le chronomètre lit l'heure de la base

**Livré le 1er décembre 2026.** Aucune migration. Ce lot corrige pour de bon
l'échec `expected 421 to be less than or equal to 420` qui résistait à la 6.44.

---

## 1. Pourquoi la 6.44 ne suffisait pas

La 6.44 bornait le décompte par la **durée de l'examen** :

```ts
remainingSeconds({ deadlineAt, now, limitSeconds: quiz.timeLimitSeconds })
```

C'était juste, mais ça ne répondait pas à la question posée. Sur un examen de
600 secondes ramené à 420 secondes restantes, la borne était **600** : elle
laissait donc passer 421 sans broncher. La valeur qui dépassait n'était pas la
durée, c'était **le temps réellement accordé**.

## 2. La vraie cause : deux horloges

```ts
deadlineAt = base.now() + 420 s   // PostgreSQL, horloge n° 1
now        = new Date()           // processus Node, horloge n° 2
remaining  = ceil(deadlineAt - now)
```

Sous Windows, deux lectures de l'horloge système faites par deux processus
peuvent différer d'un **tick d'environ 15 ms**. Il suffit que l'horloge de la base
soit en avance de **1 milliseconde** sur celle de Node pour que
`deadlineAt - now` vaille 420,001 s : `Math.ceil` en fait **421**.

C'est pour cela que l'échec n'apparaissait que sur ton poste et jamais dans la
sandbox : il ne dépend pas du code, il dépend du matériel et du système.

## 3. La correction : une seule horloge

Le départ, le délai et le temps restant sont désormais produits **par la base**,
dans la même requête :

```sql
INSERT INTO aq_quiz_sessions (quiz_id, student_id, started_at, deadline_at)
VALUES ($1, $2, now(), now() + make_interval(secs => $3))
ON CONFLICT (quiz_id, student_id) DO NOTHING;

SELECT EXTRACT(EPOCH FROM (deadline_at - now()))::float8 AS remaining,
       deadline_at,
       now() AS server_now
FROM aq_quiz_sessions WHERE quiz_id = $1 AND student_id = $2;
```

Les deux bornes de la soustraction sortent du même `now()`. L'écart ne peut donc
plus dépasser ce que la base a réellement accordé, et `serverNow` — l'instant que
le navigateur utilise pour faire défiler son propre compte à rebours — vient lui
aussi de la base, donc il est cohérent avec le délai.

Nouvelle fonction, seule utilisée par la route :

```ts
remainingFromDbSeconds(seconds, limitSeconds)
// ceil, borné entre 0 et la durée : 419,992 → 420, pas 421
```

`remainingSeconds` (calcul sur l'horloge du processus) reste exportée : elle sert
au calcul pur et c'est elle qui documente la différence entre les deux approches.

## 4. Vérifications

| Quoi | Résultat |
| --- | --- |
| Dépôt complet | **789 tests passés / 1 ignoré** |
| `tests/unit/tajweed-exam.test.ts` | **24 tests**, dont celui qui reproduit l'écart de 8 ms → 421 |
| `tests/integration/tajweed-quizzes.test.ts` | **27 tests**, dont l'invariant « décompte et heure du serveur, même horloge » |
| L'échec de recette d'origine | conservé tel quel (`toBeLessThanOrEqual(420)`) |
| `tsc`, `eslint`, `next build` | 0 erreur, 0 problème, build OK |

Le test unitaire nouveau ne se contente pas de vérifier la correction : il
**rejoue le défaut** (deux horloges séparées de 8 ms → 421) à côté de la bonne
valeur (419,992 → 420). Si quelqu'un réintroduit un `new Date()` dans le calcul,
il saura immédiatement pourquoi c'est interdit.

## 5. Ce que ce lot ne change pas

- Le délai continue d'être **enregistré côté serveur** : recharger la page ne
  redonne pas de temps.
- Une copie envoyée en retard reste **conservée et signalée** (`GRACE_SECONDS`
  absorbe les quelques millisecondes de la soumission).
- Aucune migration, aucune donnée touchée.

## 6. Fichiers

| Fichier | Rôle |
| --- | --- |
| `src/lib/tajweed-exam.ts` | `remainingFromDbSeconds`, borné entre 0 et la durée |
| `src/app/api/ahl-alquran/quizzes/route.ts` | départ, délai et décompte calculés par la base |
| `tests/unit/tajweed-exam.test.ts` | reproduit l'écart d'horloges, verrouille la borne |
| `tests/integration/tajweed-quizzes.test.ts` | invariant « même horloge » |
