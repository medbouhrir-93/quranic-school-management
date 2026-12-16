# V5-6.4 — Nouveau rendu des questionnaires de Tajwid

Ce lot ne change **aucune règle, aucune donnée, aucune migration**. Il ne remplace que
l'apparence des écrans de questionnaires.

## Ce qui était reproché

L'ancien écran affichait les questions **en liste verticale** (140 lignes à faire défiler),
avec une écriture qui ne ressemblait pas au reste de l'application. C'était lisible pour
remplir un fichier, pas pour enseigner.

## Ce qui est livré

### 1. Passation de l'élève — une question par écran

- Une **diapositive** par question : carte blanche, grands caractères.
- L'énoncé en français dans la police des titres de l'application, l'arabe en très grand
  au centre (`2.6rem`, interligne `1.9`), calligraphie Naskh comme ailleurs sur le site.
- Les 4 réponses sont des **cartes numérotées 1 à 4**, empilées deux par deux.
- Navigation : boutons *Précédent* / *Suivant* et **flèches du clavier** ; touches **1 à 4**
  pour répondre sans la souris.
- Barre de progression et points d'avancement discrets en haut de la carte.
- Le dernier écran propose **« Terminer et envoyer »**.

### 2. Ce qui n'est pas repris des jeux d'enfants

Les jeux d'Otrojah utilisent un chronomètre, des points en direct, des vies, un classement.
Ces mécanismes sont **volontairement absents** : le public est adulte, on cherche la justesse
du raisonnement, pas la vitesse. Aucun compte à rebours, aucun score affiché pendant l'épreuve,
aucun classement.

Les réponses libres **ne sont jamais notées automatiquement** : elles attendent la correction
de l'enseignant, et l'écran de résultat le dit explicitement.

### 3. Relecture de l'enseignant — une carte à la fois

La banque n'est plus une liste de 140 lignes mais un **empilement de cartes** :

- filtres en pastilles avec compteurs (*Tout 140 · brouillon 130 · proposé 6 · publié 4*) ;
- chaque carte montre l'énoncé, l'arabe, les réponses (la bonne en vert), l'explication et
  l'origine (sourate, règle, niveau) ;
- trois décisions : **Proposer**, **Publier**, **Écarter** — et, après chaque décision,
  l'application **passe automatiquement à l'item suivant** ;
- onglets **Banque / Questionnaires / Passations**.

La règle à deux temps est inchangée : un enseignant *propose*, la direction *publie*.
Un élève ne voit jamais un item non publié.

### 4. Page d'entrée

La page `/ahl-alquran/tajweed` reprend le même langage visuel (en-tête dégradé vert, lignes
arrondies) que le reste des jeux, pour que le module ne ressemble plus à un formulaire.

## Polices

Aucune nouvelle police n'a été introduite. Les trois familles de l'application sont réutilisées :

| Usage | Police |
|---|---|
| Titres, énoncés | `--font-display` (Iowan Old Style / Palatino / Georgia) |
| Texte courant, boutons | `--font-sans` (Avenir Next / Segoe UI / Helvetica) |
| Arabe coranique | `.arabic` (Traditional Arabic / Noto Naskh / Amiri), sens droite→gauche |

## Vérifications passées avant livraison

- `npx tsc --noEmit` : aucune erreur.
- `npx eslint` sur les trois fichiers modifiés : aucun problème.
- `npx next build` : les routes `/ahl-alquran/tajweed` et `/ahl-alquran/tajweed/[id]` sont générées.
- `npx vitest run` : **205 tests passés, 1 ignoré** sur les deux variantes de base de données
  (dont celle qui reproduisait l'incident de l'index hérité).

## Aperçu à regarder en premier

`docs/lot4/apercu-diapositives.html` — trois cadres : la diapositive de l'élève, la carte de
relecture de l'enseignant, l'écran de résultat. Il s'ouvre dans n'importe quel navigateur et
s'imprime tel quel.

## Ce qui reste à faire après installation

1. Ouvrir `/ahl-alquran/tajweed` et vérifier que l'écran affiche bien **une** question, pas une liste.
2. Se connecter en enseignant : proposer 3 ou 4 items.
3. Se connecter en direction : publier ces items.
4. Se connecter en élève : passer le questionnaire et vérifier les flèches et les touches 1 à 4.
5. Dites-moi si la taille de l'arabe doit augmenter ou diminuer : c'est une valeur unique
   (`2.6rem`) que je change en une ligne.
