# V5-6.72 — Le socle partagé, et l'inventaire de la navigation

**Date** : 2 décembre 2026 · **Vague** : audit global V6 (lots 6.72 → 6.79)
**Précédent** : 6.71 (la troncature tenue) · **Suivant** : 6.73 (Quran Studio : import, lecture, export)

---

## Ce que ce lot devait faire

La vague du 2 décembre s'ouvre sur une consigne : **auditer avant de modifier**.
L'audit est écrit (`docs/AUDIT-GLOBAL-V6.md`) et il a livré quatre constats qui ne
demandent aucune décision d'école — seulement de la cohérence :

1. **La navigation comptait des entrées que rien ne justifiait plus.** « Élèves » et
   « Outils pédagogiques » ouvraient un écran dont le contenu vivait déjà, et
   entièrement, dans « Gestion de l'école ».
2. **Trois sélecteurs de langue** pour un seul contrôle : Otrojah, Ahl Al-Quran,
   finances d'administration. Trois tailles, trois libellés, et surtout **trois
   mémoires** : changer de langue dans une école ne changeait rien dans l'autre.
3. **Aucun bouton « Retour » commun** : `← Retour au tableau de bord` souligné sur
   une fiche élève, bouton rond `←` sur les questionnaires, lien de pied de page au
   centre de contrôle, et rien du tout sur d'autres pages.
4. **Les droits s'arrêtaient à l'écran.** Cinq familles de routes comparaient
   encore `role === "admin"` alors que l'école peut écrire ses rôles depuis 6.65.

Le lot ne crée **aucune navigation** — pas une entrée, pas un onglet, pas une
page. Il en **retire**, et il rend commun ce qui était déjà là trois fois.

---

## 1. Navigation : de dix à huit entrées, sans casser une adresse

| Rôle | Avant | Après | Retirées |
|---|---|---|---|
| Direction (Otrojah) | 10 | **8** | `students`, `teaching` |
| Enseignant (Otrojah) | 8 | **6** | `students`, `teaching` |
| Direction (Ahl Al-Quran) | 7 | **7** | — (identité préservée) |

Les deux entrées ne disparaissent pas : elles **deviennent des cibles**. Un favori
`#students` ou `#teaching` continue d'ouvrir exactement la section correspondante
de « Gestion de l'école ».

```
LEGACY_TARGETS = {
  students: { view: "school", section: "students" },   // inchangé de comportement
  teaching: { view: "school", section: "teaching" },
}
```

`resolveNavTarget` transmet la section **telle quelle** quand l'entrée visée ne
déclare pas de sections dans la carte — c'est le cas de `school`, dont les onze
sections vivent dans l'écran (`school-admin.tsx`), pas dans la carte. Ce détail a
coûté un test rouge : le test supposait que toute cible héritée nomme une section
**de la carte**. Il est corrigé, et il dit maintenant pourquoi :

```ts
if (group!.sections?.length) {
  expect(sectionsForRole(group!, "admin").map((s) => s.id)).toContain(target.section);
} else {
  expect(group!.id).toBe("school");                       // les sections vivent dans l'écran
  expect(["students", "teaching"]).toContain(target.section);
}
```

`SchoolAdminView` devient **pilotable de l'extérieur** (`section`, `onSection`
facultatifs) tout en gardant son état interne : aucun appelant existant n'est
obligé de changer.

## 2. Langue : un dessin, une mémoire

`src/components/language-selector.tsx` est désormais le **seul** dessin de la
rangée EN / FR / العربية. Il ne connaît pas la langue : il remonte l'intention.

| Écran | Avant | Après |
|---|---|---|
| Otrojah (en-tête) | `i18n/switcher.tsx` maison | habillage du composant partagé |
| Ahl Al-Quran | bloc `AQ_LANGS.map` recopié (l. 425-439) | composant partagé, `compact` |
| Finances d'administration | troisième rangée, tailles différentes | composant partagé |
| Centre de contrôle | déjà la langue Otrojah | inchangé |

**Et la mémoire devient commune.** Ahl Al-Quran écrit le cookie de la plateforme
(`LOCALE_COOKIE`, `noor_lang`) en plus de la préférence de son propre compte :
changer de langue dans une école change la langue de l'autre porte, sans
rechargement, sans perte de l'onglet courant ni de l'élève sélectionné, et sans
déconnexion. La clé n'est plus recopiée en dur — elle vient de `i18n/locales.ts`.

## 3. Retour : un composant, une place, un comportement

`src/components/ui/back-button.tsx`, appliqué aux pages serveur qui en avaient
chacune une variante :

