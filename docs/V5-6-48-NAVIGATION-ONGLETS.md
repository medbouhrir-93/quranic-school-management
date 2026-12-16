# V5-6.48 — La navigation par sections : les titres d'abord, le détail ensuite

**Lot** `V5-6.48` · **Installeur** `install_v5_6_48.py` · **Migration** aucune
(ce lot ne touche pas au schéma) · **Précédent** 6.47 · **Rétro-compatible** oui.

---

## 1. Ce que l'école a signalé

Deux écrans, deux gênes différentes, une même cause de fond : *tout* est proposé
en même temps, sur une seule ligne horizontale.

| Écran | Ce qui se passait | Conséquence |
| --- | --- | --- |
| **إدارة المدرسة** | les 11 entrées étaient alignées sur **une seule ligne** qui débordait à l'horizontale | pour atteindre « سجل التدقيق », la dernière, il fallait faire défiler la barre latéralement — sur un poste sans pavé tactile, presque impossible |
| **الشؤون المالية** | le défilement vertical fonctionnait, mais **tout** s'affichait d'un coup : indicateurs, graphique d'allocation, registre des frais, dépenses | dès que le nombre d'élèves ou de lignes de frais augmente, l'écran devient illisible et il faut faire défiler des pages pour atteindre un bouton |

La demande, dans les mots de la direction : **« les seuls titres, en défilement
vertical ; le détail s'affiche au clic »**, et **« garder juste إضافة سجل جديد
comme il est »**.

---

## 2. La cause exacte

`src/components/ui.tsx`, composant `Tabs` :

```
scroll-thin mb-6 flex gap-1 overflow-x-auto border-b
```

`flex` **sans** `flex-wrap` + `overflow-x-auto` : les entrées ne peuvent pas
passer à la ligne, la barre défile donc à l'horizontale. Avec trois entrées,
c'est élégant ; avec onze, c'est un défaut d'usage.

Le défaut ne venait donc **pas** des vues : c'est le composant partagé qu'il
fallait traiter, sinon il serait revenu au lot suivant. `Tabs` est conservé tel
quel (quatre écrans l'utilisent encore, avec moins de sept entrées : c'est
légitime), et un composant **neuf** est ajouté à côté.

---

## 3. Ce qui a été livré

### 3.1 `src/lib/section-nav.ts` — le modèle, sans React

| Fonction | Rôle |
| --- | --- |
| `sectionList(items)` | nettoie : entrées sans identifiant ou sans libellé retirées, doublons retirés (le premier gagne), ordre conservé |
| `activeSectionId(items, current)` | la section réellement active ; si la section mémorisée n'existe plus (droit retiré, module fermé), on retombe sur la première — jamais un écran vide |
| `needsSectionNav(items)` | vrai au-delà de `MAX_TAB_SECTIONS` (= 6) entrées |
| `nextSectionId(items, current, ±1)` | section suivante / précédente, **avec bouclage** aux extrémités |
| `sectionCountLabel(count)` | compteur lisible, ou rien à afficher |

Fonctions pures : testables sans navigateur, sans base, sans horloge.

### 3.2 `src/components/ui/section-nav.tsx` — la liste verticale

- une **liste verticale de titres**, `overflow-y-auto`, plafonnée à `max-h-64`
  sur petit écran et à `calc(100vh - 8rem)` sur grand écran, **collante**
  (`sticky`) à gauche du détail ;
