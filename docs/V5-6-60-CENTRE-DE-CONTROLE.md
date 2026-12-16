# V5-6.60 — مركز إدارة المدرسة : la porte, le sélecteur, les trois premiers blocs

**Lot** `V5-6.60` · **Installeur** `install_v5_6_61.py` · **Migration** aucune.

---

## 1. Ce qui existait

`src/app/admin/overview/page.tsx` calculait déjà des chiffres réels — élèves,
personnel, classes, présences, paiements, dépenses, paie — pour les deux écoles, en
lecture seule. Deux défauts :

- **aucune porte** : la page n'était joignable que depuis `/admin/finance` et
  `/admin/quran-games`. Un directeur ne pouvait pas y arriver depuis son tableau de
  bord ;
- **aucun filtre** : pas de choix d'école, pas de période, quatre libellés en
  français seulement, et une mise en page qui ressemblait à un écran de diagnostic.

## 2. Ce que le lot ajoute

**Une entrée de navigation** dans les deux tableaux de bord, réservée à la
direction : *Centre de contrôle / مركز إدارة المدرسة*. C'est la première entrée qui
soit un **lien** et non une vue interne — dans Otrojah, où tout passait par un état
React, il a fallu apprendre au menu à rendre un `<Link>` (Ahl Al-Quran savait déjà
le faire).

**Des filtres réels**, portés par l'URL donc partageables et rechargeables :

| Filtre | Valeurs | Remarque |
| --- | --- | --- |
| École | `all`, `otrojah`, `ahl-alquran` | « les deux » n'est proposé qu'à qui administre les deux |
| Période | `month`, `quarter`, `year`, `all` | bornes calculées dans `lib/control-center.ts`, février bissextile compris |
| Langue | `ar`, `fr`, `en` | interface entièrement traduite, pas seulement les titres |

**Trois blocs** (le quatrième arrive au 6.61) :

- **Statistiques** : élèves inscrits, actifs, inactifs, familles distinctes,
  inscriptions de la période, retraits, **rétention**, enseignants, assistants,
  effectif total, classes et halaqas, places offertes, remplissage ;
- **Opérations du jour** : présences saisies aujourd'hui, absences du jour, présences
  enseignants, remplacements actifs, évaluations en attente, paies en retard ;
- **Finances** : scolarité attendue (échéances **de la période**), encaissé, restant
  dû, en retard, dépenses, paie versée, paie due, trésorerie nette.

## 3. Trois décisions qui protègent les chiffres

1. **Aucun chiffre inventé.** Un test lit chaque indicateur de la page et exige que
   sa valeur vienne de `chiffres.*` ou de `money(...)`. Une valeur écrite en dur dans
   le JSX fait échouer la suite.
2. **« Attendue » veut dire la période, pas l'historique.** La scolarité attendue
   additionne les échéances de la période choisie ; le restant dû, lui, reste
   historique — ce sont deux questions différentes (« ce mois rapporte-t-il ce qu'il
   devait ? » et « combien me doit-on en tout ? »). Un test le vérifie sur un jeu de
   données construit exprès.
3. **Une classe archivée n'offre plus de places.** Elle gonflait le dénominateur du
   remplissage et faisait croire à des places libres inexistantes. Corrigé, testé.

La date du jour est lue **dans la base** (`current_date`) et non dans le processus
Node : le serveur applicatif et PostgreSQL ne peuvent pas être en désaccord sur « les
échéances d'aujourd'hui ».

## 4. Ce qui n'est pas touché

Aucune table, aucune migration, aucune écriture. Les deux écoles gardent leurs
propres sources (`students`/`payments` d'un côté, `aq_users`/`aq_tuition_payments` de
l'autre) et produisent **la même forme de chiffres**, ce qui rend la vue « les deux
écoles » comparable — et prépare la troisième école sans réécrire cet écran.

## 5. Recette

| Contrôle | Résultat |
| --- | --- |
| `tsc` / `eslint --max-warnings=0` | 0 / 0 |
| `npx vitest run` | **915 réussis / 1 ignoré (916)**, 70 fichiers |
| `control-center.test.ts` (neuf) | 20 tests : périodes (dont bissextile), pourcentages sans division par zéro, trésorerie négative, annulations exclues, retards à la date du jour |
| `centre-controle.test.ts` (neuf) | 10 tests : porte dans les deux tableaux de bord, filtres, refus aux non-dirigeants, quatre blocs, aucun chiffre en dur |
| `next build` | compilé, `/admin/overview` en rendu dynamique, 10/10 pages |
