# V5-6.74 — L'identité : un état, une adresse, une session

**Date** : 2 décembre 2026 · **Vague** : audit global V6 · **Précédent** : 6.73 (Studio du Coran) · **Suivant** : 6.75 (familles et tuteurs)

---

## Ce que l'audit avait trouvé

Trois manques, dans l'ordre de gravité :

1. **Un compte n'avait pas d'état.** Fermer un accès voulait dire **supprimer le
   compte** — donc perdre son historique : élèves, notes, enregistrements,
   écritures. Une école n'a jamais demandé ça, mais elle n'avait rien d'autre.
2. **Une session ne se révoquait pas.** Retirer un accès supposait d'attendre
   l'expiration naturelle (trente jours) ou de supprimer le compte.
3. **Deux adresses pouvaient être « la même ».** `users.email` était unique, mais
   sensible à la casse ; et le message d'erreur parlait de contrainte SQL.

Et un quatrième, laissé ouvert par le 6.72 : le droit `audit.view` était accordé
aux enseignants par défaut alors que l'écran exigeait la direction. Le droit
disait le contraire de ce que la plateforme faisait.

---

## 1. Un compte a trois états (migration 0025)

| État | Sens | Ce qu'il fait |
|---|---|---|
| `invited` | créé, jamais entré | s'active à la première connexion réussie |
| `active` | normal | entre et travaille |
| `suspended` | fermé sans être supprimé | **les sessions sont supprimées**, l'historique reste |

La migration est **strictement additive** : tous les comptes existants deviennent
`active` avec `session_version = 0`. Personne ne se retrouve dehors en installant.

**Suspendre ferme les portes ouvertes** : suppression des sessions *et*
incrémentation de `session_version`, dans une seule transaction. Un cookie qui
traînerait ailleurs ne vaut plus rien.

**Rien ne se supprime.** `suspended` garde tout ; réactiver rouvre la possibilité
d'entrer, sans rouvrir d'ancienne session — la personne se reconnecte.

**La direction ne se ferme pas sa propre porte** : le dernier administrateur
actif ne peut pas être suspendu (refus 409). C'est la règle déjà appliquée aux
rôles au 6.65, pour la même raison.

## 2. Une adresse est une clé

Deux index uniques posés sur `lower(email)` — un par école. Une base **déjà en
double** ne bloque pas l'installation : la migration liste les adresses
concernées (`NOTICE`) et continue sans créer l'index. Un index posé sur des
doublons aurait fait échouer la migration, donc toute la mise à jour.

Le message rendu à l'utilisateur parle d'adresse, pas de SQL :

> « Un compte utilise déjà l'adresse marie@ecole.ca. Une adresse ne peut servir
> qu'à un compte. »

## 3. Suspendre, réactiver, révoquer, en trois gestes

Le panneau **« Comptes et accès »** vit **dans la section des rôles** qui existait
déjà, des deux côtés (Gestion de l'école → Journal/Rôles ; Ahl Al-Quran →
Personnes → Rôles). Aucun onglet, aucun écran, aucune entrée de navigation.

| Geste | Effet |
|---|---|
| **Suspendre** | état `suspended` + sessions supprimées + journal d'audit |
| **Réactiver** | état `active` ; aucune session n'est rouverte |
| **Révoquer les sessions** | « déconnecter partout », sans changer l'état |

Le tableau dit ce que la direction doit savoir : état, **dernière connexion**,
**nombre de sessions ouvertes**, et depuis quand le compte est suspendu.

## 4. La carte d'accès

Une carte à imprimer — nom, rôle, école, numéro de compte, année scolaire,
date d'émission — posée dans la zone `.print-area` déjà prévue par la feuille de
style. Elle **ne porte ni mot de passe ni code** : « elle identifie, elle
n'ouvre pas ». Le QR a été écarté par l'audit faute de matériel et de politique
d'impression ; il n'est pas réintroduit ici.

## 5. La porte d'entrée : cinq essais, puis une pause

L'audit de sécurité était net : **aucune limitation de débit** sur la connexion.
`src/lib/auth/login-throttle.ts` :

- **5 échecs en 10 minutes** → **15 minutes de pause**, réponse `429` avec
  `Retry-After` et un message qui dit le temps restant, pas « erreur » ;
