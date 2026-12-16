# V5-6.27 — Le titulaire absent, et les remplaçants

**Lot :** V5-6.27 · **Version installée :** `V5-BATCH-6.27` · **Précédent :** V5-6.26 (statistiques de présence)
**Base de données :** **aucune modification.**

> « Lorsque je choisis une classe je dois voir que son prof titulaire (absent), mais
> pour les remplaçants je peux voir tous les enseignants. »

Le formulaire de remplacement proposait **tous** les enseignants dans les deux listes.
On pouvait donc enregistrer qu'un professeur absent était le titulaire d'une classe qu'il
n'enseigne pas — un état qui n'existe pas dans l'école, et qui faussait ensuite les
statistiques de remplacement (qui remplace qui, à quelle fréquence).

---

## Ce qui change

| Liste | Avant | Maintenant |
|---|---|---|
| **Titulaire (absent)** | tous les enseignants | **seulement le(s) titulaire(s) de la classe choisie** |
| **Remplaçant** | tous les enseignants | **tous les enseignants de l'école**, sauf le titulaire |

- Choisir une classe **présélectionne son titulaire** : on déclare une absence, on ne la
  cherche pas dans une liste de trente noms.
- Une **Halaqa tenue à deux** propose ses deux titulaires, et laisse choisir lequel est
  absent — deviner à la place de la direction serait une invention.
- Le **remplaçant** reste ouvert à **tout enseignant de l'école** : un remplacement est un
  imprévu, le restreindre au même niveau ou à la même matière le rendrait impossible au
  dernier moment. Le titulaire lui-même est exclu, pour que le refus du serveur n'arrive
  pas après coup.

## Quand la règle ne peut pas s'appliquer

Deux cas existent, et dans les deux l'écran **le dit** au lieu de faire semblant :

1. **La classe n'a pas de titulaire** → la liste retombe sur tous les enseignants, avec le
   message « Ce groupe n'a pas de titulaire : choisissez l'absent manuellement. »
2. **Le titulaire n'a pas encore de compte** → la liste retombe également sur tous les
   enseignants, mais **nomme** la personne : « Aucun compte pour Sœur Fatima : choisissez
   l'absent manuellement. » C'est le cas typique d'un enseignant ajouté depuis « Enseignants
   et employés », qui n'écrit qu'une fiche `staff` — même cause que le bug corrigé en
   V5-3.2, et le remède reste le même : lui créer un compte.

On ne bloque donc jamais la direction : le remplacement peut être urgent. On l'empêche
seulement de croire que le choix était contraint.

## Ce qui n'est pas changé

Le serveur **ne refuse pas** un titulaire qui ne serait pas celui de la classe : une école
peut légitimement désigner un autre enseignant responsable de l'absence (co-responsabilité,
classe sans titulaire, direction qui enseigne). La restriction vit dans l'écran, où elle
aide ; elle ne devient pas une règle de refus qu'on contournerait en appelant l'API. La
validation existante demeure : les deux enseignants doivent être **actifs** dans l'école, et
différents l'un de l'autre.

## Vérifications

- **12 tests unitaires** sur la règle : titulaire unique, co-titulaires d'une Halaqa, aucune
  classe choisie, classe sans titulaire, titulaire sans compte (nommé mais non choisissable),
  titulaire parti, remplaçants = tout le monde sauf le titulaire, ordre stable, choix
  automatique.
- **2 assertions d'intégration** sur les données réelles : une classe rattachée à son
  titulaire expose son nom ; une classe dont l'enseignant n'a pas de compte expose son nom
  **sans** le rendre choisissable ; une Halaqa expose ses deux titulaires.
- Campagne complète : **526 tests passés / 1 ignoré** (527), 36 fichiers verts.
- `eslint --max-warnings=0`, `tsc --noEmit`, `next build` : propres.
- Recette installeur : 9/9, `0` test marqué `[harness]`.

## Retour arrière

Aucune migration, aucune donnée touchée. Les remplacements déjà enregistrés restent tels
quels : la règle ne vaut que pour les **nouveaux** formulaires.
