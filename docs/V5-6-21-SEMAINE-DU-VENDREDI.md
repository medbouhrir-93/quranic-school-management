# V5-6.21 — La semaine commence le vendredi

**Lot :** V5-6.21 (correctif de V5-6.20) · **Version installée :** `V5-BATCH-6.21` · **Précédent :** V5-6.20 (plan hebdomadaire)
**Migration :** `0013_v5_week_starts_on_friday.sql` (réalignement des données) + son `.down.sql`

Vous avez dit : **mon école commence le vendredi**, et **aucun jour n'est férié par
principe** — le repos se décide au cas par cas, classe par classe.

Le plan hebdomadaire livré en V5-6.20 partait de l'hypothèse inverse (semaine samedi →
vendredi, vendredi sans séance). Cette hypothèse était la mienne, pas la vôtre. Ce correctif
la remplace, et **réaligne les semaines déjà saisies sans perdre une séance**.

---

## Ce qui change

| | Avant (V5-6.20) | Maintenant (V5-6.21) |
|---|---|---|
| Premier jour | Samedi | **Vendredi** |
| Dernier jour | Vendredi | **Jeudi** |
| Jour de repos fixe | Vendredi | **Aucun** |
| Jours travaillables | 6 (samedi → jeudi) | **7** |
| Jours sans séance | Vendredi imposé | Ceux qui dépassent la cadence de l'élève, écrits « jour sans séance » |
| Cadence | 5 séances par défaut | Inchangée, réglable **élève par élève** |

Conséquence concrète : avec une cadence de 5, la semaine propose **vendredi, samedi,
dimanche, lundi, mardi**, et écrit **mercredi et jeudi** comme jours sans séance. Avec une
cadence de 7, les sept jours sont travaillés — c'est désormais accepté.

---

## Étapes de vérification, dans l'ordre

### 1. Installer

```bash
python3 install_v5_6_21.py /chemin/vers/lapplication
```

L'installeur sauvegarde (fichiers + export de la base), applique `0013`, reconstruit, teste,
et nomme le fichier fautif en cas d'échec.

### 2. Lire le message de réalignement

Dans le journal de migration, vous devez voir :

```
0013 : semaine réalignée sur le vendredi — N semaine(s) concernée(s), M séance(s) au total (aucune mémorisation perdue).
```

Si vous n'aviez encore créé aucune semaine, `N = 0` : rien à réaligner, c'est normal.

En cas de doute sur ce qui a bougé, la requête de contrôle est dans l'en-tête du `.down.sql`.

### 3. Vérifier l'ancrage en base

```sql
SELECT count(*) FROM hifz_week_plans WHERE EXTRACT(DOW FROM week_start) <> 5;
```

Attendu : **0** (aucune semaine ancrée ailleurs que sur un vendredi). L'installeur le vérifie
aussi sous le nom `ancrage_semaine`.

### 4. Reconstruire et redémarrer

```bash
npm ci
npx next build
npm run start
```

### 5. Ouvrir le plan de la semaine

Apprentissage → onglet **Plan de la semaine**. Vérifier :

1. le bandeau de dates commence par un **vendredi** et finit par un **jeudi** ;
2. la colonne des jours affiche **Vendredi, Samedi, Dimanche, Lundi, Mardi, Mercredi, Jeudi** ;
3. la proposition place la première séance de mémorisation sur le **vendredi** ;
4. les jours au-delà de la cadence affichent **« Pas de séance »**, sans mention de vendredi.

### 6. Vérifier une semaine déjà saisie

Ouvrir une semaine créée avant ce correctif :

- l'ancre est passée au **vendredi précédent** ;
- **chaque séance a gardé sa date réelle** : une mémorisation du samedi reste le samedi ;
- le vendredi n'est plus un jour férié : il apparaît comme jour sans séance (aucune séance
  n'y est inventée — on ne remplit pas un calendrier à la place de l'enseignant) ;
- le statut (brouillon / publié / clôturé) et l'historique de publication sont intacts.

### 7. Régler les cas particuliers, classe par classe

1. Choisir un élève dont la classe travaille six jours.
2. Modifier sa semaine : cocher le **mercredi** ou le **jeudi** comme jour de mémorisation.
3. Enregistrer, publier.

Attendu : la semaine accepte désormais sept jours ; aucune erreur « jour de repos ».

### 8. Vérifier les refus

- Envoyer une date de **samedi** comme début de semaine : refusé, et le **bon vendredi** est
  donné dans le message.
- Envoyer une semaine sans aucune mémorisation : refusée.
- Valider un jour « sans séance » : refusé (« un jour de repos n'a rien à valider »).

### 9. Recette automatique

```bash
python3 install_v5_6_21.py --project /chemin/vers/une/copie --yes
```

Attendu : **9/9** étapes vertes, **aucune** ligne `[harness]`, campagne `445 passés, 1 ignoré`.

---

## Retour arrière

```bash
psql "$DATABASE_URL" -f drizzle/0013_v5_week_starts_on_friday.down.sql
```

Le retour arrière réancre les semaines sur le samedi et rétablit le vendredi férié, pour que
le code de V5-6.20 retrouve ses semaines. Il **refuse** de s'exécuter si deux semaines se
retrouveraient sur le même samedi (mieux vaut s'arrêter que fusionner deux plans) et ne
supprime aucune mémorisation.

---

## Détail technique (équipe)

- **Module** `src/lib/hifz-week.ts` : `WEEK_FIRST_DAY = 5` (vendredi), `SCHOOL_DAYS` couvre
  les sept jours, `DAY_LABELS_FR` commence par « Vendredi », la constante `REST_DAYS` a
  disparu (plus de jour férié codé en dur), le libellé d'un jour non travaillé est
  « Jour sans séance ».
- **Écran** `src/components/learning/weekly-hifz-panel.tsx` : ordre des jours corrigé,
  calcul de la semaine courante basé sur le vendredi, sous-titre réécrit.
- **Migration** `0013` : retire les lignes de repos de l'ancien vendredi, décale les séances
  d'un jour (**dates préservées**), recule l'ancre au vendredi précédent, réinsère les lignes
  de repos manquantes. Idempotente (seules les semaines ancrées sur un samedi sont touchées),
  transactionnelle, avec garde-fou anti-collision. L'index d'unicité
  `(plan_id, day_index, kind)` est retiré puis rétabli **dans la même transaction** : un
  décalage ligne à ligne le heurte sinon — c'est exactement l'erreur que la recette a
  attrapée du premier coup.
- **Vérification ajoutée** : `ancrage_semaine` = nombre de semaines non ancrées sur un
  vendredi, doit valoir `0`.
- **Tests** : 29 cas unitaires (dont « sept séances laissent zéro jour sans séance » et
  « le jour 0 est le vendredi ») et 19 cas d'intégration (dont « un samedi n'est plus une
  ancre » et « sept jours travaillés sont acceptés »).
