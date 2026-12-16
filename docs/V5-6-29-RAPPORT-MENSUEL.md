# V5-6.29 — Le rapport mensuel consolidé

**Lot :** V5-6.29 · **Version installée :** `V5-BATCH-6.29` · **Précédent :** V5-6.28 (diagnostic de lint)
**Base de données :** **aucune modification.**

Point **V6.4** de l'audit du 26/11, le dernier qui restait « partiel » côté pédagogie.

---

## Le manque, tel qu'il se vivait

Trois écrans existaient, chacun juste, chacun séparé : le **registre de présence** (V5.4),
les **évaluations de récitation** (Studio) et les **révisions** (Hifz / Muraja'a). La
direction, elle, a besoin de la phrase inverse :

> « Ce mois-ci, quelles classes vont bien, et quels élèves faut-il voir ? »

Y répondre demandait d'ouvrir trois onglets, de noter des chiffres sur un papier, puis de
croiser à la main. C'est exactement le travail qu'un logiciel doit faire.

---

## Ce que le lot apporte

### Un onglet « Rapport mensuel »

Un mois, une classe (ou toutes), et **une page** :

- quatre compteurs : **taux de présence**, **part des élèves évalués**, **moyenne**,
  **élèves à voir** ;
- un **tableau par classe** : élèves, taux, évalués, moyenne, alertes ;
- un encadré **« À revoir ce mois-ci »** qui nomme les élèves et **pourquoi** ;
- un **tableau par élève** : taux, absences (dont justifiées), évaluations notées sur
  planifiées, moyenne, révisions faites ;
- l'**export CSV du même mois**, à côté : on regarde ici, on imprime là.

### Quatre raisons d'alerte, jamais un score opaque

| Code | Quand il tombe |
|---|---|
| `low_attendance` | taux de présence < 80 %, **sur au moins 3 jours saisis** |
| `unjustified_absences` | 2 absences injustifiées ou plus dans le mois |
| `no_evaluation` | **aucune note** ce mois (une évaluation planifiée puis oubliée compte ici) |
| `low_scores` | moyenne des notes < 60 % |

Un écran qui dirait seulement « risque : élevé » serait inutilisable en réunion. Ici, le
motif est écrit à côté du nom.

---

## Les règles, et celles qu'on a refusées

- **Une évaluation sans note n'est pas un zéro.** Elle est comptée comme *planifiée*, mais
  ne tire aucune moyenne vers le bas, et fait apparaître l'élève comme « non évalué » — ce
  qui est le vrai problème à traiter.
- **Un élève très évalué ne pèse pas plus qu'un autre** : la moyenne d'une classe est la
  moyenne des moyennes individuelles, pas celle de toutes les notes mélangées.
- **Une révision planifiée mais non faite n'est pas faite** : seules celles qui portent une
  date de fin ou un résultat comptent.
- **Un taux faible sur un ou deux jours ne déclenche rien** : deux jours d'absence après une
  rentrée ne disent pas qu'un élève décroche. Il faut trois jours saisis.
- **Rien n'est recalculé** : le rapport de présence est produit par la **même fonction** que
  l'onglet des présences et le CSV ; les moyennes viennent des mêmes lignes que le Studio.
  Deux écrans ne peuvent pas se contredire.

## Le périmètre

Identique à celui du registre et de l'export : direction = toutes les classes, enseignant =
celles où il enseigne réellement (remplacements actifs compris) ; une classe hors périmètre
est **refusée (403)** et non silencieusement retirée ; une famille n'obtient rien, même en
connaissant l'URL. La route est en **lecture seule** : un rapport n'écrit jamais.

## Vérifications

- **16 tests unitaires** : retard = présence, jour non saisi = rien, évaluation sans note,
  évaluation hors période, révision non faite, poids égal des élèves, les quatre alertes,
  seuil des trois jours, couverture, classe vide avec taux vides, export et échappement CSV.
- **5 tests d'intégration** sur de vraies tables : période invalide (400), famille et
  visiteur refusés (403), croisement exact des trois sources, enseignant limité à ses classes
  et classe des autres refusée (403), CSV identique à l'écran (BOM vérifié sur les octets).
- Campagne complète : **558 tests passés / 1 ignoré** (559), 39 fichiers verts.
- `eslint --max-warnings=0`, `tsc --noEmit`, `next build` : propres.
- Recette installeur : 9/9, `0` test marqué `[harness]`.

## Retour arrière

Aucune migration, aucune donnée écrite. Trois fichiers ajoutés (module, route, panneau),
deux modifiés ; retirer l'onglet suffit à revenir à l'état d'avant.
