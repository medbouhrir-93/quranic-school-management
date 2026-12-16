# V5-6.58 — Aucun module n'est écrit pour personne

**Lot** `V5-6.58` · **Installeur** `install_v5_6_59.py` · **Migration** aucune.

---

## 1. Pourquoi ce lot existe

Au lot 6.54, une découverte : pendant six lots (6.48 → 6.53), des correctifs
avaient été appliqués à `views/finance.tsx` — un composant **qu'aucun écran ne
rendait**. Les tests étaient verts, la recette passait, et rien ne changeait à
l'écran. Une erreur pareille ne se rattrape pas en faisant attention : elle se
rattrape en la rendant **impossible à répéter en silence**.

Ce lot fait deux choses : il dote le dépôt d'un contrôle d'atteignabilité, et il
traite ce que ce contrôle a trouvé du premier coup.

## 2. Le contrôle : `tests/unit/modules-rendus.test.ts`

Le test reconstruit le graphe d'imports à partir des **seules entrées que Next.js
charge réellement** (`page`, `layout`, `route`, `template`, `loading`, `error` sous
`src/app`), puis vérifie que **chaque fichier de `src` est atteint**.

| Vérification | Ce qu'elle attrape |
| --- | --- |
| ≥ 40 entrées reconnues | une entrée qui disparaîtrait sans qu'on s'en aperçoive |
| 9 écrans essentiels atteints | le tableau de bord, les finances, l'annuaire, les présences, le journal d'audit, les relances… |
| **aucun module orphelin dans `src`** | le prochain `views/finance.tsx` |
| aucun `import(\`…\`)` construit dans `src/components` | la seule façon d'échapper à l'analyse |

Un fichier qui perd son dernier importateur tombe ici **le jour même**, pas six lots
plus tard.

## 3. Ce que le contrôle a trouvé, et ce qui en a été fait

Cinq modules n'étaient atteints par personne.

**Quatre étaient réellement remplacés** — ils partent, avec sauvegarde chez le client
(`.perime` + copie dans `archives/`) :

| Fichier | Remplacé par |
| --- | --- |
| `components/login-experience.tsx` (198 l.) | `components/platform-login.tsx` (le portail) |
| `components/ahl-alquran/aq-login.tsx` (251 l.) | la page `/login` du portail |
| `components/finance/finance-kpi-grid.tsx` (35 l.) | les indicateurs intégrés à الشؤون المالية |
| `components/finance/aq-finance-overview.tsx` (74 l.) | الشؤون المالية elle-même (les deux écoles) |

**Le cinquième n'était pas du code mort : c'était une fonctionnalité sans porte.**
`views/payment-follow-up.tsx` (214 lignes) gère les relances d'impayés — échéances à
J+5 et J+10, visite à J+11, journal des envois, contact saisi à la main. Tout est là :
la table, l'API, l'écran. Sauf que plus aucune navigation n'y menait. L'école ne
pouvait donc plus relancer un impayé depuis l'interface.

**Correctif** : une entrée de navigation **« Relances de paiement / متابعة التحصيل /
Payment follow-up »**, réservée à la direction, juste après *Finances*. L'écran
existant est branché tel quel — rien réécrit, seulement rouvert.

La distinction compte : supprimer les quatre premiers était du ménage, supprimer le
cinquième aurait été une **perte de fonctionnalité** déguisée en nettoyage. C'est
exactement ce qu'un contrôle d'atteignabilité sert à distinguer — il dit « personne
n'arrive ici », il ne dit pas « ce code est inutile ».

## 4. Recette

| Contrôle | Résultat |
| --- | --- |
| `tsc` / `eslint --max-warnings=0` | 0 / 0 |
| `npx vitest run` | **885 réussis / 1 ignoré (886)**, 68 fichiers |
| `modules-rendus.test.ts` (neuf) | 4 tests, **0 module orphelin** sur 241 fichiers |
| `next build` | compilé, 10/10 pages |
