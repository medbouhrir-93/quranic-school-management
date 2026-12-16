# V5-6.63 — Quatorze diapositives, ramenées à dix

**La demande** : « il y a beaucoup de diapositives qui montrent la même chose —
réduis, fusionne ce qui doit l'être, enlève ce qui se répète. Et la première doit
donner une idée claire de l'école : pour l'administrateur, la gestion financière et
tout le personnel ; pour l'enseignant, la présence, l'absence et tout ce qui le
concerne ; et de même pour les élèves et les parents. »

## 1. Ce qui se répétait vraiment

| Deux diapositives | La même question posée deux fois |
| --- | --- |
| **Vue d'ensemble** · **Centre de contrôle** | « où en est l'école ? » — deux écrans, deux façons de compter |
| **Finances** · **Relances de paiement** | « où en est l'argent ? » — les relances ne parlent que des impayés du même registre |
| **Cercle familial** · **Parcours et récompenses** | « où en est mon enfant ? » — mêmes souvenirs, mêmes retours, mêmes badges |
| **Jeux du Coran** · **Nourania** | « où en est la pratique interactive ? » — même enfant, même séance de dix minutes |
| **Gestion de l'école** · **Outils pédagogiques** | « où en est le travail des enseignants ? » — devoirs, évaluations et rapports |

## 2. La règle appliquée

**Une entrée = une question.** Quand deux écrans répondent à la même, ils
deviennent deux **sections** d'une même entrée — onglets quand il n'y en a que
deux ou trois (la règle du 6.48 le permet), liste verticale au-delà. Rien n'est
retiré du produit : tout ce qui était atteignable le reste.

| Avant (14) | Après (10) |
| --- | --- |
| Vue d'ensemble, Apprentissage du Coran, Studio, Jeux du Coran, Nourania, Élèves, Outils pédagogiques, Gestion de l'école, Cercle familial, Parcours et récompenses, Finances, Relances de paiement, **Centre de contrôle**, Calendrier | **Vue d'ensemble**, Apprentissage du Coran, Studio coranique, **Jeux & Nourania**, Élèves, Outils pédagogiques, Gestion de l'école, **Cercle familial** *(+ parcours)*, **Finances** *(+ relances)*, Calendrier |

Le centre de contrôle garde sa page et sa porte : il s'ouvre depuis la vue
d'ensemble de la direction, et son adresse directe `/admin/overview` reste
valable. Il n'occupe simplement plus une ligne du menu à côté d'un écran qui
répond déjà à la même question.

**Par rôle** : direction 14 → **10** · enseignant 10 → **8** · parent 8 → **6** ·
élève 8 → **6**.

## 3. La première diapositive, par rôle

Elle est maintenant calculée dans `src/lib/overview-sheet.ts` — pur, testé, sans
React ni base — et rendue par `src/components/views/overview.tsx`.

**Direction** : élèves actifs, présence du jour, équipe (enseignants, heures
approuvées ce mois, corrections à examiner), **argent** (encaissé, en attente,
dépenses du mois, solde), travail en attente (évaluations, révisions, devoirs),
élèves à suivre, ce qui arrive au calendrier, et le lien vers le centre de
contrôle pour comparer par période.

**Enseignant** : ses classes avec salle, horaire et lien de réunion ; ses élèves ;
la présence enregistrée dans ses classes aujourd'hui ; ses heures approuvées ; ce
qui attend une correction ; et les élèves de ses classes qui décrochent.

**Parent / élève** : l'objectif du jour en pourcentage, la présence, les devoirs
ouverts, la maîtrise des passages, le dernier retour écrit de l'enseignant, la
prochaine évaluation, les célébrations et les nouvelles de l'école.

**La règle des chiffres ne change pas** : ce qui n'est pas encore mesuré vaut
`null` et s'affiche « — ». Jamais zéro : un zéro se lit comme une mesure.

## 4. Gestion de l'école : onze sections → huit

| Avant | Après |
| --- | --- |
| Enseignants et employés | Enseignants et employés *(inchangé)* |
| Groupes-classes · **Emploi du temps** | **Classes** — deux onglets |
| **Registre du jour** · **Statistiques du mois** | **Présences** — deux onglets |
| **Pointage** · **Feuille & relevé** | **Enseignants : pointage & heures** — deux onglets |
| Remplacements, Année scolaire, Rapport mensuel, Journal d'audit | inchangés |

Les événements à venir, qui vivaient à la fois dans l'emploi du temps *et* dans le
calendrier, n'ont plus qu'une porte : le calendrier.

## 5. Compatibilité

Les anciennes adresses restent valables, par `resolveNavTarget()` :
`#journey` → Cercle familial (parcours), `#reminders` → Finances (relances),
`#quran-games` et `#nourania` → Jeux & Nourania, `#control-center` → Vue
d'ensemble. Une cible interdite au rôle retombe sur la vue d'ensemble : jamais
d'écran blanc.

## 6. Vérifications

| Contrôle | Résultat |
| --- | --- |
| `tsc --noEmit` | 0 erreur |
| `eslint . --max-warnings=0` | 0 |
| `vitest run` | **975 réussis / 1 ignoré (976)**, 75 fichiers |
| `next build` | compilé, 10 pages générées |
| Tests neufs | `navigation.test.ts` (16), `overview-sheet.test.ts` (16) |
