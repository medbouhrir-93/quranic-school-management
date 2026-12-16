# V5-6.70 — Le style, le centre de contrôle, le dollar canadien, le garde-fou

**Date :** 2026-11-24 · **Lot :** 6.70 · **Installeur :** `install_v5_6_70.py`
**Migration :** `0024_v5_cancellation_guard_any_name` · **Précédent :** 6.69
**Rétro-compatible :** oui — aucune donnée réécrite, aucun droit modifié.

---

## 1. Les quatre points du signalement

1. **Enseignants** : « Pointage », « Remplacements » et « Journal d'audit »
   n'avaient pas le style des autres sections.
2. **Centre de contrôle** (`/admin/overview`) : autre style, langue non
   synchronisée (il fallait `?lang=`), pas de bouton retour.
3. **La monnaie** : le dollar canadien partout, pour Otrojah **et** Ahl Al-Quran.
4. **Le garde-fou d'annulation** : le test échoue encore chez toi.

---

## 2. Une seule façon d'ouvrir une section

Les quatre panneaux concernés n'avaient pas de titre *à eux* : chacun bricolait
un `<header>` avec un `<h2 class="text-xl font-semibold">` et ses boutons à côté.
Ils utilisent désormais `SectionHeading`, le composant déjà employé par les huit
autres sections :

```
sur-titre (petites capitales dorées)
Titre de la section (font-display)
une ligne qui dit ce que la section contient
                                                [ compteur ]  [ action ]
```

| Fichier | Sur-titre ajouté |
| --- | --- |
| `school-admin/audit-panel.tsx` | Traçabilité |
| `school-admin/replacements-panel.tsx` | Continuité de service |
| `teacher-attendance-panel.tsx` | Trace de paie |
| `teacher-hours-board.tsx` | Charge d'enseignement |

Deux détails qui faisaient tache, corrigés au passage :

- les bascules **Semaine / Mois / Corrections** et **Liste / Calendrier**
  utilisaient `bg-emerald-800` et `rounded border` : elles prennent la palette de
  la plateforme (`bg-forest-900`, `rounded-xl`, filet `#dfe5dc`) ;
- `replacements-calendar.tsx` gardait six classes `gray-*` ; il n'en reste
  aucune. Les quatre panneaux du signalement et le calendrier sont à **zéro**
  `gray-*`.

## 3. Le centre de contrôle suit la langue de la plateforme

Avant :

```ts
const lang = params.lang === "ar" || params.lang === "en" ? params.lang : "fr";
```

L'écran décidait seul, en français, quoi qu'ait choisi la personne. Il fallait
ajouter `?lang=ar` à la main dans l'adresse — et le lien du pied de page
ressemblait à un réglage technique.

Maintenant, dans cet ordre :

1. `?lang=` — quand on a cliqué sur un sélecteur **dans cet écran** (surcharge
   volontaire, jamais subie) ;
2. la **préférence enregistrée du compte** (`users.language` pour Otrojah,
   `aq_users.language` pour Ahl Al-Quran), lue en même temps que l'identité — donc
   sans requête supplémentaire ;
3. le **cookie d'interface** `noor_lang`, posé par le sélecteur de langue du
   tableau de bord (`requestLocale()`) ;
4. le français, en dernier recours.

Conséquence : qui choisit l'arabe dans la plateforme retrouve le centre de
contrôle en arabe, sans rien faire.

## 4. Un retour, visible, en haut

Le seul retour existant était un lien souligné en pied de page — introuvable
après un long défilement. Un bouton **Retour** ouvre maintenant la page, à
gauche (à droite en arabe, avec la flèche retournée), vers `/dashboard` pour
Otrojah et `/ahl-alquran` pour Ahl Al-Quran. Le lien du pied de page reste.

L'en-tête prend aussi la forme commune : sur-titre (« Vue d'ensemble » /
« نظرة شاملة » / « Overview »), titre `font-display`, une ligne d'explication, et
la page retrouve le fond `#f6f5ef` du reste de la plateforme.

## 5. Le dollar canadien, une fois pour toutes

`src/lib/utils.ts` — `money()` :

| Avant | Après |
| --- | --- |
| `currency: "USD"` | `currency: "CAD"` |
| `en-US` | `en-CA` |
| `useGrouping: false` | groupement par défaut |
| `USD1250` | `1 250,00 $` (symbole étroit, 2 décimales) |

Les chiffres restent **latins** (`latn`) : un montant doit se lire pareil sur un
reçu, dans un tableur et à l'écran en arabe. C'est la règle de la plateforme,
elle ne change pas.

Trois écrans d'Ahl Al-Quran avaient leur propre formateur — donc leur propre
monnaie, silencieusement divergente :

| Fichier | Avant | Après |
| --- | --- | --- |
| `ahl-alquran/aq-overview.tsx` | `(cents/100).toLocaleString("fr-CA")` — sans devise | `money()` |
| `ahl-alquran/aq-tuition-register.tsx` | `toLocaleString(lang …)` — sans devise | `money()` |
| `ahl-alquran/aq-dashboard.tsx` | `formatNumber(Math.round(cents/100))` — sans devise | `money()` |

Un seul formateur désormais : registres, paie, frais, reçus, exports et centre de
contrôle affichent le même nombre, de la même façon.

