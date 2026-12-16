# Lot 4 — Questionnaires de Tajwid pour adultes (Ahl Al-Quran) — note de cadrage

**Statut : proposition. Aucun code écrit, aucune table créée, aucune migration préparée.**
Ce document existe pour que tu tranches le périmètre avant qu'on engage une ligne
de code. Ahl Al-Quran est concerné ; Otrojah n'est pas modifié.

---

## 1. Ce qui existe déjà (et qu'il serait fautif de dupliquer)

| Élément | État réel | Conséquence pour le lot 4 |
| --- | --- | --- |
| `src/lib/qg-curriculum.ts` — `SEED_QUESTIONS` | **34 questions** vérifiées, FR/EN/AR, avec texte coranique, référence sourate/verset, options et explication. Toutes étiquetées `ageGroup` **6-18 ans** | **C'est la banque existante.** On l'étend, on ne crée pas une deuxième banque |
| Jeux du Coran (22 jeux, XP, avatars, cité) | Interface **enfants**, exposée côté Otrojah | On n'y touche pas. Un adulte d'Ahl Al-Quran ne passe pas par des jeux |
| `aq_evaluations`, `aq_tasks`, `aq_progress` | Évaluations qualitatives, devoirs, progression Hifz — par Halaqa | Le questionnaire est un **objet différent** : il mesure une règle, pas une mémorisation |
| Tables de questionnaire / tentative | **Inexistantes** | À créer, en additif pur |
| Moteur V5-6 (`collectTajweedTargets`) | Calcule sur le texte les règles attendues (madd, ghunnah, qalqalah) avec position exacte | **Le levier du lot** : il permet de générer des questions justes, référencées, sans les écrire à la main |

## 2. Décision de conception : un seul moteur de contenu

Le lot 4 ne crée pas de moteur de questions parallèle. Il **étend** :

- `SEED_QUESTIONS` gagne un axe `segment: "child" | "adult"` (défaut `child` pour ne rien casser) ;
- les questions adultes sont **produites** à partir de `collectTajweedTargets` sur les passages du programme adulte, puis **validées par un enseignant** avant publication ;
- les résultats alimentent `buildPractice` de V5-6 : une règle ratée deux fois devient un exercice ciblé, pas une note.

**Échantillon réel déjà généré** (26 items, 6 sourates) :
`docs/lot4/banque-questions-adultes.exemple.json`.
Il n'est pas publié : chaque item porte `status: "a_valider_enseignant"` et
`evidence: "expected_only"` — la règle est calculée sur le texte, la prononciation
de l'élève n'est pas mesurée.

Exemple d'item produit :

```json
{
  "promptFr": "Quel est le ghunnah applicable sur ن dans « وَمِنْ » (Al-Falaq, v. 3) ?",
  "options": { "correctIndex": 1, "values": ["ghunnah renforcée (2)", "ghunnah dissimulée (ikhfa)", "ghunnah assimilée (idgham)", "ghunnah convertie (iqlab)"] },
  "explanationFr": "ghunnah — ghunnah dissimulée (ikhfa), tenue de 2 temps. Référence : Al-Falaq 3, mot 1.",
  "evidence": "expected_only",
  "status": "a_valider_enseignant"
}
```

## 3. Formats de question proposés (registre adulte)

| Format | Ce qu'il mesure | Correction | Volume initial |
| --- | --- | --- | --- |
| **Identifier la variante** (madd 2/4/6, qalqalah sughra/kubra, ghunnah ikhfa/idgham/iqlab) | connaissance de la règle sur un mot réel | automatique | généré, 80 items |
| **Mesurer** (combien de temps tenir) | précision du madd | automatique | généré, 20 items |
| **Écouter et nommer** (audio Al-Husary du verset) | oreille | automatique | rédigé, 20 items |
| **Trouver l'erreur** (graphie fautive volontaire) | diagnostic | automatique | rédigé, 15 items |
| **Justifier** (réponse courte) | raisonnement | **enseignant**, jamais l'IA | 5 items pilotes |

Total cible du premier jet : **140 items**, dont 100 générés et 40 rédigés.
Un questionnaire = 10 à 15 items tirés par règle, jamais deux fois le même mot
dans une même session.

## 4. Modèle de données (additif, migration `0007`)

Quatre tables, préfixe `tajweed_`, colonne `school` dès le départ pour rester
utilisable par Otrojah plus tard sans rien migrer :

| Table | Rôle | Colonnes clés |
| --- | --- | --- |
| `tajweed_quiz_items` | la banque (générée + rédigée) | `school`, `segment`, `topic_slug`, `rule`, `variant`, `prompt` jsonb FR/EN/AR, `options` jsonb, `correct_index`, `explanation` jsonb, `quranic_word`, `surah`, `ayah`, `evidence`, `status` (`draft`/`approved`/`archived`), `approved_by` |
| `tajweed_quizzes` | un questionnaire = une sélection d'items | `school`, `title`, `segment`, `created_by`, `status`, `rule_filter` jsonb |
| `tajweed_quiz_items_link` | items d'un questionnaire, dans l'ordre | `quiz_id`, `item_id`, `position` |
| `aq_quiz_attempts` | une passation (identité `aq_users`) | `quiz_id`, `student_id`, `halaqa_id`, `answers` jsonb, `score`, `answers_count`, `started_at`, `submitted_at`, `reviewed_by`, `reviewed_at`, `teacher_note` |

Contraintes : `status` et `segment` en `CHECK`, unicité `(quiz_id, item_id)`,
index sur `(aq_quiz_attempts.student_id, submitted_at)`. Annulation = suppression
des 4 tables, rien d'autre. Pas de FK vers `teacher_*` ni vers les tables Studio.