- `/admin/overview` (centre de contrôle) — remplace le lien maison du 6.70 ;
- `/students/[id]` — remplace `← Retour au tableau de bord` souligné ;
- `/ahl-alquran/tajweed` — remplace le bouton rond `←` ;
- `/admin/finance` — langue et retour alignés sur le socle.

Trois règles tenues par le composant : **une forme** (filet fin, chevron, texte),
**une place** (tête de page, au début logique — donc à droite en arabe, grâce à
`-ms-1`), **un comportement** (un lien vers la destination parente autorisée,
jamais `router.back()` : un accès direct n'a pas d'historique). La flèche se
retourne par `rtl:rotate-180`, **pas** par `lang === "ar"` — une condition sur la
langue oublie toujours un cas.

Ahl Al-Quran garde son identité : le retour y est posé sur l'en-tête sombre
(`bg-white/10`), avec le mot **رجوع** sur la page arabe.

## 4. Jetons sémantiques : nommer ce qui était déjà là

`globals.css` reçoit une couche de jetons — `--surface`, `--ink-strong`,
`--line`, `--accent`, `--danger`, `--header-h`, `--sidebar-w` — exposés aussi à
Tailwind (`bg-surface`, `text-muted`, `border-line`). Rien n'est supprimé : les
valeurs en dur restent valides, aucun écran ne casse. **La migration des
~1 400 couleurs en dur est le lot 6.79**, pas celui-ci.

Premier usage immédiat : **les deux écoles ont enfin le même cadre**. Ahl Al-Quran
passait par 74 px d'en-tête et 262 px de barre latérale, Otrojah par 76 et 258.
Les deux lisent désormais `--header-h` et `--sidebar-w`.

## 5. Les droits, appliqués côté serveur

`src/lib/server-permissions.ts` renverse la règle : **on demande le droit, pas le
rôle**. Le rôle ne sert plus que de repli quand l'école n'a pas configuré ses
rôles (table absente), ce qui reproduit exactement le comportement d'avant.

| Route | Avant | Après |
|---|---|---|
| `POST /api/students/archive` | `role !== "admin"` | `students.edit` |
| `POST /api/students/transfer` | `role !== "admin"` | `students.edit` |
| `GET/POST /api/payments/reminders` (3 gardes) | `role !== "admin"` | `finance.followup` |
| `/api/academic-years*` (8 gardes) | `role !== "admin"` | `school.staff` |
| `GET /api/audit` | `role !== "admin"` | **inchangé — voir l'exception** |

Les défauts de rôle ne bougent pas : `students.edit`, `finance.followup` et
`school.staff` ne sont accordés qu'à la direction par défaut. Ce qui change, c'est
qu'une école qui **accorde** un de ces droits à un rôle le voit respecté par
l'API, et pas seulement par l'écran.

### L'exception du journal d'audit, assumée et datée

`audit.view` figure par défaut chez l'enseignant, alors que l'écran exige la
direction (`AuditPanel admin={isAdmin}`). Brancher `/api/audit` sur ce droit
aurait donc **ouvert** le journal aux enseignants : c'est un élargissement, et un
lot de socle n'a pas le droit d'en produire. La route garde sa garde de direction,
un test le vérifie (`server-permissions.test.ts`), et l'écart est consigné pour le
lot **6.74**, où les rôles personnalisés obligeront à trancher la définition même
de `audit.view`.

## 6. L'installeur, éprouvé sur une base neuve

La recette du lot a trouvé ce que les précédentes ne pouvaient pas voir : leurs
bases de départ portaient déjà la table des remplacements (état client). Sur une
**base neuve**, deux sondes de vérification de l'installeur répondaient
`ERREUR (1)` :

- `regles_unicite_heritees` interrogeait `'public.teacher_replacements'::regclass`
  — `regclass` **lève une erreur** quand la relation n'existe pas ;
- `remplacements_actifs` comptait les lignes de cette table, absente.

Or l'installeur traite un échec de sonde comme un échec d'installation : il
**annulait tout** et restaurait les fichiers d'origine. Une école qui installait
sur une base vierge se retrouvait donc avec un message d'échec et aucun lot
appliqué.

Correction, dans le gabarit (`scripts/installer_template_v6.py`) :

- `to_regclass(...)` au lieu de `::regclass` — une table absente vaut « zéro règle » ;
- et pour le comptage, `query_to_xml` : sur une table absente, une sous-requête
  échoue **à l'analyse**, même dans une branche jamais prise par un `CASE`. La
  seule forme qui ne tombe pas avant l'exécution est la requête construite à
  l'exécution.

Le gabarit fait désormais partie du payload du lot, pour que la correction arrive
avec l'installeur qui en dépend.

## 7. Hygiène de l'atelier

Un lot de socle est aussi le moment de regarder ce qui traîne. Retiré, après
vérification qu'aucun script, test ou document vivant ne s'y réfère :