## 6. Le garde-fou d'annulation : la vraie cause, enfin

Le détail complet est dans `docs/AUDIT-6.48-6.53.md` § 4. En résumé :

> 0018, 0021 et 0022 ne regardent qu'**un nom** de contrainte
> (`<table>_cancellation_check`). Une contrainte d'annulation portant un **autre**
> nom reste en place, et PostgreSQL applique toutes les contraintes d'une table :
> la plus faible laisse passer l'écriture.

`drizzle/0024_v5_cancellation_guard_any_name.sql` :

1. cherche sur les six tables **toute** contrainte `CHECK` mentionnant
   `cancel_reason`, `cancelled_by` ou `status_before_cancel`, **quel que soit son
   nom** ;
2. les retire ;
3. repose la règle canonique (`NOT VALID` puis `VALIDATE`) ;
4. laisse la contrainte **ACTIVE** si l'historique la contredit, et le journalise ;
5. **échoue** si la définition finale n'est pas exactement la bonne.

Elle est **toujours rejouée** (sonde `'0'`), comme 0022 : c'est l'être humain qui
décide, pas une sonde qui suppose.

### Preuves obtenues sur une base réelle

| Scénario | Résultat |
| --- | --- |
| Contrainte concurrente `expenses_cancel_rule` (règle de façade) | retirée ; règle canonique reposée ; annulation sèche refusée |
| Contrainte canonique absente | recréée ; annulation sèche refusée |
| Historique non conforme | contrainte **ACTIVE** non validée ; nouvelle annulation sèche refusée |
| Base neuve (baseline + 0001→0024) | 6 contraintes canoniques, toutes validées |

### Deux défauts de plus, trouvés en chemin

En écrivant la recette, deux comportements se sont révélés, tous deux corrigés
dans ce lot :

1. **0018 et 0021 faisaient échouer toute l'installation** si une seule écriture
   ancienne contredisait la règle (une annulation sans motif, saisie avant la
   règle ou par un accès direct). 0018 posait sa contrainte d'un bloc, 0021
   levait une exception. Désormais les deux posent `NOT VALID` puis valident :
   sans historique fautif, la contrainte est pleine et entière ; avec un
   historique fautif, elle reste **ACTIVE** (elle refuse toute nouvelle
   annulation anonyme) et le journal dit pourquoi elle n'est pas validée.
   **Aucune ligne n'est réécrite.**

2. **L'installeur répondait « rien à faire » à une base malade.** Quand les
   fichiers étaient déjà à jour, il s'arrêtait là — sans regarder la base. C'est
   précisément ce qui empêchait le client de se réparer en relançant
   l'installeur. Il vérifie maintenant deux choses avant de conclure : l'état
   des migrations connues, et les vérifications SQL (dont le garde-fou). S'il
   trouve un écart, il l'écrit en clair — `garde_fous_annulation = 4`,
   `garde_fous_concurrents = 2` — puis **continue la réparation** au lieu de
   s'arrêter.

### Trois garde-fous ajoutés au produit

1. **Installeur** : deux vérifications de plus au bilan —
   `garde_fous_annulation` doit valoir **6** (les six tables portent la règle) et
   `garde_fous_concurrents` **0** (aucune forme rivale). Une installation dont le
   garde-fou est incomplet est désormais **rouge**, pas verte.
2. **Tests** : le test qui échouait dit maintenant *ce qu'il a trouvé* avant de
   tenter l'écriture (« garde-fou d'annulation sur expenses » attendu
   `expenses_cancellation_check (validée=true)`), et un second test vérifie les
   six tables d'un coup.
3. **Harnais** : `0024` est rejouée à chaque exécution de la suite
   d'intégration — une base de recette ne peut plus être saine par accident.

## 7. Ce que ce lot ne fait pas

- Il ne touche pas au **mois clos** : la conception est écrite
  (`V5-6-71-MOIS-CLOS.md`), la décision revient à l'école.
- Il ne réécrit aucune ligne des bases existantes : la 0024 ne fait que déposer,
  reposer et valider des contraintes.
- Il ne modifie pas la navigation d'Ahl Al-Quran (consigne du 02/12), ni les
  raccourcis vers les élèves et les outils pédagogiques.

## 8. Fichiers du lot

```
drizzle/0018_v5_finance_cancellation.sql
drizzle/0021_v5_cancellation_guard_strict.sql
tests/integration/cancellation-guard-repair.test.ts
src/app/admin/overview/page.tsx
src/lib/utils.ts
src/components/ahl-alquran/aq-overview.tsx
src/components/ahl-alquran/aq-tuition-register.tsx
src/components/ahl-alquran/aq-dashboard.tsx
src/components/teacher-hours-board.tsx
src/components/teacher-attendance-panel.tsx
src/components/school-admin/audit-panel.tsx
src/components/school-admin/replacements-panel.tsx
src/components/school-admin/replacements-calendar.tsx
drizzle/0024_v5_cancellation_guard_any_name.sql
drizzle/0024_v5_cancellation_guard_any_name.down.sql
tests/integration/finance-cancellation.test.ts
scripts/installer_template_v6.py
scripts/build_installer_v6.py
docs/V5-6-70-STYLE-MONNAIE-GARDE-FOU.md
docs/HISTORIQUE-DES-LOTS.md
```
