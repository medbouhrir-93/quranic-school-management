# V5-6.9 — Même vert que la plateforme, traitement en lot, Studio qui joue la sourate entière

Cinq retours du 2026-11-26, cinq corrections. Aucune migration, aucune donnée touchée.

## 1. « The colours is not the same green »

Exact. Les écrans de questionnaires utilisaient la palette des **jeux d'Otrojah**
(`#0F4C3A` + dégradé vers le teal `#0D9488`, fond `#F7F5EE`), alors que la
plateforme Ahl Al-Quran utilise **son** vert : `#11352a`, fond `#f6f5ef`, bordures
`#e1e6de`, or `#8c6423` / `#e7d3a0`, texte secondaire `#637268`.

Les trois écrans (liste élève, console, passation) et le menu latéral sont
désormais alignés sur ces valeurs. L'en-tête n'est plus un dégradé : c'est le
vert plein de la plateforme, comme la barre latérale.

## 2. Le menu « Tajweed Quizzes » paraissait secondaire

L'entrée avait un `mt-1` et un rendu légèrement différent des autres. Elle est
maintenant identique aux autres entrées : même hauteur, même taille, même
couleur, même icône, et le libellé est tronqué proprement s'il est trop long.

## 3. « No questions yet, even 29 are published »

Cause exacte, et ce n'était pas un bug : **publier une question ne la montre à
personne**. Un élève ne voit qu'un *questionnaire* qui lui est *imposé*. Avec 29
questions publiées et aucun questionnaire assigné, l'écran élève disait vrai —
mais rien dans l'interface ne l'expliquait.

Deux ajouts :

- un bouton **« Créer et imposer à toute l'école »** dans l'onglet
  *Questionnaires* (direction) : un seul clic crée un questionnaire à partir des
  questions publiées **et** l'impose ;
- sous ce bouton, la phrase qui manquait : « Publier des questions ne les montre
  à personne : il faut un questionnaire, et une imposition. »

## 4. « Tout d'un seul coup »

Nouveau bouton **« Tout publier »** (direction) / **« Tout proposer »**
(enseignant) dans l'onglet *Banque* : il traite les 140 items en un appel.
La règle à deux temps ne change pas — un enseignant propose, la direction publie,
et un enseignant ne peut jamais publier, même en lot (testé).

## 5. « Proposer » sur un compte administrateur

Deux défauts :

- le message disait « Item proposé à la direction » **à la direction elle-même** ;
  il dit maintenant « Item publié. » ;
- le bouton s'appelait « Proposer » pour tout le monde ; il s'appelle
  **« Publier »** quand le compte est administrateur.

## 6. Studio : « toute la sourate » ne jouait qu'un verset

Vrai bug, et il est subtil. Le lecteur audio est caché ; enchaîner les versets
consiste à changer sa source, ce qui déclenche un événement `pause`. Ce `pause`
remettait l'état « verset en cours » à zéro **après** que le verset suivant avait
commencé : la file s'arrêtait donc au premier verset.

Le lecteur suit maintenant le verset courant par référence, et seule l'action
« arrêter » remet l'état à zéro. « Toute la sourate » joue donc tous les versets,
dans l'ordre, avec la vitesse et la répétition choisies.

## Vérifications

- `tsc --noEmit` : aucune erreur.
- ESLint sur les fichiers du lot : aucun problème.
- `next build` : compilation réussie.
- `npx vitest run` : **219 tests passés, 1 ignoré**, dont 2 nouveaux sur le
  traitement en lot et la création-imposition en un geste.

## Étapes

1. Poser `install_v5_6_9.py` à la racine du projet.
2. Fermer le serveur (`Ctrl+C`).
3. Lancer `python install_v5_6_9.py`, puis taper `O`.
4. En direction : onglet *Banque* → **Tout publier** (les 140 en un clic).
5. Puis *Questionnaires* → **Créer et imposer à toute l'école**.
6. En élève : le questionnaire apparaît, avec « imposé par la direction à toute l'école ».
7. Studio : bouton « toute la sourate » → tous les versets s'enchaînent.