- compteurs (nombre d'enseignants, de classes, de factures…) conservés à droite ;
- **clavier** : `role="tablist"`, `aria-orientation="vertical"`, `role="tab"`,
  `aria-selected`, flèches haut/bas avec focus déplacé — une liste qu'on ne peut
  pas parcourir au clavier n'est pas une navigation ;
- libellé accessible (`School administration`, `School finance`) traduit en
  français et en arabe ;
- aucun `overflow-x-auto` : plus de défilement horizontal.

### 3.3 إدارة المدرسة — les 11 sections

Les onze entrées passent en liste verticale ; **un seul panneau est rendu à la
fois** (les conditions `{tab === "…" && …}` sont inchangées, seul le conteneur
change) :

`staff` · `classes` · `attendance` · `timetable` · `teacher-hours` ·
`teacher-board` · `replacements` · `academic-year` · `attendance-stats` ·
`monthly-report` · `audit`

Les fenêtres modales (tableau blanc, paie, fiche employé, fiche classe) restent
**hors** de la grille : une modale n'a pas à hériter de la largeur de la colonne
de détail.

### 3.4 الشؤون المالية — le reste replié derrière les titres

- **toujours visibles** : le bandeau d'indicateurs (`FinanceKpiGrid`) et le
  bouton `إضافة سجل جديد` / *New charge*, qui est le premier élément de la
  section `سجل الرسوم الدراسية` — donc visible dès l'ouverture, comme demandé ;
- **repliés derrière leur titre** : `Financial overview` (allocation du revenu),
  `Payment reminders`, `School expenses` ;
- la section de frais garde son bouton `Record expense` en tête de son panneau.

L'écran s'ouvre sur `سجل الرسوم الدراسية` (`tuition`), pour que le bouton
d'ajout soit là sans clic. La carte « vue d'ensemble » n'apparaît plus que si on
la choisit.

### 3.5 Traductions ajoutées (fr + ar)

`School administration` → *Administration de l'école* / **إدارة المدرسة** ;
`School finance` → *Finances de l'école* / **الشؤون المالية** ;
`Choose a section to see its details.` → *Choisissez une section pour afficher
son contenu.* / **اختر قسمًا لعرض محتواه.**

---

## 4. Recette

| Contrôle | Commande | Résultat |
| --- | --- | --- |
| Types | `npx tsc --noEmit` | **0 erreur** |
| Lint | `npx eslint . --max-warnings=0` | **0 avertissement** |
| Tests | `npx vitest run` | **828 réussis, 1 ignoré (829)**, 61 fichiers |
| dont nouveau fichier | `npx vitest run tests/unit/section-nav.test.ts` | **21/21** |
| Build | `next build` | compilé, TypeScript 5,1 s, 10/10 pages |
| Installeur | `python3 scripts/build_installer_v6.py --lot 6.48` | voir §6 |
| Recette d'installation | simulation `make_sim_v6.py` | voir §6 |

Les 21 tests couvrent : le nettoyage de la liste (doublons, libellés vides),
le repli sur la première section, le seuil de 6 entrées, le bouclage
haut/bas, l'affichage des compteurs, **et trois invariants structurels** :

1. `school-admin.tsx` et `finance.tsx` n'utilisent plus `<Tabs` et listent bien
   leurs sections, dans l'ordre voulu par l'école ;
2. **aucun écran du dépôt ne garde plus de six entrées dans une barre
   horizontale** — le défaut ne peut pas revenir ailleurs sans faire échouer la
   suite ;
3. la liste verticale défile (`overflow-y-auto`), se parcourt au clavier, et
   n'utilise **jamais** `overflow-x-auto`.

---

## 5. Garanties

- **Aucune migration**, aucun changement de schéma : la base n'est pas touchée.
- **Additif** : `Tabs` est conservé, aucun écran existant n'est modifié en
  dehors des deux écrans visés.
- Les quatre autres vues à onglets (`teaching`, `learning`, `quran-studio`,
  `calendar`) gardent leur barre horizontale — 2 à 4 entrées, c'est le bon
  outil. Un test le vérifie et échouera si l'une d'elles dépasse 6 entrées.
- Aucun libellé, aucun calcul, aucun accès n'a changé : on n'a déplacé que la
  présentation.

---

## 6. Installation et recette d'installation

```
python install_v5_6_48.py
```

Le script embarque l'état complet du dépôt (cumulatif : 6.42 → 6.48). Aucune
étape manuelle, aucun accès à la base n'est nécessaire pour ce lot.

Recette d'installation : base recréée depuis `client_variant_active_unique_extra_col.sql`
+ `teacher_payroll_paid_date` + la contrainte d'annulation de façade utilisée en
6.47, puis installeur exécuté — voir le rapport `RAPPORT-V5-6-48.md` pour la
sortie exacte et le code de sortie.

---

## 7. Reste ouvert (non traité ici, à décider)

- `learning.tsx` garde une barre horizontale à 4 entrées : correct, mais si la
  liste s'allonge, le seuil de 6 la fera basculer automatiquement côté test.
- Si l'école veut la même liste verticale dans **إدارة المدرسة** pour les
  sous-panneaux de « السنة الدراسية » plus tard, le composant est prêt.
