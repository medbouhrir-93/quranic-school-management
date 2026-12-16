# V5-6.19 — Inscriptions : nouvel élève et import de liste

**Lot :** V5-6.19 · **Version installée :** `V5-BATCH-6.19` · **Précédent :** V5-6.18 (vrai/faux, association, examen chronométré)

Jusqu'ici, l'année scolaire savait **réinscrire** un élève déjà connu. Il manquait le
cas le plus fréquent d'une rentrée : les élèves qui n'existent pas encore.

Ce lot ajoute les deux gestes, au même endroit — **School → Année scolaire** :

1. **Ajouter un élève** : un formulaire de six champs. L'élève est créé dans l'école, son
   plan de travail et son objectif du jour naissent avec lui, et son **inscription dans
   l'année** est enregistrée dans la foulée.
2. **Importer une liste (CSV)** : le fichier de la rentrée, repris du tableur de l'école.
   Le fichier peut contenir des erreurs : **les lignes saines entrent, les lignes fautives
   reviennent numérotées avec leur raison**.

Aucune table, aucune colonne, aucune migration : tout s'appuie sur l'année scolaire de
V5-6.17 et sur la table des inscriptions déjà livrée. **Rien n'est supprimé, rien n'est
réécrit.**

---

## Les trois règles, dites simplement

- **Une ligne fautive n'annule pas le fichier.** Une école de 180 élèves ne peut pas
  recommencer sa saisie à cause d'un âge mal saisi. Elle corrige trois lignes et réimporte.
- **Aucun doublon silencieux.** Un numéro d'admission déjà pris renvoie vers la
  réinscription de l'élève existant ; un nom déjà présent sans numéro est refusé, avec le
  numéro à réutiliser. On ne crée jamais « Aïcha Diallo » deux fois sans le dire.
- **Les numéros de ligne sont ceux du tableur.** L'en-tête est la ligne 1 : la ligne 12
  du message est la ligne 12 dans Excel.

---

## Étapes de vérification, dans l'ordre

### 1. Lancer l'installeur

```bash
python3 install_v5_6_19.py /chemin/vers/lapplication
```

Windows : `py install_v5_6_19.py "C:\chemin\vers\lapplication"`.

L'installeur sauvegarde (fichiers + base), écrit les fichiers, reconstruit, et **nomme le
fichier fautif** s'il échoue. Ce lot n'ajoute **aucune migration** : la base n'est pas
modifiée, seuls des fichiers changent.

### 2. Vérifier les contrôles affichés

Les contrôles des lots précédents doivent rester verts :

| Contrôle | Attendu |
|---|---|
| `tables_annee_scolaire` | `2` |
| `index_annee_scolaire` | `4` |
| `annees_actives` | `0` ou `1` |
| `formats_questionnaires` | `1` |
| `colonnes_chronometre` | `3` |

Aucune migration n'est appliquée : le journal doit dire « déjà présents avant ce lot » pour
0005 → 0011, et ne rien annuler.

### 3. Reconstruire et redémarrer

```bash
npm ci
npx next build
npm run start
```

### 4. Ouvrir l'écran

**School (direction) → Année scolaire**, puis choisir l'année dans la liste.

Sous le tableau de réinscription apparaît une nouvelle section : **Nouvelles inscriptions
de 2026-2027**, avec deux blocs — *Ajouter un élève* et *Importer une liste d'élèves (CSV)*.

### 5. Ajouter un élève à la main

1. Nom complet : `Aminata Sow`.
2. N° d'admission : laisser vide (il sera généré, par exemple `NQS-2026-001`).
3. Âge : `9`. Niveau : `Intermediate`. Classe : la classe de l'élève.
4. Laisser la case **Inscrire directement (validée)** cochée.
5. Cliquer **Ajouter et inscrire**.

Attendu : un message du type « Aminata Sow est inscrit dans « 2026-2027 » (N° NQS-2026-001) »,
la ligne apparaît dans le tableau avec le statut **inscrit**, et la classe est appliquée.

6. Recommencer avec la case **décochée** : le message dit « attend votre validation » et le
   statut est **en attente** ; les boutons **Valider** / **Refuser** permettent de décider
   plus tard. Un élève ajouté ainsi **ne change pas de classe** avant validation.

### 6. Télécharger le modèle

Cliquer **Télécharger le modèle** : un fichier CSV s'ouvre dans Excel.

Colonnes attendues, dans cet ordre :

```
nom,numero_admission,age,niveau,classe,remarque
```

- colonnes obligatoires : **nom** et **age** ; le reste est facultatif ;
- `niveau` accepte `Foundation`, `Intermediate`, `Advanced` (vide = `Foundation`) ;
- `classe` doit être le nom **exact** d'une classe existante (vide = non affecté) ;
- les en-têtes sont tolérants : `Nom`, `ÂGE`, `numéro d'admission`, `class`, `note`… sont
  reconnus.

Le modèle contient **deux lignes d'exemple fictives** (« Exemple Élève », « Autre Exemple ») :
supprimez-les avant d'importer votre vraie liste.

### 7. Préparer le fichier de la rentrée

