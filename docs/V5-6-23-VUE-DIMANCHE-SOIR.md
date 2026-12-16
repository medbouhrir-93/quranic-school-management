# V5-6.23 — La vue du dimanche soir

**Lot :** V5-6.23 · **Version installée :** `V5-BATCH-6.23` · **Précédent :** V5-6.22 (import Excel)
**Base de données :** **aucune modification.** Pas de migration, pas de colonne, pas d'index.

C'était le dernier point laissé ouvert en V5-6.20 : la route du tableau de classe existait,
l'écran manquait. Le voici.

Le soir du dimanche, un enseignant ne rédige pas — il **regarde**. Il veut savoir, en dix
secondes : dans ma classe, qui a une semaine prête, qui n'a rien, et qu'est-ce qui traîne
encore en brouillon (donc invisible pour les familles).

---

## Ce qu'on voit

Onglet **« Plan hebdomadaire »** de la fiche d'un élève, en haut de l'écran, pour la
direction et les enseignants — les familles ne voient pas cette partie, seulement leur
propre semaine publiée.

| Élément | Ce qu'il dit |
|---|---|
| Sélecteur de classe | La classe qu'on surveille |
| Flèches de semaine | Semaine en cours, ou la suivante — celle qu'on prépare |
| **Élèves** | Combien d'élèves dans la classe |
| **Rien de préparé** | Rouge dès qu'un élève n'a aucun plan cette semaine |
| **Encore en brouillon** | Un brouillon n'est pas visible par la famille : c'est le piège classique |
| **Publiés** | Ce que les familles peuvent lire aujourd'hui |
| Bandeau | Séances prévues, séances restant à faire, séances à rattraper |
| Tableau | Une ligne par élève : statut, avancement (faites/prévues), séances à rattraper, bouton |
| Bouton de ligne | « Préparer la semaine » si rien n'existe, « Ouvrir la semaine » sinon — il ouvre la fiche de cet élève juste en dessous |
| Phrase d'alerte | « 3 élèves n'ont rien de préparé pour cette semaine. » — et si tout est prêt, elle se tait |

Repères respectés : la semaine va **du vendredi au jeudi**, il n'y a **aucun jour de repos
fixe**, et la date affichée est celle de la vraie semaine (par exemple « Semaine du
vendredi 20 novembre 2026 au jeudi 26 novembre 2026 »).

---

## Ce que cet écran ne fait pas

Il **n'écrit rien**. Aucune proposition n'est acceptée, aucune semaine n'est publiée depuis
cette vue : on lit, on repère, puis on ouvre la fiche de l'élève pour agir. C'est
volontaire — un écran de surveillance qui modifie des semaines en un clic est un écran sur
lequel on finit par cliquer par erreur un dimanche soir.

Il ne remplace pas la fiche élève : il y renvoie.

---

## Ce qui a été vérifié

- Le résumé de classe est une fonction pure, testée sur les cas qui comptent : classe vide,
  un élève sans rien, plusieurs brouillons, tout publié (l'alerte se tait), séances à
  rattraper cumulées.
- La navigation de semaine passe d'un vendredi au vendredi suivant, y compris au changement
  de mois et d'année (`2026-12-25` → `2027-01-01`).
- Côté serveur, la route renvoie bien ce que l'écran affiche : statut, libellé, avancement,
  séances à rattraper, et **« Rien de préparé »** pour un élève sans plan.
- Une famille reçoit toujours un refus sur cette vue (403) : elle ne voit que sa propre
  semaine, une fois publiée.

**Recette complète, base reconstruite :** 9/9, `0` test marqué `[harness]`,
**485 tests passés / 1 ignoré** (486), `tsc` et `eslint` propres, `next build` réussi.

---

## Pour revenir en arrière

Ce lot ne touche pas la base. Restaurer les fichiers sauvegardés par l'installeur suffit ;
l'écran disparaît et la fiche élève retrouve son onglet « Plan hebdomadaire » comme avant.
