# V5-6.2 — Correctif mîm sâkin + questionnaires de Tajwid (lot 4.1)

**Date :** 2026-11-24
**Destinataire :** Ahl Al-Quran (adultes). Otrojah n'est pas concernée par ce lot.
**Nature :** additif. Un seul comportement existant change — et il était faux.

---

## 1. Ce que corrige cette version dans le moteur

Le moteur d'évaluation de la récitation (`src/lib/recitation-assessment/rules.ts`)
jugeait le **mîm sâkin** avec les règles du **nûn sâkin**. Conséquence : des
ghunnah fantômes étaient annoncées là où il n'y a qu'un izhâr shafawî.

| Mot | Avant | Après |
|---|---|---|
| `ٱللَّهِ`, `ٱلرَّحْمَٰنِ` | madd exigé sur l'article (faux) | **aucune attente** |
| `ٱلْحَمْدُ` | ghunnah (faux) | **aucune attente** (izhâr shafawî) |
| `أَنْعَمْتَ` | ghunnah (faux) | **aucune attente** |
| `عَلَيْهِمْ` | ghunnah (faux) | **aucune attente** |
| `تَرْمِيهِم بِحِجَارَةٍ` | rien | `ghunnah:ikhfa` (ikhfâ shafawî, 2 temps) |
| `لَهُم مَّآ` | rien | `ghunnah:idgham` (idghâm shafawî, 2 temps) |

Un second défaut de la même famille a été trouvé **en relisant la banque** : le
moteur comptait l'**alef de l'article défini** comme lettre de madd. Il exigeait
donc une tenue sur `ٱللَّهِ` (`ٱلرَّحْمَٰنِ`, `ٱلضَّآلِّينَ`) là où il n'y a pas de
madd, et pouvait même annoncer un madd *lâzim* de 6 temps sur un simple article.
Désormais une lettre de madd doit être précédée d'une voyelle **dans le mot**
(`قَالَ`, `رَحْمَٰنِ`, `آ`) ; l'article n'en est plus une. Vérifié par deux tests
nouveaux, dont un cas positif (`قَالَ` → madd tabeei).

Deux défauts annexes corrigés dans le même passage :

- une nasalisation **sans haraka** (ex. `مِن بَعْدِ`) n'était pas examinée ;
- un test unitaire affirmait depuis la V5-2 que `مِن شَرِّ` était un izhâr : `ش`
  est une lettre d'**ikhfâ**. Le test ne passait que parce que le nûn n'avait pas
  de soukoun et n'était donc jamais regardé. L'assertion est corrigée et un cas
  négatif (`مِنْ عِلْمٍ`) a été ajouté pour que l'erreur ne puisse pas revenir.

**Effet sur l'existant :** le Studio cesse d'inventer des fautes de ghunnah sur
des mîm sâkin. C'est une correction, pas une régression : aucune évaluation déjà
enregistrée n'est modifiée en base.

## 2. Ce que le lot 4.1 ajoute

### 2.1 Banque de questionnaires (`src/lib/tajweed-quiz.ts`)

140 items, **déterministes** (mêmes signatures à chaque construction, ce qui rend
le semis rejouable sans doublon) :

| Format | Nombre | Correction |
|---|---|---|
| Identifier la variante | 100 | fermée, automatique |
| Mesurer la tenue (temps) | 15 | fermée |
| Écouter et nommer (Al-Husary) | 10 | fermée |
| Trouver l'erreur | 10 | fermée (faute construite mécaniquement, vérifiable) |
| Justifier | 5 | **réponse libre, corrigée par l'enseignant uniquement** |

Règles couvertes : `madd` (tabeei, muttasil, munfasil, lazim), `ghunnah`
(mushaddadah, ikhfa, idgham, iqlab), `qalqalah` (sughra, kubra).

Deux garde-fous de fond :

- **aucune option hors famille** : une question de ghunnah ne propose jamais
  « madd connecté ». C'est testé item par item ;
- **aucune mesure acoustique** : chaque item porte `evidence: "expected_only"`.
  Le questionnaire mesure la *connaissance*, jamais la prononciation de l'élève.
  La colonne « récitation » du bulletin reste alimentée par le Studio seul.

### 2.2 Validation à deux temps

```
banque (draft) → enseignant propose (proposed) → direction publie (approved)
                                              ↘ direction archive (archived)
```

- un enseignant **ne peut pas** publier (403) ;
- la direction **ne peut pas** publier un brouillon non proposé (409) :
  la relecture pédagogique est obligatoire ;
- aucun item publié sans `approved_by` **et** `published_by`.

### 2.3 Questionnaire imposé par l'enseignant

`POST {action:"assign", quizId, halaqaId, dueDate}`. Un enseignant ne peut
imposer que dans **sa** Halaqa (403 sinon). Pas de libre-service adulte.

### 2.4 Passations et isolation

`aq_quiz_attempts` garde le score, les réponses et la note de l'enseignant.

- un élève ne voit **jamais** `correctIndex`, `answerText` ni `explanation` :
  ils sont retirés côté serveur, pas masqués côté client ;
- un élève ne voit que ses propres passations ; un enseignant ne voit que les
  élèves de ses Halaqas ; la direction voit tout ;
