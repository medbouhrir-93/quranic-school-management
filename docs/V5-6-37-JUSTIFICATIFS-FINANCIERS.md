# V5-6.37 — La preuve à côté de l'écriture (justificatifs)

**Lot :** V5-6.37 · **Version installée :** `V5-BATCH-6.37` · **Précédent :** V5-6.36
**Base de données :** migration `0016_v5_finance_documents` (additive)

> Deux demandes dans le même message :
> « on peut ajouter les preuves en PDF ou autre comme des justifications » ;
> « salaires des enseignants n'est pas modifiable après validation de paiement ? ».
>
> La seconde était un défaut de ma part, et le plus simple à corriger : dans le tableau
> « détail des dépenses », les lignes « Salaires des enseignants » n'avaient **aucun bouton**.
> La même paie était modifiable dans l'historique des rémunérations, mais pas là où elle
> s'affiche comme une dépense. Corrigé.

---

## 1. Salaires : modifiables là où ils apparaissent

Le tableau des dépenses montre deux familles de lignes : les dépenses ordinaires et les
salaires versés (qui viennent des rémunérations). Les secondes affichaient un « — » à la place
des boutons. Elles portent maintenant les trois gestes de leur écriture d'origine :

| Bouton | Effet sur la paie |
|---|---|
| **Modifier** | montant, période, enseignant, mode, notes, date de versement |
| **Rouvrir** | la paie repasse « à verser » si le versement était une erreur |
| **Preuve** | joindre l'avis de paiement ou le reçu de virement |

## 2. Les justificatifs

Chaque écriture — frais de scolarité, rémunération, dépense, autre recette — peut porter
jusqu'à **8 pièces** : PDF, JPEG, PNG, WebP ou HEIC, **5 Mio maximum** par fichier.

Le bouton porte le nombre de pièces jointes : on voit d'un coup d'œil quelles lignes ont une
preuve et quelles lignes n'en ont pas.

Dans la fenêtre : la liste (nom, poids, date), un lien qui ouvre le document, un bouton pour le
retirer, et « Joindre un fichier ».

## 3. Où vivent les fichiers — et pourquoi

Les octets sont stockés **dans la base** (`bytea`), pas sur le disque du serveur.

| Choix | Raison |
|---|---|
| En base | une école sauvegarde sa base. Un fichier posé dans `C:\…\uploads` ne serait pas dans cette sauvegarde, et disparaîtrait au premier déménagement de serveur |
| En base | aucun dossier partagé à configurer, aucun droit NTFS à expliquer |
| Taille bornée | le prix de ce choix est une base plus lourde : 5 Mio par pièce, 8 pièces par écriture, et la contrainte existe **dans la table**, pas seulement dans le code |

## 4. Ce qui est vérifié avant d'accepter un fichier

Le type annoncé par le navigateur peut mentir. Le serveur lit donc les **premiers octets** :

| Signature | Format accepté |
|---|---|
| `%PDF` | PDF |
| `FF D8 FF` | JPEG |
| `89 50 4E 47` | PNG |
| `RIFF…WEBP` | WebP |
| `ftyp` + `heic`/`heix`/`mif1` | HEIC |

Un exécutable renommé `facture.pdf` commence par `MZ` : il est refusé. Un SVG (qui peut porter
du script) est refusé aussi. Le nom de fichier est nettoyé — `..\..\windows\system32\x.pdf`
devient `x.pdf` — et ne sert jamais de chemin.

## 5. Qui peut voir quoi

- **Administration seulement** : `403` pour un enseignant, y compris pour lire un fichier ;
- la lecture d'un justificatif est filtrée par école : l'identifiant d'une pièce d'Otrojah ne
  donne rien côté Ahl Al-Quran ;
- chaque ajout et chaque retrait écrit une ligne de journal (`finance_document.upload` /
  `.delete`) avec le nom et le poids — **jamais** le contenu.

## 6. Retirer une preuve, alors qu'on ne supprime pas une écriture

Une écriture financière ne se supprime pas : elle se corrige. Une **preuve**, elle, peut se
retirer — mauvais fichier, doublon, document confidentiel envoyé par erreur. La différence est
tenable parce que retirer une pièce ne change aucun montant, et que le journal garde la trace
de ce qui a été joint puis retiré, avec son nom.

## 7. API

```
POST   /api/admin/finance/documents?school=…            (multipart : kind, entryId, file)
GET    /api/admin/finance/documents?school=…&kind=…&entryId=…   liste, sans les octets
GET    /api/admin/finance/documents?school=…&id=…               le fichier
DELETE /api/admin/finance/documents?school=…&id=…
```

`400` format/poids/nom refusé · `403` rôle insuffisant · `404` écriture ou pièce inconnue ·
`409` plus de 8 pièces · `503` migration 0015 absente (même garde que le lot précédent).

## 8. Tests

| Suite | Avant | Après |
|---|---|---|
| Total | 625 passés / 1 ignoré | **645 passés / 1 ignoré** |

- `tests/unit/finance-documents.test.ts` — 11 tests : signatures des cinq formats,
  exécutable déguisé refusé, SVG refusé, fichier vide, dépassement de 5 Mio, nom qui sort du
  dossier, en-tête de téléchargement valide avec un accent.
- `tests/integration/finance-documents.test.ts` — 9 tests sur base réelle : envoi et relecture
  octet par octet, liste sans contenu, exécutable refusé (et rien en base), écriture
  inexistante, plafond de 8 pièces, journalisation de l'ajout et du retrait, retrait
  inter-écoles refusé, enseignant refusé.

`eslint --max-warnings=0` : **0**. `tsc --noEmit` : **0**. `next build` : succès (route
`/api/admin/finance/documents` détectée). Migration rejouée deux fois et annulée une fois sans
erreur.

## 9. La cause probable de votre « Can't resolve '@/lib/finance-entry' »

La recette de ce lot a reproduit votre erreur — sous une autre forme — et l'a expliquée.

Sur la copie simulée, `next build` a échoué en accusant
« Export `tajweedQuizItems` doesn't exist in target module » **alors que le fichier venait
d'être écrit et contenait bien cet export**. Cause : `.next/cache`, le cache de build de
Turbopack, gardait le graphe de modules d'**avant** l'installation. Le code était neuf, le cache
ne l'était pas.

C'est très exactement la famille de votre `Can't resolve '@/lib/finance-entry'` : un module
introuvable alors que le fichier est là.

Deux corrections :

1. l'installateur **vide `.next` avant de compiler** (c'est un artefact régénéré, il ne contient
   aucun fichier de l'école), avec `--keep-next-cache` si vous voulez le garder ;
2. la marche à suivre reste la même en cas de doute : arrêter `npm run dev`, supprimer `.next`,
   relancer.

## 10. Installation

```
python install_v5_6_36.py … --verify      (si vous ne l'avez pas encore fait)
python install_v5_6_37.py --project "C:\…\Quranic-School-Management" --yes
```

La migration 0016 est additive : aucune ligne existante n'est touchée, aucun fichier n'est
déplacé. La table est nouvelle, et son retour arrière refuse de s'exécuter tant qu'elle contient
des pièces.