**Isolation** : un adulte ne voit que ses passations ; un enseignant voit celles
des élèves de ses Halaqas (`aq_halaqa_teachers` + `aq_enrollments`, mêmes règles
que le Studio) ; la direction voit tout et seule peut publier des items.

## 5. Trois écrans, aucun autre

1. **Adulte** — « Questionnaire de la semaine » : 10-15 items, audio Al-Husary
   du verset (`ar.husary`, CDN existant), correction immédiate item par item avec
   l'explication, et à la fin les 2 règles à retravailler.
2. **Enseignant** — « Banque & validation » : liste des items `draft`, aperçu
   rendu, bouton **Publier / Corriger / Archiver**, et assignation d'un
   questionnaire à une Halaqa avec échéance. Les réponses courtes arrivent dans
   une file « à corriger ».
3. **Direction** — synthèse par Halaqa et par règle : taux de réussite, règles
   faibles, élèves à convoquer. Réutilise le style des dashboards existants.

## 6. Articulation avec V5-6 (pas de double notation)

- Un item de questionnaire **ne dit rien** de la prononciation de l'élève : il
  teste la connaissance. Il ne produit donc jamais de `Finding`.
- En revanche, un item raté deux fois sur la même règle alimente
  `buildPractice` dans le Studio : « reprends le madd muttasil, verset 2, 4 temps ».
- La note du questionnaire et l'évaluation de récitation restent **deux colonnes
  distinctes** dans le bulletin. Les mélanger rendrait les deux illisibles.

## 7. Garde-fous

- Aucun item n'est publié sans `approved_by` : une question fausse enseigne une règle fausse.
- Aucune réponse libre notée automatiquement (ni IA, ni score au hasard).
- Aucun envoi audio à l'extérieur : l'écoute utilise le CDN public Al-Husary déjà
  utilisé par le Studio. Les voix des élèves ne sortent pas.
- Feature flag `QURAN_QUIZ_ENABLED` (défaut **off** tant que la banque n'est pas
  validée) : si on coupe, le dashboard Ahl Al-Quran reste identique à aujourd'hui.
- Rollback : `0007_*.down.sql` supprime les 4 tables ; aucune donnée existante
  n'est touchée (aucune colonne ajoutée ailleurs).

## 8. Plan de livraison proposé

| Étape | Contenu | Effort | Livrable |
| --- | --- | --- | --- |
| **4.0** | Ce cadrage + validation du périmètre par toi | — | ce document |
| **4.1** | Migration `0007` + banque (`SEED_QUESTIONS` étendu + 100 items générés) + validation enseignant côté API | ~1 lot | SQL + code + tests |
| **4.2** | Écran adulte (passation + correction immédiate) | ~1 lot | UI + tests |
| **4.3** | Écran enseignant (validation, assignation, file de correction) + synthèse direction | ~1 lot | UI + tests |
| **4.4** | Lien avec `buildPractice` et bulletin (2 colonnes distinctes) | ~1 lot | code + tests |

Chaque étape reste installable seule, avec son installeur `py -3`, sa sauvegarde,
son `RAPPORT-EXECUTION.md` et son `down.sql`. Tests prévus : isolation des deux
écoles, refus d'un élève de publier, idempotence des migrations, non-régression
des jeux enfants (inchangés).

## 9. Prérequis : une correction à passer avant la 4.1

En générant l'échantillon, j'ai trouvé **deux erreurs de règle dans le moteur V5-6
déjà installé**, corrigées localement mais **pas encore livrées** :

1. **Mîm sâkina** : le moteur appliquait à `مْ` les règles du `نْ`. Il annonçait donc
   une ghunnah sur « ٱلْحَمْدُ » (izhâr shafawî : aucune nasalisation) — une règle
   inexistante, répétée sur des dizaines de mots fréquents. Corrigé : `مْ` + `ب` =
   ikhfa shafawî, `مْ` + `م` = idghâm shafawî, sinon **rien**.
2. **Test erroné depuis V5-2** : un test affirmait que « مِن شَرِّ » n'est pas un
   ikhfa. `ش` fait partie des **quinze lettres d'ikhfâ** ; le test ne passait que
   parce que le `ن` sans soukoun n'était jamais examiné. Corrigé, avec de vrais
   exemples d'izhâr (`مِنْ عِلْمٍ`).

Suite complète après correction : **168 réussis, 1 ignoré**, `tsc` propre.
Cette correction doit partir dans un installeur **V5-6.2** avant la 4.1, sinon la
banque de questions serait générée à partir de règles fausses.

## 10. Ce que je ne propose pas

- Pas de gamification adulte (XP, classements) : hors registre, et cela créerait
  une pression inutile sur des apprenants adultes.
- Pas de note automatique d'une récitation par questionnaire : c'est le rôle du
  Studio et de V5-6, avec preuve acoustique.
- Pas de modification des jeux ni du parcours enfant Otrojah.
- Pas de nouvelle dépendance, pas de service externe, pas de bibliothèque de quiz.

## 11. Décisions à trancher

1. **Périmètre** : on part sur les 5 formats, ou seulement « identifier la variante »
   + « mesurer » pour la 4.1 (plus rapide, 100 % automatique) ?
2. **Publieur** : qui valide les items — direction seule, ou enseignants avec
   approbation de la direction ?
3. **Cadence** : questionnaire hebdomadaire imposé par l'enseignant, ou libre-service
   pour l'adulte ?
4. **Bulletin** : tu confirmes deux colonnes distinctes (connaissance / récitation) ?
5. **Volume initial** : 140 items, ou on démarre à 60 pour eprouver le parcours ?
