# V5-6.73 — Le Studio du Coran : importer, écouter, sortir

**Date** : 2 décembre 2026 · **Vague** : audit global V6 · **Précédent** : 6.72 (socle partagé) · **Suivant** : 6.74 (identité)

---

## Ce que l'audit avait trouvé

Le Studio savait **enregistrer au micro** et **analyser**. Il ne savait pas :

- recevoir un enregistrement fait ailleurs — la récitation d'une séance en classe,
  un fichier envoyé par un parent, un MP3 du professeur ;
- dire où en était un fichier en cours de traitement : l'écran restait immobile
  pendant la lecture de 4 Mo, et un écran immobile passe pour un écran cassé ;
- sortir quoi que ce soit de la plateforme : ni le fichier audio, ni l'analyse,
  alors que l'enseignant en a besoin pour un dossier d'élève ;
- dire **combien de temps la voix serait conservée**, malgré une durée de
  rétention réglée en base et une politique de consentement déjà en place.

Ces quatre manques se corrigent **dans l'atelier et la bibliothèque qui existent
déjà**. Ce lot n'ajoute ni onglet, ni écran, ni entrée de navigation.

---

## 1. Importer un enregistrement (dans la zone du micro)

Un bouton « Choisir un fichier » est posé juste sous le bouton d'enregistrement.
Il accepte `audio/*` et les extensions `.m4a .mp3 .ogg .webm .wav .aac .flac`.

Le fichier importé **suit exactement la même voie** que le micro : même
transcription éditable, même moteur d'analyse, mêmes boutons d'enregistrement, de
soumission et de retour de l'enseignant. C'est la propriété qui compte : le Studio
ne change pas de nature parce que le son vient d'un fichier.

Le refus se fait **avant la lecture** du fichier :

| Cas | Réponse |
|---|---|
| fichier vide | « Le fichier est vide — choisissez un autre enregistrement. » |
| plus de 6 Mo | « Le fichier dépasse 6 Mo — choisissez un enregistrement plus court. » |
| pas de l'audio | « Ce fichier n'est pas un enregistrement audio. » |
| `.m4a` sans type MIME (cas iOS) | **accepté**, l'extension sert de repli |

Le plafond de 6 Mo existait déjà côté serveur, mais l'utilisateur ne l'apprenait
qu'après l'envoi — c'est-à-dire après avoir attendu.

## 2. Des états, pas un sablier

`file → processing → done | failed`, avec `retry` depuis `failed`.

- un événement qui n'a pas de sens est **ignoré** plutôt que forcé : mieux vaut un
  écran qui ne bouge pas qu'un écran qui ment sur ce qu'il fait ;
- le badge nomme l'état en trois langues (ملف · قيد المعالجة · جاهز · فشل) ;
- le micro entre dans la même machine : l'utilisateur voit la même chose quelle
  que soit l'origine du son.

La durée affichée avant lecture de l'en-tête est une **borne** (débit moyen par
format), écrite comme telle ; la vraie durée arrive avec les métadonnées.

## 3. Écouter et sortir

- **Écouter** : le lecteur existant, dans l'atelier et dans la bibliothèque.
- **Télécharger l'audio** : `al-fatihah-1-7-2026-12-02.webm` — la date en fin de
  nom, pour que deux enregistrements du même passage se trient d'eux-mêmes.
- **Exporter l'analyse** : un JSON qui contient le passage, la transcription,
  l'analyse, le moteur utilisé — et qui **déclare** ce qu'il ne contient pas :

```json
{ "format": "quranic-studio-take/1", "audio": "excluded",
  "audioNote": "Le fichier audio n'est pas joint : il reste dans la plateforme…" }
```

Un export qui se tait sur l'absence de l'audio est un export qu'on croira
incomplet six mois plus tard.

## 4. La voix d'un mineur reste dans la plateforme

C'est le point 4 de la demande, appliqué sans nouvelle règle d'école :

| Compte | Écouter | Télécharger l'audio | Exporter l'analyse |
|---|---|---|---|
| Élève d'Otrojah (mineur) | ✔ | **✘ — « la voix d'un mineur reste dans la plateforme »** | ✔ |
| Élève adulte (Ahl Al-Quran) | ✔ | ✔ s'il a consenti | ✔ |
| Enseignant, direction | ✔ | ✔ | ✔ |
| Parent autorisé | ✔ | ✔ | ✔ |

