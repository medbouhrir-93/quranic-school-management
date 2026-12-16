# V5-6.75 — La famille, enfin une entité

**Date** : 3 décembre 2026 · **Vague** : audit global V6 · **Précédent** : 6.74 (Identité) · **Suivant** : 6.76 (Facturation famille)

---

## Ce que l'audit avait trouvé

> « Aucune table `families` / `guardians` : `students.parentId` → `users`, plus
> `guardianName` / `guardianPhone` en texte libre. »

Traduit dans la vie d'une école : **une famille n'existait pas**. Il y avait un
élève, et un compte parent accroché à lui. Ce qui en découlait, et que personne
n'avait écrit nulle part :

- **le second parent n'existait pas.** Une mère qui voulait suivre son fils devait
  prendre le compte du père, ou en créer un second qui ne verrait rien ;
- **une fratrie de trois enfants, c'était trois inscriptions** qui se
  ressemblaient — aucun code ne disait « ce sont les mêmes gens » ;
- **un tuteur légal, une grand-mère, un beau-père** n'avaient aucune place :
  `guardianName` était un champ texte sur l'élève, pas une personne ;
- **rien ne signalait un doublon** : la même adresse pouvait créer trois comptes,
  et la même famille trois fois ;
- **Ahl Al-Quran et Otrojah ne se parlaient pas** : un parent qui apprend le Coran
  d'un côté et inscrit son enfant de l'autre avait deux identités sans lien.

## 1. Trois tables, une colonne (migration 0026)

| Objet | Ce qu'il porte |
|---|---|
| `families` | nom, **code** (`FAM-0007`), contact principal, téléphone, adresse, état |
| `family_guardians` | un tuteur : nom, lien de parenté, téléphone, adresse, **compte Otrojah** (`user_id`), **compte Ahl Al-Quran** (`aq_user_id`) |
| `family_guardian_students` | le **périmètre par enfant** : quels enfants un tuteur couvre |
| `students.family_id` | l'élève et sa famille |

**`students.parent_id` reste en place.** Ce lot ajoute une notion ; il ne remplace
pas celle qui fait marcher les écrans d'aujourd'hui. C'est la règle de toute la
vague : on n'arrache pas une colonne pour en planter une autre.

### Le remplissage, et pourquoi il ne réécrit rien

Une école qui installe ce lot ne doit pas trouver un écran vide : la migration
**donne une famille aux fratries déjà inscrites**, à partir du parent que l'école
connaissait déjà. Le nom vient de ce parent (« Famille Samir Haddad »), le code
de son identifiant (`FAM-0004`) — donc unique, donc rejouable sans collision.
Un élève dont le parent est inconnu n'est pas rattaché : une famille sans contact
ne servirait à personne.

Vérifié sur une base de recette : deux parents, trois enfants → **2 familles,
2 tuteurs, 3 élèves rattachés**, et `parent_id` intact.

## 2. Le rapprochement des doublons

Trois niveaux, du plus sûr au plus prudent :

| Signal | Niveau | Ce que la plateforme fait |
|---|---|---|
| même **adresse** (casse ignorée) | fort | refuse (409) et propose la famille existante |
| même **téléphone** (chiffres seuls, 9 derniers) | fort | refuse (409) et propose la famille existante |
| même **nom** de tuteur | faible | **signale**, ne refuse jamais |

