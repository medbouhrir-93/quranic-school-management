# V5-6.11 — Le menu de Tajwid ne peut plus « dériver » : une seule liste, un seul gabarit

## Pourquoi la taille différait encore

Deux raisons, et la première explique tout.

**1. Vous regardiez l'ancien fichier.** Quand l'étape 8 échoue, l'installeur
restaure **tous** les fichiers d'origine (« Restauration des fichiers d'origine…
[OK] »). Les corrections d'interface de V5-6.6 et V5-6.9 n'ont donc jamais été
visibles chez vous : elles étaient annulées à chaque échec. Votre capture montre
donc le menu tel qu'il était **avant** ces lots.

**2. L'entrée avait son propre style.** Elle n'était pas dans la liste commune du
menu : c'était un élément à part, avec ses propres classes. Tant qu'un élément a
ses propres classes, il peut dériver à la moindre modification — et c'est arrivé.

## Ce qui change

`src/components/ahl-alquran/aq-dashboard.tsx` : « Questionnaires de Tajwid » est
désormais une entrée de la **même liste** que « Gestion scolaire » et « Finances »,
rendue par le **même gabarit**. Les deux chemins (bouton et lien) partagent
exactement la même chaîne de classes :

```
flex h-11 w-full items-center gap-3 rounded-xl px-3.5 text-xs font-semibold leading-none transition
```

Même hauteur, même taille de police, même graisse, même espacement, même icône de
17 px, même couleur, même surlignage actif. Il n'existe plus aucun style propre à
cette entrée : elle ne peut plus être plus petite que ses voisines, par
construction.

## Vérifications

- `tsc --noEmit` : aucune erreur.
- ESLint sur le fichier : aucun problème.
- la campagne de tests reste verte (219 passés, 1 ignoré).

## Étapes

1. Poser `install_v5_6_11.py` à la racine du projet.
2. Fermer le serveur (`Ctrl+C`).
3. Lancer `python install_v5_6_11.py`, puis taper `O`.
4. **Vérifier que l'étape 8 passe** : c'est elle qui, en échouant, annulait jusqu'ici
   toutes les corrections d'écran.
5. Ouvrir le menu latéral d'Ahl Al-Quran : les trois entrées doivent être
   strictement identiques de taille et de couleur.
