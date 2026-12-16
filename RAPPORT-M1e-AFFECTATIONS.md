# V5-7.05 — « Qui travaille où » : l'écriture des affectations

**Date** : 2026-11-24
**Migration** : 0034 (déjà livrée, aucune nouvelle migration)
**Statut** : code écrit, testé, suite complète verte — **non applicable chez vous tant que les comptes n'ont pas d'identité**

---

## 1. Ce que ce lot ajoute

Trois questions se posent au même endroit, et c'est voulu :

| Question | Réponse | Depuis |
|---|---|---|
| Quels droits donne tel rôle ? | `role-manager.tsx` | V5-6.66 |
| Qui peut entrer dans l'école ? | `account-access-panel.tsx` | V5-6.74 |
| **Qui travaille où, avec quel rôle ?** | **`assignment-panel.tsx`** | **V5-7.05** |

Aucune entrée de navigation n'a été ajoutée : le panneau vit dans la section
« Rôles et permissions » des deux tableaux de bord, sous le même titre.

Quatre fichiers, aucun nouveau :

| Fichier | Rôle |
|---|---|
| `src/lib/assignments.ts` | lecture (tableau, comptes, programmes) et écriture (attribuer, révoquer) |
| `src/app/api/admin/assignments/route.ts` | `GET` / `POST`, garde `roles.manage`, vérification d'origine |
| `src/components/school-admin/assignment-panel.tsx` | l'écran : comptes à gauche, affectations à droite |
| `tests/integration/assignment-write.test.ts` | 5 tests sur une vraie base jetable |

Le dictionnaire reçoit 38 entrées (`domain-f.ts`), en FR et AR ; l'anglais est la
clé, comme partout ailleurs.

## 2. Les cinq gardes, et pourquoi elles sont là

1. **Un modèle ne s'attribue pas.** `modele-enseignant` est un point de départ :
   on le clone en rôle, puis c'est le rôle qui s'attribue. Le refus est dans la
   couche qui écrit, pas seulement dans l'écran.
2. **Anti-escalade, la même règle que les rôles.** On n'attribue pas un rôle qui
   détient un droit qu'on ne détient pas ; et on ne le révoque pas non plus —
   sinon la révocation deviendrait la porte de derrière de l'attribution.
   Message exact : `Ce rôle détient finance.payment, que vous n'avez pas : vous
   ne pouvez pas l'attribuer.`
3. **On n'efface pas, on révoque.** La ligne reste, avec `revoked_at`, l'auteur et
   la note. La base l'exige déjà (`role_assignments_revoked_check`).
4. **Deux programmes, deux lignes.** La seconde affectation n'écrase jamais la
   première — c'est la décision 8, vérifiée par un test.
5. **Pas de pont d'identité, pas d'écriture.** Voir la section suivante.

## 3. Le point dur : vos comptes n'ont pas encore d'identité

Mesuré sur votre base le 24/11 :

| Table | Lignes | Ce que c'est |
|---|---|---|
| `platform_users` | **0** | le compte canonique — vide |
| `users` | 41 | les comptes Otrojah réels |
| `aq_users` | 4 | les comptes Ahl Al-Quran réels |
| `school_memberships` | **0** | l'ancienne appartenance — vide |
| `migration_identity_map` | **2** | dont **0** rattachée à une identité existante |
| `sessions` / `aq_sessions` | 0 / 0 | aucune session ouverte |
| `identity_proposals` (vue 0033) | **47** | 44 empreintes inconnues, 2 orphelines, 1 e-mail partagé |

Conséquence : aucune des 45 personnes n'a d'identité canonique. Écrire
`insert into role_assignments (platform_user_id, …)` demanderait d'inventer un
UUID — la ligne désignerait quelqu'un qui n'existe pas. Le module refuse donc,
répond `409`, et l'écran affiche :

> *Aucun compte canonique n'existe encore dans cette base : les affectations
> nommeraient des identités absentes. La file d'arbitrage (0033) doit être vidée
> d'abord, par la direction.*

L'écran reste utile : il montre **les 41 + 4 comptes réels**, leurs rôles hérités,
les deux programmes, les 21 modèles, et l'état du pont. C'est la préparation du
travail, pas un écran vide.

## 4. Ce que le lot ne fait pas, volontairement

- **Il ne crée aucun compte canonique.** L'arbitrage est humain (décision 10 :
  jamais de fusion automatique). Le chemin est la file de 0033, pas un script.
- **Il ne touche pas la session.** La bascule `school_memberships` →
  `role_assignments` vient **après** les arbitrages, comme décidé.
- **Il n'ajoute aucune migration.** `program_key` reste pour 0035+.

## 5. Vérifications

| Mesure | Résultat |
|---|---|
| `assignment-write.test.ts` | **5/5** |
| Suite complète | **122 fichiers / 1 505 tests**, 1 ignoré, 72,15 s |
| Cliquet des couleurs en dur | 0 couleur en dur ajoutée (le panneau n'en contient aucune) |
| `npx eslint` sur les 5 fichiers touchés | 0 erreur, 0 avertissement |
| Base jetable | chaque test construit la sienne, détruite après lui |

## 6. La suite, dans l'ordre

1. **Écran d'arbitrage d'identité** (les 47 propositions de `identity_proposals`,
   décision par décision) — c'est lui qui débloque tout le reste.
2. Report des comptes `users` / `aq_users` vers `platform_users`, avec
   `migration_identity_map` écrite au même moment.
3. **Alors** l'écran d'affectation s'ouvre, sans une ligne de code en plus.
4. Cutover de session, invalidation des sessions legacy, extinction de
   `legacy_*`, `program_key` en 0035.
