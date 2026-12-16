# V5-6.20 — Plan hebdomadaire Hifz / Muraja'a

**Lot :** V5-6.20 · **Version installée :** `V5-BATCH-6.20` · **Précédent :** V5-6.19 (nouvelles inscriptions)
**Migration :** `0012_v5_hifz_weekly_plan.sql` (deux tables additives) + son `.down.sql`

Le dernier morceau de V6. Jusqu'ici, le rythme d'un élève tenait en deux nombres
(« 5 versets par jour », « 15 en révision »). C'est juste, mais ce n'est pas un plan : le
dimanche matin, l'enseignant ne peut pas montrer à un élève **quels jours** il travaille, et
le samedi soir, personne ne peut dire **ce qui a été fait**.

Ce lot transforme le rythme en **semaine** : sept jours, deux séances par jour travaillé,
un jour de repos écrit noir sur blanc, et une trace de chaque séance.

---

## Ce que la semaine contient, et pourquoi

- **La semaine va du vendredi au jeudi.** *(Corrigé par V5-6.21 : l'école ouvre le vendredi.
  La première version de ce document parlait d'une semaine samedi → vendredi, avec le vendredi
  férié — ce n'était pas votre usage.)*
- **La mémorisation tombe sur les jours d'école** (vendredi → jeudi), selon le nombre de
  séances réglé pour l'élève (5 par défaut). **Aucun jour n'est férié par principe** : les
  jours qui dépassent la cadence sont écrits « jour sans séance », et l'enseignant peut les
  déplacer un par un, classe par classe.
- **La révision espacée suit J-1 / J-3 / J-7.** Chaque jour, on révise la mémorisation de la
  veille, celle d'il y a trois jours, et celle de la semaine précédente. Trois passages
  espacés valent mieux que dix passages le même soir : c'est toute la différence entre
  « apprendre » et « retenir ».
- **La proposition est une proposition.** L'application calcule une semaine à partir de la
  maîtrise, de la présence et du niveau ; l'enseignant ajuste, enregistre, puis publie. Rien
  n'est imposé.
- **Rien n'est visible avant publication.** Une famille ne voit pas même qu'un brouillon
  existe. Même principe que les questionnaires, les absences et les réinscriptions.

---

## Étapes de vérification, dans l'ordre

### 1. Sauvegarder, puis installer

```bash
python3 install_v5_6_20.py /chemin/vers/lapplication
```

Windows : `py install_v5_6_20.py "C:\chemin\vers\lapplication"`.

L'installeur sauvegarde (fichiers + export complet de la base), applique la migration
`0012`, reconstruit, teste, et **nomme le fichier fautif** s'il échoue.

### 2. Vérifier les contrôles de schéma

| Contrôle | Attendu | Signification |
|---|---|---|
| `tables_plan_hebdo` | `2` | `hifz_week_plans` et `hifz_week_sessions` existent |
| `index_plan_hebdo` | `6` | 2 clés primaires, l'unicité (élève, semaine), l'unicité (semaine, jour, type) et 2 index de lecture |
| `contraintes_plan_hebdo` | `11` | 3 `CHECK` sur la semaine (statut, cibles) et 8 sur les séances (jour, type, sourate, versets, cible, ordre) |
| `colonnes_chronometre` | `3` | lot V5-6.18 toujours intact |
| `tables_annee_scolaire` | `2` | lot V5-6.17 toujours intact |

### 3. Reconstruire et redémarrer

```bash
npm ci
npx next build
npm run start
```

### 4. Ouvrir l'écran

Se connecter en **enseignant** (ou direction), choisir un élève, puis **Apprentissage →
onglet « Plan de la semaine »** (quatrième onglet, à droite de « Homework & feedback »).

### 5. Lire la proposition

Aucune semaine n'existe encore : l'écran affiche **Semaine proposée**, avec une phrase du
type « 5 séance(s) de mémorisation à 6 verset(s), 60 versets de révision sur la semaine »,
et une intention pédagogique (« Mémorisation précise, révision le jour même »).

Vérifier que la proposition **ne place jamais de séance le vendredi**.

### 6. Ajuster et enregistrer un brouillon

1. Cliquer **Utiliser cette proposition** : le tableau des sept jours se remplit.
2. Décocher un jour, changer une cible (« Hifz (versets) », « Muraja'a (versets) »).
3. Cliquer **Enregistrer le brouillon**.

Attendu : un message de confirmation, et le statut **Brouillon — invisible par la famille**.
Réenregistrer avec d'autres valeurs **remplace** la semaine : on n'empile pas deux brouillons.

### 7. Vérifier ce qu'une famille ne voit pas

1. Se connecter en **parent** de cet élève, ouvrir Apprentissage → Plan de la semaine.
2. Attendu : « Cette semaine n'est pas encore publiée ». Aucun détail, aucune séance.

### 8. Publier

Revenir en enseignant, cliquer **Publier à la famille**.

Attendu : statut **Publié — visible par la famille**. Le parent voit maintenant les sept
jours, les deux séances par jour travaillé, les cibles en versets et le jour de repos.

Republier la même semaine est **refusé** (message : clôturez-la d'abord) : une semaine
publiée ne se réécrit pas en silence.

### 9. Marquer les séances

Sur une semaine publiée, marquer une séance **Faite**, une autre **Manquée**.

Attendu :
- les badges changent (Faite / Manquée) ;
- la barre d'avancement et la phrase « 1/10 séance(s) faite(s), 1 manquée(s) · x % du travail prévu » se mettent à jour ;
- l'**objectif du jour** de l'élève (écran Apprentissage → « Le plan intelligent du jour »)
  augmente du nombre de versets de la séance marquée faite. Aucun second geste n'est demandé.

### 10. Clôturer

En fin de semaine, cliquer **Clôturer la semaine**. Elle reste consultable pour toujours,
mais ne se réécrit plus (ni brouillon, ni republication).

### 11. Vue du dimanche soir

`GET /api/hifz-week?classId=<id de la classe>&weekStart=<samedi>` renvoie, pour chaque élève,
le statut de sa semaine, son avancement et le nombre de séances encore « prévues » qui
auraient dû être marquées. C'est le tableau que l'enseignant ouvre avant d'appeler les
familles. (Interface dédiée : prochain lot, si le besoin se confirme.)

### 12. Vérifier les refus, un par un

- Enseignant **hors périmètre** de l'élève : lecture et écriture refusées (403).
- Parent qui tente d'enregistrer une semaine : refusé, avec « réservé à l'équipe pédagogique ».
- Date qui n'est pas un samedi : refusée, et **le bon samedi est donné** dans le message.
- Semaine sans aucune mémorisation : refusée.
- Cible à 400 versets sur un jour : refusée, « entre 1 et 40 versets ».
- Valider un jour de repos : refusé, « un jour de repos n'a rien à valider ».

### 13. Recette automatique

```bash
python3 install_v5_6_20.py --project /chemin/vers/une/copie --yes
```

Attendu : **9/9** étapes vertes, **aucune** ligne `[harness]`, campagne
`440 passés, 1 ignoré`. Un échec nomme le fichier fautif.

---

## Retour arrière

```bash
psql "$DATABASE_URL" -f drizzle/0012_v5_hifz_weekly_plan.down.sql
```

Le retour arrière **refuse** de supprimer les tables tant qu'une semaine publiée existe : il
ne détruit pas le travail des enseignants sans le dire. Pour forcer, dans la même session :

```sql
SET LOCAL my.allow_data_loss = '1';
-- puis exécuter le contenu du .down.sql
```

Les autres tables (élèves, présence, mémorisations, objectifs du jour, années scolaires) ne
sont pas touchées. Les objectifs du jour déjà alimentés restent : ce sont des faits.

---

## Détail technique (équipe)

- **Module pur** `src/lib/hifz-week.ts` : `weekStartOf`, `weekDates`, `humanDate`,
  `spacedReviewDays`, `proposeWeek`, `checkWeekPlan`, `weekProgress`, `pendingSessions`,
  `planStatusLabel`, `sessionStatusLabel`. Aucune lecture d'horloge : toutes les dates sont
  fournies, donc testables un vendredi 13 comme un autre jour.
- **Route** `src/app/api/hifz-week/route.ts` : `GET` (élève ou classe), `POST` avec les
  actions `save`, `publish`, `close`, `complete-session`. Direction et enseignant du
  périmètre écrivent ; la famille lit **seulement** ce qui est publié.
- **Écran** `src/components/learning/weekly-hifz-panel.tsx`, branché en quatrième onglet de
  `src/components/views/learning.tsx` (`canEdit` = direction ou enseignant).
- **Effets de bord** : marquer une séance faite alimente `daily_goals` du jour concerné
  (mémorisé ou révisé), sans toucher aux points ni aux séries — éviter le double comptage
  avec le flux de révision existant.
- **Migration** `0012` : `hifz_week_plans` (une ligne par élève et par semaine, statut
  `draft|published|closed`, cibles, focus, trace de publication) et `hifz_week_sessions`
  (jour 0–6, type `hifz|murajaa|rest`, plage de versets, cible, statut, note).
- **Tests** : `tests/unit/hifz-week.test.ts` (27 cas : weekend, J-1/J-3/J-7, charge adaptée
  à la maîtrise, refus des semaines intenables, avancement) et
  `tests/integration/hifz-week.test.ts` (16 cas : brouillon invisible à la famille, une
  semaine par élève, publication, clôture, objectifs du jour, périmètre).
- **Convention à retenir** : `day_index` 0 = **vendredi** … 6 = **jeudi**, et `week_start` est
  toujours un **vendredi** (corrigé en V5-6.21 ; voir ce document-là pour la migration de
  réalignement).