- une réponse « justifier » incrémente `open_pending` et **n'est jamais notée**
  par le moteur. `review-attempt` la corrige et ajoute des points, sans jamais
  en retirer.

### 2.5 Ce que le lot ne fait pas

- aucun `Finding` produit par un questionnaire : le moteur d'alignement et les
  questionnaires sont deux silos ;
- aucune gamification adulte (pas de XP, pas de classement) ;
- pas de `buildPractice` sur deux échecs : décidé, pas codé ;
- pas de test navigateur de bout en bout : les écrans sont couverts par le
  typage, le build de production et les tests d'API, pas par un clic automatisé.

## 3. Base de données

Migration `drizzle/0007_v5_tajweed_quizzes.sql` — **5 tables additives** :

| Table | Rôle |
|---|---|
| `tajweed_quiz_items` | banque, avec `school` dès le départ (Otrojah plus tard) |
| `tajweed_quizzes` | questionnaires |
| `tajweed_quiz_items_link` | composition, unique `(quiz_id, item_id)` |
| `tajweed_quiz_assignments` | imposition à une Halaqa / échéance |
| `aq_quiz_attempts` | passations, réponses, correction humaine |

Contraintes de domaine vérifiées au déploiement : `school`, `segment`, `format`,
`status`, `evidence`, `difficulty`. Aucune table existante n'est altérée.
`drizzle/0007_v5_tajweed_quizzes.down.sql` supprime exactement ces cinq tables.

## 3 bis. Lot 4.2 — les écrans, et le branchement sur les deux plateformes

Le lot 4.1 n'avait aucun écran : 140 questions en base, invisibles. Le lot 4.2 les
rend utilisables, sans changer une seule règle de fond.

### Ahl Al-Quran (adultes)

| Écran | Qui | Ce qu'il permet |
|---|---|---|
| `/ahl-alquran/tajweed` | direction + enseignants | relire la banque, **proposer** (enseignant) ou **publier** (direction), composer un questionnaire (5 à 25 questions, filtre par règle), l'**imposer** à une Halaqa avec échéance, corriger les passations |
| `/ahl-alquran/tajweed/[id]` | élève | passer un questionnaire **imposé**, voir son score ; les réponses libres restent « en attente de correction » |
| Menu du tableau de bord | tous | entrée « اختبارات التجويد · Questionnaires de Tajwid » |

Garde-fous vérifiés par les tests d'intégration :

- un élève qui ouvre par URL un questionnaire **publié mais non imposé** reçoit
  `403` — publié ne veut pas dire ouvert ;
- un élève d'une autre Halaqa reçoit `403` ;
- la réponse élève ne contient jamais `correctIndex`, `answerText` ni
  `explanation` (retirés côté serveur, pas masqués en CSS) ;
- l'audio Al-Husary est fourni à l'élève : il ne révèle pas la réponse.

### Otrojah (enfants)

Même moteur, autre public, sans mélange :

| Écran | Qui | Ce qu'il permet |
|---|---|---|
| `/admin/quran-games` | direction + enseignants | relire les questions générées pour les enfants, **vérifier** (direction seule) |
| lien depuis `/admin/overview` | direction | accès direct à la file de vérification |
| jeux du Coran (existants) | élèves | servent ces questions **une fois vérifiées** seulement |

- **60 questions enfant** générées (`src/lib/qg-bank-generated.ts`) : 40 « identifier »
  (10-13 ans) et 20 « mesurer » (14-18 ans), QCM 3-4 options, FR/EN/AR. Les formats
  adultes (« trouver l'erreur », « justifier ») ne sont **pas** importés chez les
  enfants.
- Elles sont insérées `verified: false`. Le moteur de jeu filtre déjà sur
  `verified` : aucun enfant ne peut tomber sur une question non relue.
- Aucune gamification nouvelle : celle d'Otrojah n'est pas touchée.

## 4. Recette

| Étape | Attendu |
|---|---|
| `npx tsc --noEmit` | aucune sortie |
| `npx vitest run` | 205 passés, 1 sauté (206) |
| `tests/unit/tajweed-quiz-bank.test.ts` | 13 tests (formats, familles, audio Al-Husary, lettre du mot, article, notation, sélection) |
| `tests/unit/qg-bank-generated.test.ts` | 7 tests (banque enfant : 60 items, 3 langues, âges, familles) |
| `tests/integration/tajweed-quizzes.test.ts` | 14 tests (semis idempotent, 403/409, isolation, correction) |
| `next build` | les 4 nouvelles routes sont enregistrées (`/ahl-alquran/tajweed`, `/ahl-alquran/tajweed/[id]`, `/admin/quran-games`, `/api/quran-games/questions`) |
| Migration 0007 jouée deux fois | idempotente |
| `0007…down.sql` | base revenue à l'état antérieur, Studio intact |

## 5. Filet de sécurité

`QURAN_QUIZ_ENABLED=false` (ou `off`) : l'API des questionnaires répond `403`
et l'interface ne s'affiche pas. Sans la variable, le lot fonctionne
normalement — le drapeau sert à couper le lot sans redéployer. Le Studio et la
récitation ne dépendent pas de ce drapeau : deux colonnes, deux interrupteurs.