- la clé est **l'adresse normalisée**, pas l'IP : derrière le réseau partagé
  d'une école, une IP unique punirait trente élèves pour un fautif ;
- une **réussite efface tout** ;
- la mémoire est celle du processus : honnête, mais non partagée entre instances
  — c'est un choix d'exploitation, et le dossier le dit.

## 6. `audit.view` : l'écart du 6.72 est tranché

Le journal se lit avec le droit **`audit.view`**, dans l'API **et** dans l'écran.
Le droit a quitté les défauts de l'enseignant, qui ne voyait déjà rien
(l'écran l'empêchait) : **aucun accès n'est perdu, aucun n'est élargi**. Une
école qui veut ouvrir le journal à un rôle l'accorde, et c'est respecté des deux
côtés — c'est tout l'objet du 6.72.

---

## Ce que ce lot ne fait pas — décisions prises, et dites

| Sujet | Décision | Pourquoi |
|---|---|---|
| **Rôles personnalisés** | renvoyés à un lot dédié | Le type `Role` est une union fermée utilisée dans toute la plateforme (`canAccessStudent`, `data-scope`, navigation, 69 composants). L'ouvrir demande une passe de compatibilité complète ; le glisser dans un lot d'identité ferait un lot qu'on ne peut pas vérifier |
| **MFA / double facteur** | non fait | Suppose un fournisseur TOTP, des codes de secours et un flux de récupération : un lot à lui seul. Les colonnes d'identité sont prêtes (`session_version` sert déjà à révoquer) |
| **OAuth (Google, Microsoft)** | toujours écarté | Exige des identifiants d'application et une URL de retour publique ; l'audit l'avait écarté, rien ne change |
| **Réinitialisation de mot de passe par l'utilisateur** | non fait | Aujourd'hui, la direction réinitialise. Un flux « mot de passe oublié » suppose l'envoi de courriel, donc un fournisseur et un domaine vérifié — décision d'exploitation, pas d'écran |

---

## Vérifications

| Contrôle | Résultat |
|---|---|
| `npx tsc --noEmit` | **0 erreur** |
| `npx eslint src tests` | **0 erreur, 0 avertissement** |
| `npx vitest run` | **1115 réussis**, 1 ignoré — 1077 avant le lot |
| `npx next build` | compilation réussie |
| Migration | `0025_v5_identity_state.sql` + `.down.sql`, rejouable, tolérante aux doublons |
| Tests neufs | `identity.test.ts` (11), `login-throttle.test.ts` (9), `identity-accounts.test.ts` (9), `identity-wiring.test.ts` (9) |
| Tests ajustés | `roles.test.ts` (enseignant : 8 → 7 droits, motif écrit dans le test), `server-permissions.test.ts` (l'exception du 6.72 devient la règle du 6.74) |

Les tests d'intégration tournent sur une **vraie base** (baseline + toutes les
migrations) et vérifient les effets, pas les intentions : sessions réellement
supprimées, `session_version` réellement incrémentée, refus réel du dernier
administrateur, index réellement posé.

## Recette manuelle (5 minutes)

1. **Suspendre** — Gestion de l'école → Rôles → « Comptes et accès ».
   Suspendre un enseignant : son nombre de sessions tombe à zéro, l'état passe à
   « Suspendu », la date de suspension apparaît.
2. **Se connecter** avec ce compte : la connexion est refusée. Réactiver, puis
   reconnecter : accepté, et **aucune session ancienne** n'est revenue.
3. **Révoquer** — se connecter, puis révoquer les sessions : la page suivante
   redemande la connexion.
4. **Dernier administrateur** — tenter de suspendre le seul compte administrateur
   actif : refus, avec le motif.
5. **Adresse** — créer un compte avec `Marie@ecole.ca` quand `marie@ecole.ca`
   existe : refus, avec la phrase, pas une erreur SQL.
6. **Carte** — « Carte d'accès » → aperçu, puis « Imprimer » : la carte sort
   seule, sans le reste de l'écran.
7. **Limiteur** — se tromper cinq fois de mot de passe : la sixième réponse est
   « Trop de tentatives. Réessayez dans 15 minute(s). »
8. **Journal** — avec un compte enseignant, la section Journal d'audit ne s'ouvre
   plus ; avec la direction, elle s'ouvre.
