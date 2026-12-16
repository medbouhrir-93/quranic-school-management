# V5-6.76 — Facturer une famille, pas trois enfants qui se ressemblent

**Date** : 3 décembre 2026 · **Vague** : audit global V6 · **Précédent** : 6.75 (Familles) · **Suivant** : 6.77 (Communication)

---

## Ce que l'audit avait trouvé

> « Facturation famille consolidée, allocations, avances, crédits — **PARTIEL** :
> les `payments` sont **par élève** ; `monthly-consolidated.ts` consolide de
> l'**assiduité**, pas de l'argent. »
> « Remises fratrie configurables — **MANQUANT** : aucune règle, aucun champ. »

Traduit au comptoir : trois enfants d'une même maison, c'était trois soldes à
additionner à la main, trois relances possibles, et **aucune remise fratrie**
parce qu'aucun champ ne pouvait la porter. Une allocation versée à la famille
devait être accrochée à un enfant choisi au hasard.

## 1. Trois tables, et une décision de fond (migration 0027)

| Objet | Ce qu'il porte |
|---|---|
| `family_discount_rules` | une règle lisible : « à partir du 2e enfant, 10 % », active ou non |
| `family_adjustments` | un geste **de la famille** : allocation, bourse, crédit — positif, périodable, annulable |
| `family_merges` | la trace d'une fusion : qui a absorbé qui, combien d'enfants, combien de tuteurs |

**La décision de fond : le relevé n'est jamais stocké.** Il se recalcule à chaque
lecture depuis `payments`. Un relevé enregistré serait une seconde vérité ; la
première fois qu'une écriture serait annulée, les deux se contrediraient. Ce qu'on
enregistre, ce sont les **décisions** — jamais les totaux.

**Aucun paiement n'est modifié par ce lot.** Il lit `payments` ; il ne l'écrit pas.
Le relevé d'une famille ne peut donc pas contredire la caisse.

## 2. La remise fratrie

Une règle se lit « à partir du 2e enfant, 10 % ». Trois choix ont été faits, et
méritent d'être dits :

1. **l'ordre des enfants est déterministe** : inscription la plus ancienne d'abord,
   puis numéro d'admission. Changer cet ordre change **qui paie moins** — il ne
   peut donc pas dépendre de l'ordre d'affichage de l'écran. Un test le vérifie
   sur une liste inversée.
2. **la règle la plus précise gagne** : si « 2e enfant 10 % » et « 3e enfant 15 % »
   existent, le 3e paie 15 %, pas 25 %.
3. **la remise est plafonnée au dû** : un enfant sans scolarité ce mois-ci n'a pas
   de remise négative. Un montant fixe plus grand que la facture ne rend jamais
   d'argent.

**Aucune règle n'est créée d'office** : une règle financière décidée par un
logiciel serait une décision que l'école n'a pas prise. Le relevé le dit
explicitement quand plusieurs enfants n'ont aucune remise.

## 3. Le relevé consolidé

L'ordre des déductions est celui qu'une école applique au comptoir :

```
scolarité due → remise fratrie → gestes de la famille → paiements → reste dû
```

Et le cas qui compte : **un geste qui dépasse la dette ne disparaît pas**. Le
surplus devient un **crédit reporté**, affiché sur le relevé et exportable. Une
famille qui a payé plus que dû doit le voir, pas le deviner.

La règle de lecture des paiements est celle du 6.39/6.41, sans exception : une
écriture **annulée** n'entre dans aucun total, une écriture **exonérée** n'est ni
due ni payée, une écriture payée compte à sa date de règlement. La recette
insère volontairement une écriture annulée pour prouver qu'elle est ignorée — et
la base la refuse d'abord si elle n'est pas annulée dans les règles (garde-fou
0024).

## 4. La fusion de deux familles

Reportée du 6.75, elle ouvre ce lot pour une raison simple : **on ne facture pas
une famille qu'on s'apprête à fusionner.**

| Ce qui bouge | Ce qui ne bouge pas |
|---|---|
| les enfants | les paiements de chaque enfant |
| les tuteurs (les doublons de contact sont **fusionnés**, pas dupliqués) | la famille absorbée : elle passe `archived`, elle n'est pas supprimée |
| les gestes (allocations, crédits) | les historiques, les notes, les liens Ahl Al-Quran |
| le contact principal, s'il n'existe que côté absorbé | le code de la famille conservée — c'est lui qui gagne |

Trois refus explicites : une famille **avec elle-même**, une cible **archivée**,
et une source inexistante. Le tout dans une transaction, avec une ligne dans
`family_merges` et une note écrite dans la famille archivée :
« Fusion avec Famille Karim (FAM-0011) : 1 enfant déplacé, … ».

