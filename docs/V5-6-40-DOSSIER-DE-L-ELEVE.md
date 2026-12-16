# V5-6.40 — Le dossier d'un élève, en une page

**Lot livré le 30 novembre 2026.** Aucune migration. 24 tests ajoutés.

---

## 1. La question

« Où en est mon enfant ? » — un parent au téléphone, un inspecteur, un nouvel
enseignant. Pour y répondre, il fallait jusqu'ici ouvrir **cinq écrans** : la
fiche élèves, les présences, la finance, les évaluations, le journal d'audit. Et
reconstituer mentalement les liens entre eux.

Ce lot ouvre **une page** : `/students/<id>`.

---

## 2. Ce qu'elle montre, dans l'ordre où un parent la lit

| Section | Contenu |
| --- | --- |
| **Identité** | nom, matricule, âge, sexe, date de naissance, tuteur et téléphone, classe, enseignant, date d'inscription, pages mémorisées, niveau |
| **Présences (90 jours)** | taux de présence, jours au registre, retards, absences non justifiées, absences justifiées, état des justifications (en attente / reconnues / refusées), et les 12 derniers jours |
| **Frais de scolarité** | reçu, restant dû, **annulé** (lot 6.39), justificatifs joints, nombre d'écritures ; puis chaque frais avec son statut et **le nombre de preuves** attachées |
| **Progression** | plages suivies, pages cumulées, maîtrise moyenne, et les 5 dernières évaluations |
| **Historique administratif** | les 15 derniers événements qui concernent cet élève : action, objet, date, motif |

---

## 3. Les trois choix qui comptent

1. **Une page serveur, pas un écran JavaScript.** Les droits sont vérifiés
   *avant* qu'un octet ne parte, il n'y a aucun appel d'API depuis le navigateur
   et aucun état de chargement. Un visiteur hors périmètre reçoit une page qui le
   dit — pas une page vide qui laisse croire à un bug.

2. **Les chiffres sont ceux de la finance.** `lib/student-dossier` réutilise
   `isCancelled` du lot 6.39 : une écriture annulée n'est **ni reçue ni due**, et
   son montant est affiché à part. Le dossier ne réinvente pas sa comptabilité.

3. **Aucun chiffre n'est inventé.** Sans ligne de registre, le taux de présence
   affiche « — », pas « 0 % » : un zéro ferait croire à un élève toujours absent
   alors qu'on n'a simplement rien saisi.

---

## 4. Qui peut ouvrir un dossier

| Rôle | Accès |
| --- | --- |
| Direction | tout élève |
| Parent | son enfant uniquement |
| Élève | son propre dossier |
| Enseignant | les élèves de son périmètre pédagogique (classe, enseignant direct, **remplacement actif** compris) |
| Autre / non connecté | refusé, avec la raison affichée |

Le calcul du périmètre enseignant est celui du lot V5-6.15 (`canAccessStudent`) :
il n'est pas réécrit ici.

---

## 5. Où l'ouvrir

Depuis la fiche élèves : bouton **« Dossier complet »** dans le panneau d'un
élève. L'adresse est directe et partageable : `/students/42`.

---

## 6. Les tests (24)

`tests/unit/student-dossier.test.ts` — **17 tests** sans base : taux inconnu sans
registre, absence justifiée non comptée comme non justifiée, statut inconnu
ignoré, frais annulés/exonérés hors totaux, justifications par état, moyenne de
maîtrise, matrice d'accès, et un montant qui ne produit jamais `NaN`.

`tests/integration/student-dossier.test.ts` — **7 tests** sur la vraie base :
élève inconnu → `null`, identité fidèle, **fenêtre de 90 jours** respectée,
comptabilité de l'école appliquée (annulé hors totaux), **preuves comptées par
écriture**, progression et dernière évaluation, historique limité à cet élève
(y compris via les métadonnées d'audit, et **sans** les événements d'un autre).

Résultat cumulé du lot : **755 passés / 1 ignoré** ; `tsc` 0 ; `eslint` 0 ;
`next build` OK (route `ƒ /students/[id]`).
