# V5-6.1 — Évaluation de la récitation (à lire avant d'installer)

**Ce que ce lot ajoute** : un moteur d'évaluation de la récitation dans Quran
Studio, commun à **Otrojah** et **Ahl Al-Quran**, qui sépare deux choses qu'on
mélangeait jusqu'ici :

- **ce que l'élève doit écouter** (madd, ghunnah, qalqalah attendus selon le texte) ;
- **ce qu'il faut revoir** (mots manquants, répétés, substitués, ordre des versets),
  chacun avec sa **preuve** et son **niveau de confiance**, et une décision
  possible de l'enseignant, constat par constat.

**Ce que ce lot ne change pas** : l'interface du Studio, l'enregistrement, la
lecture audio, l'analyse Tajweedformer, l'historique, Hifz/Muraja'a, Nourania,
les dashboards, les traductions FR/EN/AR, l'isolation des écoles, et
**Al-Husary (`ar.husary`) reste le récitateur de référence**.
Aucune table existante n'est modifiée, aucune dépendance n'est ajoutée.

---

## Installation

```powershell
py -3 "C:\Projects\Quranic-School-Archives\install_v5_6.py" `
  --project "C:\Projects\Quranic-School-Management" `
  --pg-bin "C:\Program Files\PostgreSQL\17\bin"
```

- Sauvegarde la base **et** les fichiers avant toute écriture (dans
  `C:\Projects\Quranic-School-Archives`), `.env.local` n'est **jamais** modifié.
- Applique la migration `0005` (2 tables ajoutées, rejouable).
- Vérifie en lecture seule, puis `tsc`, `eslint` (fichiers du lot), `next build`,
  et la suite `vitest` complète sur une base jetable.
- Écrit `RAPPORT-EXECUTION.md` horodaté.

Options utiles : `--dry-run` (analyse seulement), `--skip-build`, `--skip-tests`,
`--keep-schema-on-failure`, `--yes`.

## Après installation

Dans l'onglet Studio, après un enregistrement enregistré ou envoyé à
l'enseignant, le panneau « Évaluation de la récitation » apparaît sous l'analyse :

- **À écouter** : les repères de tajwid du passage (consignes, pas des fautes) ;
- **À revoir** : les constats, avec `preuve : transcription / phonétique / acoustique`,
  `confiance`, badge **à relire**, et ✔ / ✘ pour l'enseignant ;
- **Exercices** : 2 à 3 consignes ciblées, ton « Bravo… » pour les enfants,
  neutre pour les adultes ;
- **Limites** : bloc dépliable disant ce qui n'a **pas** été mesuré.

## Désactiver ou annuler

| Besoin | Action |
| --- | --- |
| Masquer l'évaluation, Studio inchangé | `QURAN_ASSESSMENT_ENABLED=false` dans `.env.local` du serveur, puis redémarrage |
| Annuler la base | `psql -U postgres -d quranic_school -v ON_ERROR_STOP=1 -f drizzle/0005_v5_studio_assessment.down.sql` puis `… -f drizzle/0006_v5_replacement_legacy_unique.down.sql` |
| Interdire tout envoi d'audio externe (mineurs) | laisser `QURAN_ASSESSMENT_ALLOW_EXTERNAL_AUDIO=false` (défaut) |

## Correctif V5-6.1 (incident de recette du 2026-11-25)