Dans Excel : **Fichier → Enregistrer sous → CSV UTF-8**. Un fichier `.xlsx` n'est pas lu :
c'est un choix assumé (aucune bibliothèque supplémentaire, donc aucun risque d'installation).

Limites : **2 Mo** et **500 élèves par fichier**. Au-delà, découpez la liste — le message le dit.

### 8. Vérifier le fichier avant d'importer

1. Cliquer **Vérifier le fichier (rien n'est écrit)**.
2. Un tableau s'affiche, ligne par ligne : **à créer**, **réinscrit un élève existant**, ou
   **refusée** avec sa raison.

**Rien n'est écrit à cette étape.** C'est une lecture, pas un import : on peut recommencer
autant de fois que nécessaire.

### 9. Importer

1. Le bouton **Importer les lignes valides** ne s'active qu'après une vérification réussie.
2. Cliquer : un bilan s'affiche (« 14 nouveaux élèves, 3 réinscriptions, 2 lignes refusées »),
   avec **la liste des lignes refusées, numérotées et expliquées**.
3. Le tableau de réinscription se met à jour : les nouveaux élèves y figurent.

### 10. Corriger et réimporter

1. Corriger **uniquement** les lignes signalées dans le fichier.
2. Réimporter le fichier complet : les élèves déjà créés ne sont **pas** dupliqués, ils
   apparaissent comme **réinscriptions**.
3. Le message affiché le dit explicitement après un import partiel.

### 11. Vérifier ce qu'un enseignant ne peut pas faire

Se connecter avec un compte enseignant : la section n'apparaît pas, et toute tentative
directe sur la route est refusée (403). Un fichier de rentrée contient des noms d'enfants :
il ne circule pas chez les enseignants. Principe constant : **périmètre contrôlé côté
serveur, pas masqué côté page**.

### 12. Lancer la recette automatique

```bash
python3 install_v5_6_19.py --project /chemin/vers/une/copie --yes
```

Attendu : **9/9** étapes vertes, **aucune** ligne `[harness]`, campagne annoncée
`397 passés, 1 ignoré`. Un échec nomme le fichier fautif.

---

## Cas d'usage réels, et ce que fait l'application

| Situation | Ce qui se passe |
|---|---|
| Numéro d'admission déjà utilisé | La ligne devient une **réinscription** de cet élève, pas un nouveau dossier |
| Même nom, sans numéro | Ligne **refusée** : « un élève nommé … existe déjà (N° …) » |
| Numéro répété deux fois dans le fichier | La seconde ligne est refusée et cite la première (« déjà utilisé à la ligne 2 ») |
| Nom trop court (« A ») | Refusé : le nom complet est demandé |
| Âge « neuf » | Refusé : un nombre entre 1 et 120 est attendu (« 9 ans » est accepté) |
| Classe inconnue | Refusé, avec la liste des classes existantes |
| Niveau inconnu | Refusé, avec les trois niveaux acceptés |
| Colonne `age` absente du fichier | Le fichier entier est refusé : le modèle doit être respecté |
| Élève archivé réinscrit | Il est **réactivé**, comme en V5-6.17 |
| Année clôturée | Import et ajout refusés : on ne remplit pas le passé |

---

## Retour arrière

Aucune migration à annuler : ce lot ne touche pas la structure de la base.

Pour retirer les élèves créés par un import, utilisez la corbeille de la fiche élève (elle
archive, elle ne détruit pas). Pour revenir au code précédent, l'installeur conserve la
sauvegarde des fichiers remplacés :

```bash
# dans le dossier de travail de l'installeur
fichiers/    # copies intactes des fichiers remplacés
db/          # export complet de la base avant installation
```

---

## Détail technique (équipe)

- **Module pur** `src/lib/enrolment-intake.ts` : `planIntake` (aucune lecture de base, aucune
  horloge), `checkIntakeHeaders`, `parseAge`, `parseLevel`, `normalizeKey`,
  `suggestAdmissionNo`, `intakeSummary`, `intakeTemplateCsv`, `INTAKE_LIMIT = 500`.
- **Route** `src/app/api/academic-years/registrations/route.ts` :
  `GET ?yearId=…&template=1` (modèle), `POST` (un élève), `PUT` (`commit:false` = aperçu,
  `commit:true` = import). Direction uniquement, tout est journalisé
  (`academic_year.registration.create`, `academic_year.registration.import`).
- **Écran** `src/components/school-admin/academic-year-panel.tsx` : deux blocs, un aperçu
  ligne par ligne, un bilan avec les refus, et une case « inscrire directement » partagée
  par les deux gestes.
- **Effets de bord d'une inscription confirmée** : plan de travail (`learning_plans`),
  objectif du jour (`daily_goals`), notification au compte parent si l'élève en a un.
- **Tests** : `tests/unit/enrolment-intake.test.ts` (21 cas), dont le fait que le modèle
  téléchargé est réimportable tel quel ; `tests/integration/academic-year-registrations.test.ts`
  (15 cas), dont « un aperçu n'écrit rien » et « réimporter ne duplique personne ».
- **Aucune migration**, donc aucun `.down.sql` : le lot est purement applicatif.
