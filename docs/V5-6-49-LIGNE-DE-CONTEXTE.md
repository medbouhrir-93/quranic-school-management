# V5-6.49 — Une ligne de contexte sous le titre, mais seulement où c'est utile

**Lot** `V5-6.49` · **Installeur** `install_v5_6_49.py` · **Migration** aucune ·
**Précédent** 6.48 · **Rétro-compatible** oui.

---

## 1. La question posée

Après le 6.48, la liste des sections n'affiche plus que les titres. La direction
demande : **« on peut montrer le titre et deux ou trois choses, ou on garde juste
les titres ? »**

C'est une vraie question de conception, pas un détail de style : ce qui change
n'est pas l'esthétique, c'est la **hauteur de la liste**, donc le nombre de gestes
pour atteindre la dernière section.

## 2. Ce que la mesure dit

Trois rendus des **onze** sections de إدارة المدرسة :

| Rendu | Hauteur de la liste | Pour atteindre « سجل التدقيق » |
| --- | --- | --- |
| Titres + compteurs (6.48) | ≈ 490 px | visible **sans défiler** |
| Titre + une ligne de contexte + compteur | ≈ 690 px | un seul geste de molette |
| Titre + trois lignes de chiffres | ≈ 1 060 px | défilement **long**, comme avant 6.48 |

Trois lignes par entrée ne sont donc pas un enrichissement : c'est le défaut
d'origine qui revient, déplacé de la barre horizontale vers la liste verticale.
Et la liste devient un second tableau de bord, en concurrence avec le panneau de
droite qui, lui, est fait pour ça.

## 3. La règle retenue : elle dépend de la longueur de la liste

> **Trois lignes là où la liste est courte ; les titres et les compteurs là où
> elle est longue.**

| Écran | Sections | Rendu |
| --- | --- | --- |
| **الشؤون المالية** | 4 | titre + **une ligne de contexte** + compteur |
| **إدارة المدرسة** | 11 | titre + compteur (inchangé depuis 6.48) |

Le seuil est `MAX_HINT_SECTIONS = 6`, celui-là même où les onglets horizontaux
devenaient impraticables. Les deux décisions (barre horizontale ou liste
verticale ; contexte ou pas) suivent donc **la même frontière** : on n'a pas deux
règles à retenir, mais une.

## 4. Ce qui est livré

- `src/lib/section-nav.ts` : `hint` optionnel sur une section, `sectionHint()`
  (espaces normalisés, chaîne vide → rien, longueur plafonnée à
  `MAX_HINT_LENGTH = 56` caractères avec `…`), `showsSectionHints()` (> 6
  sections : pas de contexte). Toujours des fonctions pures.
- `src/components/ui/section-nav.tsx` : la ligne de contexte s'affiche sous le
  titre, en petits caractères, atténuée sur l'entrée active. Le titre reste
  tronqué à une ligne ; le `title` natif porte le texte complet (infobulle), donc
  rien n'est perdu sur un écran étroit.
- `src/components/views/finance.tsx` : quatre lignes de contexte —
  *Factures, reçus et statut du paiement* · *Répartition du revenu et dernières
  dépenses* · *Rappels à faire en personne* · *Chaque dépense, son fournisseur et
  sa pièce* (arabe fourni).
- `src/i18n/dict/domain-a.ts` : les quatre libellés, en français et en arabe.
- `tests/unit/section-nav.test.ts` : 7 tests de plus (**28** au total).

## 5. Les garde-fous

Deux tests structurels empêchent la règle de dériver :

1. **finance.tsx doit porter exactement ces quatre lignes de contexte** — si
   quelqu'un en ajoute une cinquième sans réfléchir, la suite devient rouge ;
2. **school-admin.tsx ne doit porter aucune ligne de contexte** sur ses onze
   sections — c'est la décision prise, elle est vérifiée, pas seulement écrite.

Le modèle, lui, est testé sur : normalisation des espaces, chaîne vide, longueur
plafonnée, et le seuil de 6 dans les deux sens.

## 6. Recette

| Contrôle | Résultat |
| --- | --- |
| `npx tsc --noEmit` | 0 erreur |
| `npx eslint . --max-warnings=0` | 0 problème |
| `npx vitest run` | **835 réussis / 1 ignoré (836)**, 61 fichiers |
| `tests/unit/section-nav.test.ts` | **28 / 28** |
| `next build` | compilé, 10/10 pages |
| Installation (voir `RAPPORT-V5-6-49.md`) | voir le rapport |

## 7. Si l'école veut malgré tout les trois lignes

Le composant sait le faire : il suffit de fournir `hint` sur les onze sections
(un test à mettre à jour, c'est tout). Ce n'est pas fait par défaut parce que la
hauteur de la liste redeviendrait celle qui posait problème — mais c'est un choix
de la direction, pas une contrainte technique.
