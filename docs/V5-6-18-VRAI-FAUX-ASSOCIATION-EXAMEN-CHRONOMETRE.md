# V5-6.18 — Vrai/faux, association et examen chronométré

**Lot :** V5-6.18 · **Version installée :** `V5-BATCH-6.18` · **Précédent :** V5-6.17 (années scolaires et réinscriptions)

Trois ajouts, tous additifs : **aucune donnée existante n'est supprimée ou réécrite**.
Les questionnaires déjà créés, déjà imposés et déjà corrigés gardent exactement le même
contenu et les mêmes notes.

Ce que ce lot apporte à l'école :

1. **Vrai / faux** — une affirmation courte, deux boutons. L'affirmation fausse n'est jamais
   absurde : elle utilise une variante voisine d'une règle réellement enseignée. L'élève se
   trompe, mais il ne se moque pas de la question.
2. **Association** — quatre extraits du Coran d'une part, quatre règles mélangées de l'autre.
   L'élève relie. **Le point n'est accordé que si les quatre liens sont justes** ; trois liens
   sur quatre ne valent pas trois quarts de point, parce qu'une association fausse prouve que
   la règle n'est pas maîtrisée.
3. **Examen chronométré** — l'enseignant fixe une durée en minutes. Le départ est enregistré
   **côté serveur** : recharger la page ne remet pas le temps à zéro, fermer l'onglet ne
   l'arrête pas non plus.

---

## Le principe qui gouverne le chronomètre

> **Une copie n'est jamais perdue, et jamais jugée par la page.**

- Le temps restant est calculé par le serveur ; la page ne fait que l'afficher.
- Rechargement, changement d'appareil, coupure réseau : **la même session reprend**, avec le
  temps déjà écoulé. C'est vérifié par les tests.
- Une copie envoyée après la limite est **conservée intégralement**, puis **signalée** à
  l'enseignant avec la mention « hors délai ». Rien ne disparaît : l'enseignant décide.
- Une marge de **30 secondes** est tolérée (lenteur du réseau, doigt qui glisse). Un envoi
  dans cette marge n'est pas marqué hors délai.
- Un questionnaire sans durée (`0`) n'a **aucun** chronomètre : le comportement d'avant est
  strictement conservé.

---

## Étapes de vérification, dans l'ordre

### 1. Sauvegarder, puis lancer l'installeur

```bash
python3 install_v5_6_18.py /chemin/vers/lapplication
```

L'installeur commence par une sauvegarde datée (schéma + fichiers remplacés), puis écrit les
fichiers, puis applique la migration `0011_v5_quiz_formats_timer.sql`. Il **nomme le fichier
fautif** s'il échoue, et remet tout en place.

### 2. Vérifier les quatre contrôles de schéma

En fin de migration, l'installeur affiche ces quatre lignes ; elles doivent être au vert :

| Contrôle | Attendu | Signification |
|---|---|---|
| `formats_questionnaires` | `1` | la contrainte de format autorise bien `true_false` et `matching` |
| `table_session_examen` | `1` | la table `aq_quiz_sessions` existe |
| `colonnes_chronometre` | `3` | `time_limit_seconds`, `duration_seconds`, `timed_out` présentes |
| `annees_actives` | `≤ 1` | contrôle V5-6.17 conservé : une seule année active |

### 3. Reconstruire l'application

```bash
npm ci
npx next build
```

L'installeur ne lance pas le serveur. Redémarrez-le ensuite (`npm run start` en production).

### 4. Compléter la banque en un geste

Dans **Ahl Al-Quran → Enseignant → Banque de questionnaires**, la direction lance
**« Semer la banque »** une seule fois.

Attendu : **163 items** au total (contre 140 avant ce lot).

- identifications de variante : 100
- mesures : 15
- vrai/faux : **15** (nouveau)
- noms à écouter : 10
- erreurs à trouver : 10
- associations : **8** (nouveau)
- justifications : 5

Semer deux fois ne duplique rien : les signatures sont uniques. Les 23 nouveaux items sont
créés en **brouillon** : rien n'arrive chez un élève sans la validation à deux temps
(enseignant propose → direction publie).

### 5. Vérifier le vrai/faux dans la console

1. Ouvrir un item `Vrai / Faux` en brouillon, cliquer **Proposer**.
2. Se reconnecter en direction, cliquer **Publier**. La publication directe reste refusée (409).
3. Ouvrir l'aperçu de l'item : deux boutons, **Vrai** et **Faux**, rien d'autre.
4. Répondre volontairement faux : la correction affiche la variante réellement présente dans
   l'extrait. L'élève apprend en lisant la correction, il ne lit pas « perdu ».

### 6. Vérifier l'association

1. Ouvrir un item `Association` : quatre extraits à gauche, quatre règles à droite.
2. Vérifier que la colonne de droite n'est **pas** dans le même ordre que la bonne réponse
   (elle est triée par clé, donc désalignée).
3. En mode élève, l'ordre des paires est également mélangé à chaque affichage.
4. Répondre avec **trois** liens justes sur quatre : la note de la question est **0** et
   l'écran de correction montre les quatre bonnes paires.

### 7. Créer un examen chronométré

Dans la console enseignant, formulaire de création :

