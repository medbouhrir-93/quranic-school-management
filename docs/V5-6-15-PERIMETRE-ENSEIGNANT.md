# V5.1 — Un enseignant ne voit et ne modifie que ses élèves

**Lot** : V5-BATCH-6.15 · **Aucune migration** · **Aucune donnée supprimée**

---

## 1. Le problème, tel qu'il a été constaté

Le tableau de bord recevait **toutes les tables de l'école**, quel que soit le rôle :
la liste des élèves des autres classes, les salaires et dépenses, les coordonnées des
familles. Seuls les rappels d'impayés étaient masqués, et **après** coup, dans la page —
autrement dit, la donnée était déjà partie vers le navigateur.

Conséquence concrète : un enseignant pouvait ouvrir la fiche d'un élève qui n'était pas
le sien, et la modifier. Le filtre existait bien dans l'API (`/api/resources/…`), mais
pas dans le fichier de données du tableau de bord.

## 2. Ce qui change

Le filtrage est désormais fait **une seule fois, sur le serveur, avant l'envoi**
(`src/lib/data-scope.ts`). Ce n'est pas un masquage d'affichage : ce qui est interdit
n'est pas dans la réponse HTTP, donc il n'est pas dans le navigateur.

| Rôle | Élèves reçus | Données financières | Classes |
|---|---|---|---|
| Direction | tous | toutes | toutes |
| Enseignant | ses classes **+ ses remplacements actifs** + ses élèves rattachés nominativement | **aucune** (ni paiements, ni dépenses, ni rappels) | les siennes |
| Parent | ses enfants | paiements de ses enfants uniquement | liste (pour les noms) |
| Élève | lui-même | **aucune** | liste (pour les noms) |

Pour chaque rôle, **toutes les lignes rattachées à un élève hors périmètre** sont
retirées : présences, mémorisations, révisions, objectifs, évaluations, enregistrements,
notifications, récompenses, Nourania, jeux de l'école, participation aux défis.

Restent partagés, volontairement : **annonces, événements, défis** et la **liste du
personnel** — nécessaires pour afficher « Ustadh X » sur une présence ou une annonce,
sans donner accès à un élève.

## 3. Le remplacement actif compte

Un enseignant remplaçant voit les élèves de la classe remplacée pendant la fenêtre du
remplacement, et **plus après** : c'est le même calcul que l'API
(`getEffectiveGroupIds`, qui tient compte des remplacements actifs, révoqués et non
commencés). Un test le vérifie dans les deux sens : élargissement à l'ouverture,
refermeture à la révocation.

## 4. L'écriture reste refusée, même en forçant la main

Le périmètre de lecture ne suffit pas : une requête peut nommer à la main l'identifiant
d'un élève d'une autre classe. Les tests couvrent ce cas :

- `POST /api/resources/attendance` sur un élève d'un autre enseignant → **403**, et
  **aucune ligne créée** en base ;
- le même appel sur son propre élève → **201** ;
- une notification d'un élève étranger → **403** ;
- sa **propre** notification (visée par compte) → **200**.

Ce dernier point corrige au passage un bouton visible mais inopérant : « marquer comme
lu » renvoyait 403 à un enseignant.

## 5. Ce que l'enseignant voit à l'écran

- La liste des élèves ne contient que les siens, avec un rappel en tête de page :
  *« Vous ne voyez que les élèves de vos classes, de vos halaqas et de vos remplacements
  actifs. »* (FR / AR dans le dictionnaire).
- Les compteurs ne parlent plus d'« école » pour un enseignant : « Vos élèves »,
  « Pages mémorisées dans votre périmètre ».
- La sélection d'élève actif ne « retombe » plus sur la liste entière quand le
  rattachement se fait par la classe : un élève suivi par sa classe apparaît bien.

Le formulaire d'édition conserve les champs de la direction (classe, enseignant
titulaire, compte parent) : un enseignant les voit mais l'API refuse toute valeur hors
de son périmètre.

## 6. Tests

Fichiers ajoutés : `tests/unit/data-scope.test.ts` (8 cas, sans base) et
`tests/integration/dashboard-scope.test.ts` (10 cas, base réelle + API).

Les deux familles de tests sont distinctes **exprès** : la première prouve la règle de
périmètre, la seconde prouve que la règle est réellement branchée sur le serveur et sur
l'API. Un test d'écran ne prouverait rien — il ne verrait que ce qui est affiché.

## 7. Installation

```
npm ci
python3 install_v5_6_15.py --project /chemin/vers/projet --yes
```

Le journal nomme chaque fichier traité ; en cas d'échec, il nomme le fichier fautif.
Aucune migration n'est appliquée : la base n'est pas touchée par ce lot.

## 8. Vérification, en 4 étapes

1. Se connecter avec un **enseignant** : la page Élèves ne montre que ses classes, et le
   bandeau de périmètre est affiché en haut.
2. Ouvrir la console du navigateur, onglet Réseau, recharger `/dashboard` : dans la
   réponse du document, **aucun nom d'élève d'une autre classe** n'apparaît.
3. Depuis la fiche d'un de ses élèves, enregistrer une présence : elle est acceptée.
4. Avec le compte **direction**, vérifier que la liste complète et les paiements sont
   toujours là.