## 5. L'écran : pas de nouvel onglet, encore une fois

Le bloc **« Relevé de la famille »** s'ouvre **dans la famille dépliée**, sous ses
enfants et ses tuteurs, dans l'annuaire des élèves. Il montre le tableau par enfant
(rang, scolarité, remise, payé, reste), les quatre totaux, les gestes, et les
avertissements du relevé. Trois gestes : ajouter une allocation ou un crédit,
fusionner avec une autre famille, régler les remises fratrie. Un export CSV donne
le relevé tel qu'une famille le reçoit.

**Deux droits, pas un** — et c'est le serveur qui tranche :

| Question | Droit |
|---|---|
| créer une famille, un tuteur, un périmètre, fusionner, importer | `students.edit` |
| lire un relevé | `finance.view` |
| régler une remise, ajouter ou annuler un geste | `finance.edit` |

Un enseignant qui peut inscrire un élève n'a pas, pour autant, à voir ce que sa
famille doit. Les règles et les gestes ne sont même pas **envoyés** à qui n'a pas
`finance.view`.

## 6. Ce que ce lot ne fait pas — décisions prises, et dites

| Sujet | Décision | Pourquoi |
|---|---|---|
| **Facture PDF par famille** | non fait | Le relevé CSV est là ; un PDF suppose un modèle imprimable et une numérotation. C'est un lot d'édition, pas de calcul |
| **Échéancier de paiement** | non fait | Suppose des dates d'échéance négociées par famille et des rappels liés ; c'est du 6.77 (communication) |
| **Report automatique du crédit d'un mois sur l'autre** | partiel | Le crédit est **calculé et affiché** ; il n'est pas reporté automatiquement sur le relevé du mois suivant — cela demanderait d'écrire un geste, donc de créer une écriture que l'école n'a pas décidée |
| **Remise sur d'autres bases** (fidélité, paiement annuel) | non fait | Une seule base configurable aujourd'hui : le rang dans la fratrie. Les autres se rajouteront quand l'école les demandera, avec la même table |
| **Bourse conditionnée à des critères** | non fait | Une bourse est saisie comme un geste ; les critères d'attribution relèvent d'une décision d'école, pas d'un champ |

---

## Vérifications

| Contrôle | Résultat |
|---|---|
| `npx tsc --noEmit` | **0 erreur** |
| `npx eslint src tests` | **0 erreur, 0 avertissement** |
| `npx vitest run` | **1208 réussis**, 1 ignoré — 1170 avant le lot (+38) |
| `npx next build` | compilation réussie |
| Migration | `0027_v5_family_billing.sql` + `.down.sql`, rejouable, aucune ligne existante touchée |
| Tests neufs | `family-billing.test.ts` (16, pur), `family-billing.test.ts` d'intégration (16), `family-wiring` (+4, total 20) |

Les tests d'intégration tournent sur une **vraie base** et vérifient les effets :
le relevé ignore une écriture annulée, la remise s'applique au 2e rang et se
plafonne, un geste annulé reste lisible, une fusion archive la famille absorbée
sans la supprimer ni toucher un seul paiement, et deux tuteurs au même numéro
finissent en une seule fiche.

## Recette manuelle (5 minutes)

1. **Règle fratrie** — Annuaire des élèves → Familles → famille dépliée →
   « Remises fratrie » : créer « à partir du 2e enfant, 10 % ». Le relevé se
   recalcule : le 2e enfant porte la remise, pas le premier.
2. **Relevé** — choisir un mois : la scolarité due, la remise, le payé et le reste
   s'affichent par enfant, puis en quatre totaux.
3. **Allocation** — « Ajouter une allocation ou un crédit » : 50 $ en novembre. Le
   net à payer baisse de 50 $ sur ce mois seulement ; en décembre, le geste ne
   s'applique pas.
4. **Annulation** — supprimer le geste : il disparaît des totaux, mais le message
   dit qu'il reste lisible. La base garde `void` + date + auteur.
5. **Crédit** — payer plus que dû un mois : le relevé affiche un **crédit
   reporté**, pas un reste négatif.
6. **Export** — « Relevé (CSV) » : le fichier porte les lignes par enfant et les
   quatre totaux.
7. **Fusion** — « Fusionner avec une autre famille » : choisir la famille à
   conserver. Les enfants passent, le code conservé gagne, la famille absorbée
   passe archivée et garde une trace de la fusion.
8. **Droits** — avec un compte sans `finance.view`, le relevé n'est pas servi
   (403) ; avec un compte sans `finance.edit`, le bloc est en lecture seule.
