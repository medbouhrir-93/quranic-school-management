# V5-6.8 — La banque enfant d'Otrojah parle enfin correctement arabe

## Pourquoi ce lot

Le client a signalé une traduction FR/AR fautive. La banque **adulte** (Ahl
Al-Quran) a été corrigée en V5-6.6. La banque **enfant** (Otrojah, 60 questions
générées) portait exactement les mêmes défauts, et un défaut de plus.

| Défaut | Exemple avant | Après |
|---|---|---|
| mot latin dans une phrase arabe | « (Al-Ikhlas 112:4) » | « (سورة الإخلاص، الآية ٤) » |
| chiffre occidental en arabe | « مقدار 2 حركات » | « والمقدار حركتان » |
| lettre nue en français | « sur النَّفَّاثَاتِ dans … » | « sur la lettre nūn (ن) dans … » |
| **la lettre affichée était le mot entier** | « sur la lettre النَّفَّاثَاتِ dans « النَّفَّاثَاتِ » » | la lettre seule, extraite du mot |

Le quatrième point est un vrai défaut de contenu : la question répétait le mot au
lieu de désigner la lettre concernée. Il est corrigé à la source.

## Une seule source de vérité pour les deux banques

Nouveau module `src/lib/tajweed-text.ts` : chiffres arabo-indiens, formes
correctes des durées (`حركتان`, `٤ حركات`), noms des lettres en français et en
arabe, références de sourate dans les deux langues. Les deux banques l'importent.
Une correction de langue se fait désormais à **un seul endroit**.

## La base déjà semée est réellement mise à jour

Le semis enfant n'insérait la banque que si elle manquait : sur une installation
existante, les textes fautifs seraient restés pour toujours. Désormais la version
est portée par `meta.source = "generated@5.6.8"` et le semis **remplace** les
questions générées d'une version antérieure.

Ce remplacement ne touche que des lignes `verified: false` — donc invisibles des
enfants — et aucune table ne les référence : c'est vérifié dans le schéma, pas
supposé.

## Vérifications

- `tsc --noEmit` : aucune erreur.
- ESLint sur les fichiers du lot : aucun problème.
- `next build` : compilation réussie.
- `npx vitest run` : **217 tests passés, 1 ignoré**, dont 4 nouveaux sur la banque
  enfant (aucun mot latin en arabe, aucun chiffre occidental, lettre nommée et
  distincte du mot, sourate nommée dans les deux langues).

## Rien d'autre ne bouge

Aucune migration, aucune donnée d'élève, aucun barème. Les 60 questions enfant
restent `verified: false` : la direction doit toujours les relire avant qu'un
enfant les voie.

## Étapes

1. Poser `install_v5_6_8.py` à la racine du projet.
2. Fermer le serveur (`Ctrl+C`).
3. Lancer `python install_v5_6_8.py`, puis taper `O`.
4. Ouvrir la file de vérification Otrojah : les 60 questions doivent s'afficher avec
   l'arabe corrigé et la lettre nommée.