| Retiré | Pourquoi |
|---|---|
| `sim72/` (14 Mo) | simulation de recette, **recréée** par `recette-672.sh` à chaque exécution |
| `quranic-school/` (5,9 Mo) | copie exportée pour construire l'archive publique — `QURANIC-SCHOOL-GITHUB.zip` la contient |
| `Quranic-School-Archives/` | sauvegardes d'une installation d'essai |
| `install_v5_6_70.py`, `install_v5_6_71.py` | les installeurs suivants sont **cumulatifs** ; le 6.72 contient tout, et ses migrations savent redescendre |
| `recette-671.sh` | sa recette visait l'installeur 6.71, désormais absent ; son résultat reste consigné dans `RAPPORT-V5-6-70-71.md` |
| `project/install_v5_6_72.py` (doublon) | l'installeur livré est celui de la racine, seul endroit où l'utilisateur le cherche |
| `apercu-navigation-648.html` | aperçu de choix du lot 6.48, sans usage depuis |

**27 Mo libérés.** Rien de ce qui sert n'a été touché : les dossiers de lot, les
rapports, la base de référence (`baseline/`), l'archive publique, l'installeur du
lot et sa recette restent en place. `pgdata/` reste aussi : c'est la base locale
de développement, sans laquelle ni la recette ni les tests ne tournent.

---

## Vérifications

| Contrôle | Résultat |
|---|---|
| `npx tsc --noEmit` | **0 erreur** |
| `npx eslint src tests` | **0 erreur, 0 avertissement** |
| `npx vitest run` (base de recette) | **1048 réussis**, 1 ignoré (benchmark) — 1032 avant le lot |
| `npx next build` | **compilation réussie**, 56 routes |
| Tests neufs | `shared-chrome.test.ts` (7), `server-permissions.test.ts` (7) |
| Tests réécrits | `navigation.test.ts` (15), `permissions.test.ts` (14) |
| Installeur | `install_v5_6_72.py` — **448 fichiers**, payload fermé sur ses imports |
| Recette bout-en-bout (`recette-672.sh`) | **10/10** — installation sur base neuve, code de sortie 0, `tsc`/`eslint`/`vitest` verts *dans le projet installé*, aucune table perdue, aucun droit écrit |

**Aucune régression** : les 1032 tests du 6.71 passent toujours, et les 16
nouveaux verrouillent les trois décisions (langue unique, retour unique, droit
plutôt que rôle).

## Ce que ce lot ne fait pas — et pourquoi

| Chantier | Lot |
|---|---|
| Quran Studio : import, lecture, export, états de traitement, protection des mineurs | **6.73** |
| Rôles personnalisés, identifiants uniques, suspension, MFA, OAuth, cartes d'accès | **6.74** |
| Familles et tuteurs (non modélisés : ni `families` ni `guardians` en base) | **6.75** |
| Facturation famille, remises fratrie, échéanciers | **6.76** |
| Modèles de messages, WhatsApp (phase 1), interventions pédagogiques | **6.77** |
| Séances récurrentes, assistant IA (plans, brouillons), bibliothèque de ressources | **6.78** |
| Migration des couleurs en dur vers les jetons | **6.79** |

Restent **écartés** et documentés dans l'audit : QR de présence, OAuth social,
API WhatsApp officielle (coût et vérification d'entreprise).

## Recette manuelle (5 minutes)

1. **Navigation** — la barre latérale compte 8 entrées en direction, 6 en
   enseignant. Ouvrir `#students` et `#teaching` en direct : les deux atterrissent
   dans « Gestion de l'école », sur la bonne section.
2. **Langue** — changer de langue sur Otrojah, puis ouvrir Ahl Al-Quran : la
   langue choisie est déjà appliquée. Revenir, changer côté Ahl Al-Quran : Otrojah
   suit. L'onglet et l'élève sélectionnés sont conservés.
3. **Retour** — sur la fiche d'un élève, sur les questionnaires de Tajwid, sur le
   centre de contrôle : même bouton, même place. En arabe, le chevron pointe à
   droite.
4. **Droits** — dans « Rôles et permissions », accorder `students.edit` au rôle
   enseignant, puis archiver un élève avec un compte enseignant : l'API accepte.
   Retirer le droit : l'API refuse (403 avec `permission: "students.edit"`).
5. **Cadre** — comparer l'en-tête d'Otrojah et celui d'Ahl Al-Quran : même hauteur.

La recette automatique reprend ces cinq points et y ajoute les deux garanties de
l'installeur : installation sur une base vierge (sans la table des remplacements),
et base intacte après coup — mêmes tables, mêmes données, aucun droit écrit.