La première recette a échoué sur un test de remplacements (`409` au lieu de `201`).
Cause : la base portait une **variante** de l'ancienne règle « un remplacement
actif par classe et par remplaçant » que la migration 0003 ne reconnaissait pas
(elle n'acceptait que la forme exacte `(school, group_id, substitute_user_id)`).
Ce n'était pas un défaut du lot V5-6 : c'était un défaut latent du lot V5-2,
révélé par la recette.

Le lot livre désormais :

- `drizzle/0006_v5_replacement_legacy_unique.sql` : retire **toute** forme de
  cette règle héritée (quel que soit son nom), sans toucher aux données, à la clé
  primaire ni au garde-fou anti-doublon exact ;
- un `409` qui **nomme** l'objet fautif dans le journal ;
- un test de non-régression qui reproduit l'incident avant/après ;
- une vérification d'installation qui **échoue** si une règle héritée subsiste.

Détail complet : `docs/V5-6-1-CORRECTION-UNICITE.md`.

## Résultats de la recette (dernier passage)

| Contrôle | Résultat |
| --- | --- |
| Installation simulée sur état V5-3.2 + variante héritée du client | **9/9, EXIT=0** |
| Tables avant / après | 65 → **67** (2 ajoutées), retour à 65 après annulation |
| `tsc --noEmit` | OK |
| ESLint (fichiers du lot) | OK |
| `next build` | OK, route `/api/studio/assessment` enregistrée |
| `vitest run` | **165 réussis, 1 ignoré** (le benchmark, faute de corpus annoté) |
| Tests du lot | 25 unitaires + 11 d'intégration (dont la non-régression 0006) |

## Ce qui reste à faire (et qui n'est pas du code)

1. **Corpus annoté** : 40 enregistrements Otrojah + 40 Ahl Al-Quran annotés par un
   enseignant (protocole dans `docs/V5-6-CORPUS-ANNOTATION.md`). Sans lui, aucun
   chiffre de précision n'est publiable — et nous n'en publierons pas d'inventés.
2. **Service Python `quran-transcript`** : uniquement si le benchmark montre un
   gain réel. Il exige Python 3.15 côté serveur : ce n'est pas un prérequis à
   imposer aujourd'hui aux postes de l'école.

Documents détaillés : `docs/V5-6-EVALUATION-RECITATION.md` (livrables 1 à 10).

---

# V5-6.2 — Correctif mîm sâkin + questionnaires de Tajwid (lot 4.1)

**Installateur :** `install_v5_6_2.py` (38 fichiers, autonome, idempotent).
**Cible :** Ahl Al-Quran (adultes). Otrojah n'est pas concernée.

## 1. Correctif de moteur (un seul comportement existant change)

Le mîm sâkin était jugé avec les règles du nûn sâkin. Il produit désormais :

| Mot | Avant | Après |
| --- | --- | --- |
| `ٱلْحَمْدُ`, `أَنْعَمْتَ`, `عَلَيْهِمْ` | ghunnah fantôme | aucune attente (izhâr shafawî) |
| `ٱللَّهِ`, `ٱلرَّحْمَٰنِ` | madd exigé sur l'alef de l'article | aucune attente |
| `تَرْمِيهِم بِحِجَارَةٍ` | rien | `ghunnah:ikhfa` |
| `لَهُم مَّآ` | rien | `ghunnah:idgham` |

Une nasalisation sans haraka (`مِن بَعْدِ`) est maintenant examinée, et un test
faux depuis la V5-2 (`مِن شَرِّ` annoncé « izhâr ») a été corrigé avec un cas
négatif de contrôle. Aucune évaluation enregistrée n'est modifiée.

## 2. Questionnaires de Tajwid (additif)

- **140 items** déterministes, répartis sur les **5 formats** décidés par l'école :
  100 « identifier la variante », 15 « mesurer », 10 « écouter et nommer »
  (Al-Husary), 10 « trouver l'erreur », 5 « justifier ».
- **Validation à deux temps** : l'enseignant propose, la direction publie. Un
  enseignant ne publie pas (403) ; la direction ne publie pas un brouillon non
  proposé (409). Aucun item publié sans `approved_by` + `published_by`.
- **Questionnaire imposé** par l'enseignant à sa Halaqa, avec échéance. Pas de
  libre-service adulte.
- **Isolation** : l'élève ne reçoit jamais `correctIndex`/`answerText`/
  `explanation` (retirés côté serveur), ne voit que ses passations ; un
  enseignant ne voit que ses Halaqas.
- **Aucune note automatique d'une réponse libre** : `open_pending` attend
  l'enseignant. Aucun item de questionnaire ne produit de `Finding` : la colonne
  « connaissance » du bulletin reste distincte de la colonne « récitation ».

## 3. Base de données

`drizzle/0007_v5_tajweed_quizzes.sql` — 5 tables additives
(`tajweed_quiz_items`, `tajweed_quizzes`, `tajweed_quiz_items_link`,
`tajweed_quiz_assignments`, `aq_quiz_attempts`), 8 contraintes de domaine,
script « down » exact. Aucune table existante altérée.

## 4. Recette

| Contrôle | Résultat |
| --- | --- |
| Installation simulée (état client après V5-6.1) | **9/9, EXIT=0** |
| Deuxième passage sur une base déjà installée | « Installation déjà à jour », EXIT=0 |
| Tables questionnaires | 5 · colonnes clés 15 · contraintes 8 |
| `tsc --noEmit` | OK |
| `vitest run` | **205 réussis, 1 ignoré** (206) |
| Dont lot 4.1 / 4.2 | 13 + 7 unitaires, 14 d'intégration |

## 5. Écrans (lot 4.2) et plateformes

- **Ahl Al-Quran** : `/ahl-alquran/tajweed` (banque, publication, questionnaires
  imposés, corrections) et `/ahl-alquran/tajweed/[id]` (passation), entrée dans le
  menu. Un élève n'ouvre que ce qui lui a été imposé, et ne reçoit jamais les
  bonnes réponses.
- **Otrojah** : `/admin/quran-games` (file de vérification des 60 questions
  enfant générées), accessible depuis `/admin/overview`. Elles restent invisibles
  des enfants tant qu'elles ne sont pas vérifiées.

## 6. Ce qui reste ouvert

1. ~~Interface des questionnaires~~ — livrée au lot 4.2.
2. **`buildPractice` après deux échecs** sur un même item : décidé, pas codé.
3. **Validation humaine de la banque** : les 140 items sont en `draft`. Aucun
   n'est visible d'un élève tant qu'un enseignant ne l'a pas proposé et que la
   direction ne l'a pas publié.

Détail : `docs/V5-6-2-MIM-ET-QUESTIONNAIRES.md` et
`docs/V5-7-LOT-4-CADRAGE-QUESTIONNAIRES.md`.