Le choix du téléphone comme clé est délibéré, et vient du terrain : dans une
école, c'est le numéro qu'on donne au téléphone, pas l'adresse. `+1 (514)
555-0142`, `15145550142` et `514-555-0142` sont la même personne.

Le nom seul ne refuse **jamais** : deux Haddad existent, et deux familles sans
lien partagent souvent un patronyme. La direction peut toujours passer outre —
« c'est une autre famille » — et **ce choix s'écrit au journal**.

## 3. Le périmètre par enfant

C'est la règle la plus fine du lot, et la plus utile :

- **aucune ligne** de périmètre = le tuteur couvre **toute la famille** ;
- **des lignes** = exactement ces enfants, et rien d'autre.

Une grand-mère qui récupère un seul enfant ne lit pas le carnet des autres. Un
beau-père arrivé après les aînés ne voit que les plus jeunes. Et la direction voit
d'un coup d'œil, dans le panneau, **qui couvre quoi**.

L'accès s'en trouve élargi là où il le fallait, et seulement là — trois endroits
décident de ce qu'un parent peut lire :

| Fichier | Rôle |
|---|---|
| `src/lib/student-access.ts` | l'accès direct à un élève (`canAccessStudent`) et la liste du périmètre (`getScopedStudentIds`) |
| `src/lib/data-scope.ts` + `src/lib/data.ts` | ce qui est **envoyé** au tableau de bord |
| `src/app/api/resources/[resource]/route.ts` | ce que la lecture générique rend |

Les trois disent désormais la même chose : un parent voit ses enfants par
`parent_id` **ou** par tutelle familiale. Le tableau de bord ne refiltre plus sur
`parentId` seul — c'était exactement ce qui faisait disparaître le second parent.

## 4. Le panneau « Familles », sous l'annuaire

Il ne crée **ni écran, ni onglet, ni entrée de navigation**. Il vit sous le
répertoire des élèves (direction uniquement), là où la question se pose : « cette
fratrie, c'est une famille ou trois inscriptions ? ».

Ce qu'il montre : le code, les enfants, les tuteurs, et **ce qui manque** —
`aucun tuteur`, `ni téléphone ni adresse`, `aucun enfant rattaché`, `un seul
tuteur pour plusieurs enfants`.

Quatre gestes : **créer** une famille, **ajouter** un tuteur, **lier** un compte
Ahl Al-Quran, **importer** un fichier. Aucun geste destructeur : on ne supprime
pas une famille, on en retire un enfant — et `parent_id` reste.

## 5. L'import, relu avant d'être appliqué

Une ligne par tuteur, les enfants par numéro d'admission séparés par `;`. Le
lecteur tolère ce que les vrais fichiers contiennent : virgules **ou** points-virgules
(tableur français), retours chariot Windows, guillemets, en-tête absent.

**Rien n'est écrit avant « Appliquer ».** L'aperçu dit ligne par ligne : *à créer*,
*à rattacher* (le contact existe déjà), *refusée* (aucun tuteur, rôle inconnu,
téléphone invalide).

Et une règle que l'écriture du test a fait apparaître : **un enfant déjà dans une
autre famille n'est pas déplacé en silence.** L'import le signale
(« non déplacé ») et la direction tranche. Déplacer une fratrie sans le dire
changerait qui reçoit les messages de cette famille.

## 6. La famille, des deux côtés de l'école

Un tuteur peut porter **deux identités** : un compte Otrojah et un compte Ahl
Al-Quran. Le lien est **souple** — aucune clé étrangère entre les deux écoles,
parce qu'une base peut n'avoir qu'une des deux — et il est vérifié **dans le
code**, une fois, à la main de la direction : un compte AQ qui n'existe pas est
refusé (400).

## 7. Le rattrapage du 6.74

Le lot précédent avait laissé une dette écrite : `emailTaken` n'était pas branché
sur la création des comptes. C'est fait ici :

- `src/lib/school-user-validation.ts` porte `duplicateEmailError` et
  `normalizeAccountEmail` ;
- `POST /api/ahl-alquran/users` compare l'adresse **sans tenir compte de la
  casse** (l'index `lower(email)` de 0025) et refuse avec une phrase :
  « Un compte utilise déjà l'adresse … Une adresse ne peut servir qu'à un compte. »

Et le défaut de navigation signalé depuis le 6.72 est réparé : **la page
d'administration des finances a enfin son bouton Retour**, en trois langues.

---

## Ce que ce lot ne fait pas — décisions prises, et dites

| Sujet | Décision | Pourquoi |
|---|---|---|
| **Fusion de deux familles** | non fait | Suppose de réécrire des liens, de choisir un code, de garder une trace des deux noms. Cela mérite son écran et sa recette — et **6.76** touche justement à l'argent d'une famille : mieux vaut fusionner avant de facturer, donc en 6.76 ou juste avant |
| **Facturation par famille** | **6.76** | Les remises fratrie, les allocations et le relevé consolidé demandent la famille ; elle existe maintenant |
| **Portail du tuteur secondaire** | non fait | L'accès est correct (il voit ses enfants), mais l'interface du parent est celle d'aujourd'hui. Un lot d'interface, pas de données |
| **Import de tuteurs seuls** (sans famille) | non fait | Une famille est créée dans le même geste ; un tuteur orphelin n'aurait aucun sens dans ce modèle |
| **Fusion automatique des doublons forts** | refusée | La plateforme propose, l'école décide. Une fusion automatique sur un numéro partagé entre deux foyers séparerait une famille de ses enfants |

---

## Vérifications

| Contrôle | Résultat |
|---|---|
| `npx tsc --noEmit` | **0 erreur** |
| `npx eslint src tests` | **0 erreur, 0 avertissement** |
| `npx vitest run` | **1169 réussis**, 1 ignoré — 1115 avant le lot (+54) |
| `npx next build` | compilation réussie |
| Migration | `0026_v5_families.sql` + `.down.sql`, rejouable, remplissage idempotent |
| Tests neufs | `families.test.ts` (22), `family-csv.test.ts` (7), `families.test.ts` d'intégration (12), `family-wiring.test.ts` (13) |

Les tests d'intégration tournent sur une **vraie base** (baseline + toutes les
migrations, 0026 comprise) et vérifient les effets : code unique, second parent
qui voit les enfants, périmètre limité qui ne rend qu'un enfant, enfant retiré
qui garde son `parent_id`, lien AQ refusé puis accepté, import qui n'arrête pas
sur une ligne refusée et qui ne déplace personne en silence.

## Recette manuelle (6 minutes)

1. **Créer une famille** — Annuaire des élèves → Familles → « Nouvelle famille » :
   un nom, un tuteur, deux enfants cochés. Le code `FAM-000n` apparaît.
2. **Doublon fort** — recréer une famille avec le même téléphone : refus, avec la
   phrase et le nom de la famille existante. Puis « c'est une autre famille —
   créer quand même » : accepté, et l'ajout se voit au journal.
3. **Doublon faible** — même nom de tuteur, autre numéro : simple avertissement,
   rien n'est bloqué.
4. **Second parent** — ajouter un tuteur avec le rôle « Mère » : il apparaît dans
   la famille. Se connecter avec son compte : il voit les enfants de la famille,
   y compris ceux dont `parent_id` désigne le père.
5. **Périmètre** — ajouter un tuteur « Autre », lui confier **un seul** enfant :
   ce compte ne voit que celui-là.
6. **Import** — « Importer des familles » → « Télécharger le modèle » → le
   remplir → « Lire et prévisualiser » : les lignes s'affichent avec leur sort.
   « Appliquer l'import » : le bilan donne créées / rattachées / refusées.
7. **Lien Ahl Al-Quran** — sur une famille, « Compte Ahl Al-Quran » : choisir un
   tuteur et un compte ; la famille porte alors la pastille « Lien Ahl Al-Quran ».
8. **Retour aux écrans d'avant** — retirer un enfant de sa famille ; ouvrir sa
   fiche, son plan, ses paiements : tout fonctionne, `parent_id` n'a pas bougé.
9. **Finances** — ouvrir `/admin/finance` : le bouton « Retour » est là, et passe
   en arabe.