Trois compléments :

- le consentement d'un **élève mineur n'est plus coché d'avance** : c'est un acte,
  pas une case héritée. Les autres comptes gardent le comportement d'avant ;
- la **conservation est enfin visible** : « Conservé jusqu'au 1ᵉʳ janvier · 20 jours
  restants », ou « délai dépassé » pour un enregistrement plus ancien que le
  réglage courant. On informe, on ne supprime pas en silence ;
- l'audio ne quitte jamais l'appareil autrement que par un téléchargement
  volontaire : aucun nouvel envoi vers un tiers n'a été ajouté.

---

## Ce que le lot n'a pas fait, et pourquoi

- **URL signée pour la lecture** : suppose un stockage d'objets (S3 ou équivalent).
  Les fichiers restent en base, lus par l'API authentifiée. À décider si l'école
  dépasse quelques milliers d'enregistrements — c'est un choix d'exploitation, pas
  un défaut d'écran.
- **Purge automatique à l'échéance** : une suppression de données ne se décide pas
  dans un lot d'interface. L'échéance est désormais affichée ; la purge attend son
  lot (6.78, opérations) et une décision explicite de l'école.
- **Transcription automatique d'un fichier importé** : le moteur actuel écoute le
  microphone en direct. Le fichier importé arrive donc avec une transcription à
  saisir ou à corriger — même analyse ensuite. Une transcription hors-ligne est un
  sujet de modèle, pas d'écran (6.78).

---

## Vérifications

| Contrôle | Résultat |
|---|---|
| `npx tsc --noEmit` | **0 erreur** |
| `npx eslint src tests` | **0 erreur, 0 avertissement** |
| `npx vitest run` | **1077 réussis**, 1 ignoré — 1048 avant le lot |
| `npx next build` | compilation réussie, 56 routes |
| Tests neufs | `recording-intake.test.ts` (21), `studio-intake-wiring.test.ts` (8) |
| Navigation | **inchangée** : 8 entrées, aucune entrée « Studio » ajoutée (test dédié) |

Les 21 tests du module couvrent les règles sans navigateur, sans micro et sans
réseau : refus avant lecture, machine d'états (y compris `failed → retry`), noms
de fichiers, contenu déclaré de l'export, politique de téléchargement par rôle et
fenêtre de conservation. Les 8 tests de branchement vérifient que ces gestes sont
**réellement rendus** par l'atelier existant, et que les libellés existent dans
les trois langues — une clé brute en arabe est le défaut le plus visible en RTL.

## Recette manuelle (4 minutes)

1. **Importer** — dans le Studio, sous le bouton du micro : « Choisir un fichier ».
   Prendre un `.m4a` de plus de 6 Mo : refus immédiat, message clair, rien n'est
   envoyé. Prendre un fichier court : badge « Prêt », lecteur audio disponible.
2. **Analyser et enregistrer** — saisir quelques mots de la sourate, cliquer
   « Analyser », puis « Enregistrer ». Le badge passe de *Traitement* à *Prêt*.
3. **Écouter et exporter** — dans la bibliothèque : lecture, « Télécharger l'audio »,
   « Exporter l'analyse ». Ouvrir le JSON : `audio: "excluded"` et sa raison.
4. **Conservation** — la ligne « Conservé jusqu'au … » apparaît sous le take.
5. **Mineur** — se connecter comme élève d'Otrojah : le bouton de téléchargement de
   son propre audio est désactivé avec le message dédié ; l'export d'analyse reste
   possible. La case de consentement n'est pas cochée d'avance.
6. **Navigation** — la barre latérale n'a pas changé : toujours 8 entrées.

## Note d'atelier

Le cluster PostgreSQL de développement vivait dans `/home/user/pgdata` ; ses
milliers de fichiers ne survivaient pas à l'instantané de l'espace de travail, et
l'on récupérait un cluster tronqué (`global/1262` manquant) qui refusait de
démarrer. `dev-db.sh` le place désormais dans `/tmp/pgdata` et le reconstruit
depuis `baseline/` — 90 Mo cessent d'encombrer la livraison, et la base de recette
repart d'un état sain à chaque session.

Les artefacts du lot précédent (`install_v5_6_72.py`, `recette-672.sh`) sont
retirés à la livraison de ce lot : l'installeur 6.73 est cumulatif et sait
redescendre. Un seul installeur en circulation, donc un seul état de référence.
