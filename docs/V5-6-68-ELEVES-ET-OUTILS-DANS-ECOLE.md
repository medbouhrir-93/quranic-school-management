# V5-6.68 — Les élèves et les outils pédagogiques entrent dans la gestion de l'école

**Date :** 2026-12-02 · **Lot :** 6.68 · **Installeur :** `install_v5_6_68.py`

## La demande

> « in otrojah you can add eleves to Gestion de l'école under Enseignants et personnel »
> « also Outils pédagogiques (you can simplify and make it in Gestion de l'école »
> « in both school »

Et la décision, prise avant d'écrire la première ligne : **les deux diapositives
restent dans la carte** (« keep them as shortcuts »). La fusion ne remplace donc
rien — elle **ajoute une porte là où l'on travaille déjà**, et laisse le
raccourci pour qui va droit au but.

Pour Ahl Al-Quran, la réponse a été « Otrojah only for now » : sa navigation ne
bouge pas. Seul le correctif financier du 6.67 le concerne, et il le concerne
déjà.

## Ce qui change, dans إدارة المدرسة

`Gestion de l'école` passe de **9 à 11 sections**. Deux nouvelles, **juste après
« Enseignants et personnel »** :

| Section | Clé de droit | Ce qu'elle contient |
|---|---|---|
| **Élèves** (`nav.students`) | `students.view` | L'annuaire complet — le même composant `StudentsView` que la diapositive, avec sa recherche, ses filtres, sa pagination, ses fiches |
| **Outils pédagogiques** (`nav.teaching`) | `teaching.manage` | Devoirs Hifz & Morajaa, évaluations individuelles, bilans de progrès — le même `TeachingView` |

Deux lignes de chiffres chacune, comme partout :

- Élèves → « *n* élèves » · « *n* élèves actifs » ;
- Outils pédagogiques → « *n* devoirs » · « *n* évaluations planifiées ».

## Pourquoi ce n'est pas une copie

Les deux sections **rendent le même composant** que leur diapositive
(`StudentsView`, `TeachingView`). Il n'y a pas de second écran à maintenir, pas
de chiffres recalculés ailleurs, pas de risque de divergence : une correction
faite dans l'annuaire se voit aux deux endroits, le jour même.

## Les droits suivent

`src/lib/use-granted-permissions.ts` (nouveau) lit `GET /api/admin/roles` et
répond `allows(clé)`. Tant que la réponse n'est pas arrivée, la fonction répond
avec les **défauts du rôle** : la gestion de l'école affiche donc exactement ce
qu'elle affichait au 6.66, puis s'ajuste si l'école a retiré un droit.

Une école qui retire `teaching.manage` à ses enseignants ne voit pas la section
« Outils pédagogiques » apparaître chez eux — la clé est respectée, pas
seulement affichée.

## Vérifications

| Contrôle | Résultat |
|---|---|
| `tests/unit/section-nav.test.ts` | **31 cas** : onze sections, un seul panneau à la fois, une ligne de contexte et deux lignes de chiffres chacune, aucune barre horizontale |
| `npx tsc --noEmit` · `npx eslint . --max-warnings=0` | 0 erreur, 0 avertissement |
| `npx vitest run` | 1017 passés / 1 ignoré |
| `npx next build` | 75 routes, 0 erreur |
| Navigation | inchangée : **10 entrées** pour Otrojah (les raccourcis restent), 7 pour Ahl Al-Quran |

## Ce que ce lot ne change pas

Aucun module pédagogique n'est modifié : `TeachingView` et `StudentsView` sont
rendus, pas réécrits. Studio, IA, Hifz, Morajaa, Nourania, jeux : intacts. Et la
règle du plafond reste tenue — deux lignes de chiffres, jamais trois, jamais de
« dernière mise à jour » dans la navigation.
