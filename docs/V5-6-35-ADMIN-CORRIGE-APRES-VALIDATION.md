# V5-6.35 — L'administrateur corrige même ce qui est déjà validé

**Lot :** V5-6.35 · **Version installée :** `V5-BATCH-6.35` · **Précédent :** V5-6.34
**Base de données :** **aucune modification.**

> Votre demande : « même s'il est payé ou versé je peux le modifier comme admin, car des fois
> l'admin peut commettre des erreurs ». C'est le bon réflexe : une validation n'est pas un
> verrou, c'est une décision — et une décision d'administrateur doit pouvoir se reprendre.

---

## 1. Ce que le lot précédent laissait croire

En V5-6.34, j'ai écrit que l'on pouvait « corriger, rouvrir, confirmer ». C'était vrai côté
serveur, mais l'écran rangeait mal les gestes : sur une ligne déjà réglée, il proposait
« Rouvrir » avant « Modifier », ce qui laissait penser qu'il fallait d'abord défaire la
validation pour corriger un montant. Ce n'est pas le cas — et l'écran le dit maintenant.

## 2. Ce qui change

| Avant | Après |
|---|---|
| « Modifier » en troisième position, discret | **« Modifier » en premier**, sur toutes les lignes, réglées ou non |
| Rien n'expliquait ce qui restait permis après validation | Un bandeau le dit dans la fenêtre : montant, dates, personne, notes **et retour à « en attente »** |
| La note sous le formulaire parlait de « confirmer / rouvrir » | Elle dit : « vous pouvez modifier toute écriture de l'école, même déjà validée » |

Le bandeau, dans la fenêtre de correction d'une écriture déjà réglée :

> Cette écriture est déjà validée. En tant qu'administrateur, vous pouvez tout corriger —
> montant, dates, personne — et faire revenir le statut à « en attente » si la validation
> était une erreur. Le changement est journalisé.

## 3. Ce qui est garanti, nature par nature

| Nature | Corriger une ligne réglée | Annuler la validation depuis la fenêtre | Re-valider ensuite |
|---|---|---|---|
| Frais de scolarité | montant, échéance, reçu, mode, notes, date de paiement | oui (`paid` → `pending`) | oui |
| Rémunération | montant, période, enseignant, mode, notes, date de versement | oui (`paid` → `due`) | oui |
| Dépense | montant, nature, fournisseur, date, notes, date de règlement | oui (`paid` → `due`) | oui |
| Autre recette | montant, nature, provenance, référence, date, notes | oui (`received` → `pending`) | oui |

Les deux écoles sont couvertes : Ahl Al-Quran (tables `aq_*`) et Otrojah (`payments`,
`expenses`).

## 4. La trace

Chaque correction écrit une ligne dans `school_audit_log` : `payment.edit`, `payroll.edit`,
`expense.edit`, `other_income.edit`, avec l'identité de l'administrateur, l'état **avant** et
l'état **après**. Un test le vérifie explicitement (montant 120,00 → 199,00, acteur = l'admin).

C'est ce qui rend la permission tenable : l'administrateur peut tout corriger, et l'école peut
toujours savoir qui a corrigé quoi.

## 5. Ce qui reste fermé, volontairement

- **Pas de suppression.** Corriger, annuler, rouvrir : oui. Effacer la ligne : non. Une écriture
  financière qui disparaît ne laisse aucune trace de ce qui a été décidé. Si vous voulez un
  « annuler » (statut `cancelled`, ligne visible, totaux neutralisés), dites-le : c'est une
  décision de gestion, et je l'implémente.
- **Enseignants et personnel : aucun accès** à ces corrections. La finance reste réservée à
  l'administration (`403` pour tout autre rôle, y compris pour confirmer son propre versement).

## 6. Tests

| Suite | Avant | Après |
|---|---|---|
| Total | 615 passés / 1 ignoré | **622 passés / 1 ignoré** |

Sept tests ajoutés, tous sur base réelle :

1. modifier un frais **déjà payé** (montant, date de règlement, notes) ;
2. annuler une validation **depuis la fenêtre**, puis re-valider ;
3. modifier une rémunération **déjà versée** ;
4. modifier une dépense **déjà payée** ;
5. modifier une recette **déjà reçue** ;
6. vérifier le **journal** (acteur, avant, après) ;
7. même parcours côté **Otrojah** (créer → régler → corriger).

`eslint --max-warnings=0` : **0**. `tsc --noEmit` : **0**. `next build` : succès.

## 7. Installation

```
python install_v5_6_35.py --project "C:\chemin\vers\le\projet" --yes
```

Aucune migration : ce lot ne change que l'écran, ses libellés et les tests.