1. Titre, nombre de questions.
2. **Durée de l'examen en minutes** : saisir `10`.
3. Créer, puis imposer à une Halaqa (ou à toute l'école depuis le compte direction).

Limites acceptées : de **1 minute à 120 minutes**. Toute autre valeur est refusée avec un
message clair (jamais un code d'erreur).

### 8. Vérifier que le chronomètre ne se remet pas à zéro

1. Se connecter en élève, ouvrir le questionnaire : une horloge s'affiche en haut (`9:58`, `9:57`…).
2. Attendre une vingtaine de secondes, **recharger la page**.
3. Attendu : l'horloge reprend au temps écoulé, elle ne revient pas à `10:00`.
4. Sous une minute restante, l'horloge change de couleur : c'est un avertissement, pas une punition.

### 9. Vérifier la copie hors délai

1. Laisser volontairement le temps s'écouler (ou demander à un collègue de vieillir la session
   en recette : `UPDATE aq_quiz_sessions SET started_at = now() - interval '20 minutes', deadline_at = now() - interval '10 minutes' WHERE quiz_id = …`).
2. Envoyer la copie.
3. Attendu, côté élève : la copie est enregistrée, un message indique qu'elle est **conservée**
   et signalée.
4. Côté enseignant : la copie apparaît avec la mention **hors délai** et sa durée réelle.
   Le questionnaire se ferme pour cet élève, mais la copie reste consultable et corrigeable.

### 10. Vérifier ce que l'élève ne reçoit jamais

Ouvrir le questionnaire en élève puis inspecter la réponse de l'API (`/api/ahl-alquran/quizzes?view=quiz&quizId=…`) :

- `pairs[].correct` est **absent** ;
- `correctIndex` est `null` pour une association ;
- les bonnes réponses ne sont renvoyées **qu'après** l'envoi de la copie.

Principe constant : le périmètre est contrôlé côté serveur, pas seulement masqué côté page.

### 11. Lancer la recette automatique

```bash
python3 install_v5_6_18.py --simulate /chemin/vers/une/copie
```

Attendu : **9/9** étapes vertes, **aucune** ligne `[harness]`, et la campagne de tests
annoncée en fin de rapport (`361 passés, 1 ignoré`). Un échec nomme le fichier fautif.

---

## Revenir en arrière

```bash
psql "$DATABASE_URL" -f drizzle/0011_v5_quiz_formats_timer.down.sql
```

La marche arrière **refuse de restaurer l'ancienne contrainte de format** tant que des items
`true_false` ou `matching` existent : elle s'arrête avec un message explicite plutôt que de
supprimer des questions rédigées. Le fichier `.down.sql` indique la requête de contrôle à
lancer d'abord. Les colonnes `pairs`, `time_limit_seconds`, `duration_seconds`, `timed_out`
et la table `aq_quiz_sessions` sont retirées ; les questionnaires et les copies, eux, restent.

---

## Détail technique (pour l'équipe, pas pour l'école)

- **Migration** : `drizzle/0011_v5_quiz_formats_timer.sql` — élargit le `CHECK` de format,
  ajoute `tajweed_quiz_items.pairs jsonb`, `tajweed_quizzes.time_limit_seconds int`
  (`CHECK 60…7200` ou `NULL`), `aq_quiz_attempts.duration_seconds int`,
  `aq_quiz_attempts.timed_out bool NOT NULL DEFAULT false`, et la table `aq_quiz_sessions`
  (`quiz_id`, `student_id`, `started_at`, `deadline_at`, `submitted_at`, index unique
  `aq_quiz_sessions_unique (quiz_id, student_id)`, suppressions en cascade).
- **Module pur** `src/lib/tajweed-exam.ts` : `checkTimeLimit`, `remainingSeconds`,
  `formatClock`, `evaluateExamTiming`, `timingMessage`, `GRACE_SECONDS = 30`, bornes
  `60 – 7200` secondes. L'horloge n'est **jamais** lue à l'intérieur du module : les dates
  sont toujours fournies, ce qui rend le chronomètre testable sans attendre.
- **Compte à rebours côté page** : uniquement un affichage ; l'envoi automatique à zéro
  utilise le même chemin que l'envoi manuel. Si la page est fermée, le serveur sait déjà
  l'heure de fin.
- **Association** : `MATCHING_PAIRS = 4`, `MATCHING_LIMIT = 8` items, `difficulty 2`,
  signature `matching:rule:variants:refs`. Correction portée par `pairs` ; `correctIndex`
  reste `null`. Notation tout-ou-rien.
- **Vrai/faux** : la variante fausse est prise dans la `FAMILY` de la règle réelle,
  `difficulty 1`, signature `true_false:surah:ayah:pos:rule:asserted`.
- **Session créée pour l'élève seulement** : un enseignant ou une direction qui prévisualise
  un examen ne consomme pas de session et ne fausse le temps de personne.
- **Tests ajoutés** : `tests/unit/tajweed-exam.test.ts` (19 cas : formats, notation,
  chronomètre, marge, absence de session, horloge injectée) ; six cas d'intégration dans
  `tests/integration/tajweed-quizzes.test.ts` (non-divulgation des paires, reprise de session,
  hors délai conservé, dans les temps, notation association, durée absurde refusée).
- **Documents de relecture** : `docs/lot4/banque-items.{html,csv,json}` — 163 items. Le nom
  ne porte plus de nombre : il deviendrait faux au premier ajout. Les anciens
  `banque-140-items.*` sont **mis hors service** par l'installeur (copie intacte conservée
  dans son dossier de travail, suffixe `.perime`).
