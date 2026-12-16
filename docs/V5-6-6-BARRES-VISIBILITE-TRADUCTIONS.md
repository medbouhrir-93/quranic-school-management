# V5-6.6 — Barres lisibles, questions de la direction visibles, traductions corrigées

Trois reproches, trois corrections. Aucune migration, aucune donnée détruite.

## 1. « La police et la taille des lettres dans la barre, c'est encore pas bon »

La barre avait deux défauts mesurables :

| | Avant | Maintenant |
|---|---|---|
| Titre | 20 px, **tronqué** (`…` dès que le titre était long) | **24 px**, police des titres, retour à la ligne au lieu d'être coupé |
| Sous-titre | **11 px** | **14 px** |
| Étiquettes (filtres, onglets, badges) | 11 px | 12 px |
| Réponses de l'élève | 14 px | 15 px |

Aucune police nouvelle : ce sont toujours `--font-display` (titres), `--font-sans`
(texte) et `.arabic` (Naskh), les trois familles de l'application.

**Point à trancher par vous :** le titre est en police des titres (celle des jeux
d'Otrojah). Si vous préférez la police simple du reste du site pour la barre, c'est
**une ligne** à changer — dites-le et je renvoie l'installeur.

## 2. « Les questions imposées par la direction, ni l'enseignant ni l'étudiant ne peuvent les voir »

Cause exacte : une imposition ne pouvait viser **qu'une Halaqa**. La
direction publiait, créait un questionnaire, l'imposait… et le résultat
dépendait d'une Halaqa renseignée sur l'élève. Sans Halaqa (ou pour un élève
hors Halaqa), **personne** ne voyait rien — ni l'élève, ni l'enseignant.

Trois façons d'imposer existent maintenant, et une seule règle les lit :

1. **Une Halaqa** — comme avant ;
2. **Un élève nommé** — pour un rattrapage, sans créer une Halaqa d'une personne ;
3. **Toute l'école** — réservé à la direction. Tous les élèves le voient, **y
   compris ceux qui n'appartiennent à aucune Halaqa**.

Autres corrections du même défaut :

- la liste de l'élève n'exige plus qu'il ait une Halaqa ;
- l'enseignant voit, dans l'onglet *Questionnaires*, ceux imposés à ses Halaqas
  **et** ceux imposés à toute l'école, avec l'étiquette **direction** ;
- chaque imposition affiche désormais sa cible : « toute l'école », « élève
  nommé », « Halaqa · nom » ;
- un questionnaire **sans aucune imposition** affiche en clair : « non imposé —
  personne ne le voit ». C'est ce qui manquait pour comprendre le silence ;
- un enseignant n'impose jamais à toute l'école : la règle d'isolation par
  Halaqa ne bouge pas (testé).

## 3. « La traduction FR / AR est mal faite »

Trois défauts, une règle par défaut :

| Défaut | Correction |
|---|---|
| mots latins dans une phrase arabe : « استمع إلى Al-Ikhlas 4 » | nom de sourate **arabe** : « سورة الإخلاص، الآية ٤ » |
| chiffres occidentaux en arabe : « 2 حركات » | chiffres arabo-indiens et formes correctes : « حركتان », « ٤ حركات » |
| lettre nue au milieu du français : « sur ن dans … » | nom de la lettre : « sur la lettre nūn (ن) », et en arabe « في النون » |

Cinq tests bloquants interdisent désormais : un mot latin dans un texte arabe,
un chiffre occidental dans un texte arabe, un énoncé arabe hors alphabet arabe,
une lettre non nommée en français, et une durée écrite en chiffres en arabe.

**Point important pour votre base déjà semée :** la signature d'un item ne dépend
que de sa position (sourate, verset, mot, règle), jamais de son texte. Un simple
« ne rien insérer si l'item existe » aurait donc **laissé vos 140 anciens libellés
en place pour toujours**. Le semis met maintenant à jour **le texte** de chaque
item existant, sans jamais toucher à son état de validation (`status`, qui a
proposé, qui a publié). Un item publié reste publié ; un brouillon reste un
brouillon. Les éventuels doublons fantômes sont supprimés **seulement** s'ils sont
générés *et* encore en brouillon.

## Ce qui est livré pour relire

- `docs/lot4/banque-140-items.html` — les 140 questions, FR/EN/AR, imprimable.
- `docs/lot4/banque-140-items.csv` — tableur (arabe correct dans Excel).
- `docs/lot4/banque-140-items.json` — export complet.
- `docs/lot4/apercu-diapositives.html` — barre, diapositive, avant/après des
  traductions, et les trois formes d'imposition.

## Vérifications faites avant livraison

- `npx tsc --noEmit` : aucune erreur.
- ESLint sur les fichiers du lot : aucun problème.
- `npx next build` : routes `/ahl-alquran/tajweed` et `/ahl-alquran/tajweed/[id]` générées.
- `npx vitest run` : **212 tests passés, 1 ignoré** (dont 7 nouveaux : trois sur
  l'imposition — école, élève nommé, refus d'un enseignant — et cinq sur la
  qualité des traductions).
- Installation simulée par-dessus V5-6.3, avec un fichier de migration hors lot
  planté : il est nommé, mis hors service, et les 9 étapes passent.

## Étapes pour vous

1. Poser `install_v5_6_6.py` à la racine du projet.
2. Fermer le serveur (`Ctrl+C`).
3. Lancer `python install_v5_6_6.py`, puis taper `O`.
4. Lire l'étape 2 : elle nomme les fichiers remplacés et, s'il y en a, la migration hors lot.
5. Lire l'étape 8 : les tests doivent passer (212).
6. Relancer `npm run dev`, ouvrir `/ahl-alquran/tajweed`.
7. En direction : onglet *Questionnaires* → choisir un questionnaire → **Destinataire : Toute l'école** → *Imposer*.
8. En élève : le questionnaire doit apparaître avec « imposé par la direction à toute l'école ».
9. Enseignant : il doit le voir aussi, avec l'étiquette **direction**.
