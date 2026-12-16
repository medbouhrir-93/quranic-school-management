# V5-6.14 — Le harnais nomme le fichier fautif · questionnaire imposé à plusieurs élèves

## 1. La ligne `[harness]` de votre journal

Votre installation du 6.13 a affiché, et c'est nouveau :

```
[harness] règle d'unicité héritée trouvée en base de TEST avant
          tests/unit/qg-bank-generated.test.ts : teacher_replacement_active_unique — retirée
```

Elle dit vrai et elle est bénigne : la règle a été retirée **avant** le fichier
suivant, et les 243 tests sont passés. Elle dit aussi qu'**un fichier précédent
l'a recréée** en rejouant une migration historique (`drizzle/0001` la crée,
`0008` la supprime).

Ce que je ne pouvais pas dire, c'était **lequel** : le message nommait la victime,
pas le coupable. C'est exactement le défaut que je reproche aux lots précédents —
une sonde qui partage l'angle mort du correctif.

Le harnais regarde maintenant **à la fin de chaque fichier** ce que ce fichier a
laissé derrière lui, et il le nomme :

```
[harness] tests/integration/schema.test.ts a laissé en base de TEST la règle héritée
          teacher_replacement_active_unique — retirée pour ne pas fausser les fichiers
          suivants ; c'est ce fichier qui doit être corrigé (une migration historique
          y est rejouée : drizzle/0001 recrée cet index, 0008 le supprime).
```

Votre prochaine installation désignera le fichier, et la base partagée sera rendue
propre après chaque fichier — donc plus de dépendance à l'ordre d'exécution.

Et il a parlé dès la recette : **c'est `tests/integration/schema.test.ts`** — et la
raison est la même que pour le harnais en 6.7 : **ce fichier n'a jamais été livré**.
Votre copie est donc restée celle d'origine, avec son test « un seul remplacement
actif par trio » qui rejoue `0001` (et qui ne passait que grâce à la règle héritée
qu'il venait de recréer !), sans aucun nettoyage.

Le lot livre enfin `tests/integration/schema.test.ts` :
- le test d'idempotence réapplique `0008` **et** retire nommément l'objet créé par
  `0001`, puis vérifie qu'il a disparu ;
- le test « un seul remplacement actif » est remplacé par ce que la production
  fait réellement (deux fenêtres actives acceptées, fenêtre inversée refusée) ;
- il nettoie ses lignes, pour ne pas empêcher un autre fichier de mettre une règle
  d'unicité à l'épreuve.

La recette ne produit plus aucune ligne `[harness]` : la cause a disparu, le filet
n'a plus rien à rattraper.

## 2. Questionnaire imposé à plusieurs élèves

La feuille de route le demande explicitement (« à un élève, plusieurs élèves ou une
halaqa entière »). Il manquait « plusieurs ».

Dans la console, choisir **une Halaqa**, puis **Élèves concernés** : la liste des
élèves de cette Halaqa apparaît (Ctrl / Cmd + clic pour en choisir plusieurs).
Ne rien sélectionner = toute la Halaqa, comme avant.

Côté serveur, **une ligne d'imposition par élève** :

- chaque élève a son propre suivi (qui a rendu, qui n'a pas rendu) ;
- réimposer aux mêmes élèves **ne crée pas de doublon** (`created: 0`) ;
- un enseignant qui désigne un élève hors de ses Halaqas est **refusé**, et le
  message nomme les identifiants fautifs ;
- au-delà de 200 élèves, la requête est refusée plutôt que de créer 200 lignes
  silencieusement.

## Vérifications

- `tsc --noEmit` : aucune erreur.
- ESLint sur les fichiers du lot : aucun problème.
- `npx vitest run` : **244 tests passés, 1 ignoré** (1 nouveau : imposition à
  plusieurs élèves, doublon ignoré, élève hors Halaqa refusé et nommé).

## Étapes

1. Poser `install_v5_6_14.py` à la racine du projet.
2. Fermer le serveur (`Ctrl+C`).
3. Lancer `python install_v5_6_14.py`, puis taper `O`.
4. Étape 8 : 244 tests.
5. Dans la console : *Questionnaires* → choisir un questionnaire → **Destinataire :
   une Halaqa** → sélectionner deux ou trois élèves → **Imposer**.
6. Noter la ligne `[harness]` éventuelle de l'étape 8 : elle nommera désormais le
   fichier responsable, s'il y en a un.
