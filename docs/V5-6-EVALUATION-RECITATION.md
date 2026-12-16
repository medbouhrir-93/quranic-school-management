# V5-6 — Évaluation de la récitation (Quran Studio)

**Lot additif. Aucune refonte, aucune dépendance nouvelle, aucune table existante modifiée.**
Version du moteur : `5.6.0` · Tables ajoutées : 2 · Tests ajoutés : 34 · Dépendances ajoutées : **0**.

Ce document couvre les 10 livrables demandés. Il est écrit pour être lu par
l'enseignant, l'administrateur de l'école et le développeur.

---

## Livrable 1 — Audit des dépôts (existe / manque / fiable ?)

Chaque dépôt a été lu sur sa page réelle (README **et** arborescence **et**
historique de commits), pas seulement sur sa promesse.

| Dépôt | Ce qu'il fait vraiment | État réel | Verdict |
| --- | --- | --- | --- |
| `obadx/quran-transcript` (PyPI 0.7.0) | Phonétisation du texte uthmani, taxonomie d'erreurs (`explain_error`), recherche phonétique, mapping position-par-position | 430 commits, actif, API documentée, **aucune capacité audio** | **Accepté comme moteur linguistique texte** |
| `IemProg/itqan` | App Flutter « MVP », scoring **aléatoire 70-95** (commit explicite), modèles PyTorch retirés du dépôt | 12 commits, dernier il y a 9 mois, licence non vérifiée | **Rejeté** |
| `usmana0820/Quran-Recitation-Audio-Classification` | Un seul notebook, pas de licence, pas de jeu de données, pas de pipeline | Non reproductible | **Rejeté** |

**Ce qui manque partout** : un corpus d'enregistrements annotés par des
enseignants. Sans lui, aucun chiffre « avant/après » n'a de valeur. C'est le seul
chantier bloquant restant, et il est humain (voir Livrable 8 et
`docs/V5-6-CORPUS-ANNOTATION.md`).

---

## Livrable 2 — Comparaison avec l'existant du Studio

| Besoin | Existant (`src/lib/tajweedformer/*`, `src/lib/recitation.ts`) | Apport V5-6 |
| --- | --- | --- |
| Comparer transcript ↔ texte | oui, mot à mot, avec `status: ok/review/error` | conservé tel quel |
| Distinguer preuve et hypothèse | non (tout était « observation IA ») | **chaque constat porte `evidence` + `verdict`** |
| Rules de tajwid | indicateurs agrégés par règle (madd/ghunnah/qalqalah) | **cibles par lettre** (`mora` attendu) + libellés FR/EN/AR |
| Madd 2/4/6 | non distingué | `tabeei` / `muttasil`, `munfasil` / `lazim` |
| Qalqalah sughra/kubra | non distingué | distingué, kubra prioritaire en fin de verset |
| Ghunnah mushaddadah / ikhfa / idgham / iqlab | non distingué | distingué |
| Ordre des versets | non détecté | détecté, sans faux positif sur un refrain répété |
| Décision de l'enseignant | `teacherOverrides` par index de mot | **table dédiée, décision par constat, auditée** |
| Deux écoles | code dupliqué côté UI | **un seul moteur**, `segment: child/adult` ne change que la tonalité et la dose |

Le moteur existant **n'est pas remplacé** : le panneau V5-6 s'affiche à côté,
lit le take déjà enregistré et ajoute une seconde lecture. Si le drapeau est
désactivé, il ne s'affiche pas et le Studio reste identique à aujourd'hui.

---

## Livrable 3 — Ce qui est accepté, ce qui est rejeté

**Accepté**
- La **taxonomie** de `quran-transcript` (normal / tajweed / tashkeel × insert /
  replace / delete) : elle est reprise comme vocabulaire interne, en TypeScript,
  sans installer le paquet.
- La **phonétisation** telle que décrite par `quran_phonetizer` : portée en
  TypeScript minimal (sépare lettres et harakât, silence du lâm de l'article
  devant une lettre solaire, madd 2/4/6, ghunnah, qalqalah).
- L'**idée de mapping position ↔ phonème** : utile pour le futur service Python,
  pas nécessaire aujourd'hui.

**Rejeté**
- Exécuter `quran-transcript` comme dépendance serveur : il exige **Python 3.15**
  (workflow du dépôt), ce qui est incompatible avec les postes clients actuels.
  Il reste candidat à un **service Python isolé**, uniquement si un benchmark
  montre un gain mesurable (voir Livrable 8).
- `itqan` : score aléatoire, modèles absents du dépôt ⇒ **ne pas s'appuyer dessus**.
- Classification audio : un notebook sans licence ni données ⇒ **rien à intégrer**.
- Envoyer l'audio à un service externe par défaut : **interdit** sans
  `QURAN_ASSESSMENT_ALLOW_EXTERNAL_AUDIO=true`, car des mineurs sont enregistrés.

---

## Livrable 4 — Architecture

```
src/lib/recitation-assessment/      ← moteur pur, testable, sans I/O
  types.ts        contrat Finding / Evidence / Verdict / RecitationAssessment
  flags.ts        drapeaux d'environnement, défauts conservateurs
  phonetics.ts    phonétisation uthmani (portage TS)
  rules.ts        cibles de tajwid par lettre (madd, ghunnah, qalqalah)
  align.ts        alignement LCS, substitution, ordre des versets
  pedagogy.ts     exercices, tonalité enfant/adulte, limites honnêtes
  engine.ts       pipeline complet + règle de verdict
  index.ts        surface publique

src/app/api/studio/assessment/route.ts
  POST      → recalcule et persiste l'évaluation d'un take
  GET       → lit l'évaluation enregistrée (+ droits de relecture)
  PATCH     → décision de l'enseignant sur un constat (auditée)

src/components/studio/assessment-panel.tsx
  bloc « À écouter »  (attentes du texte) — distinct
  bloc « À revoir »   (constats + preuve + confiance)
  exercices proposés, limites déclarées, décision enseignant
```

**Règle centrale** : `decideVerdict(evidence, confidence, seuil)` ne renvoie
`confirmed` que pour une preuve **acoustique** au-dessus du seuil. Une preuve
`transcript` ou `phonetic` reste **toujours** `review` ⇒ « nécessite relecture
enseignant ». Le texte ne condamne jamais un élève.

**Une seule base, deux écoles** : `studio_assessments.school` vaut
`otrojah` ou `ahl-alquran`. Le moteur est partagé ; seuls la tonalité des
exercices et le nom du segment (`child` / `adult`) changent.

---

## Livrable 5 — Implémentation

- `assessRecitation({ school, ayahs, transcript, engine, durationSec, segment, flags })`
  → `RecitationAssessment { findings, tajweedTargets, metrics, practice, limits }`.
- `metrics` : `expectedWords, matchedWords, wordErrorRate, letterErrorRate,
  coverage, confidenceAvg, confirmed, needsReview, tajweedTargets`.
- Le texte de référence vient **toujours** du mushaf embarqué
  (`src/lib/quran.ts`), jamais du client : impossible de faire valider une
  référence fausse.
- Recalculer une évaluation **remplace** les constats mais **conserve les
  décisions déjà prises** par l'enseignant (même constat, même position).
- Pas de double comptage : un mot entièrement substitué ne produit pas en plus
  une erreur de lettre ; un mot déplacé par une erreur d'ordre n'est ni
  « manquant » ni « ajouté ».

---

## Livrable 6 — Migrations et dépendances

Migration `drizzle/0005_v5_studio_assessment.sql` :

| Table | Rôle | Colonnes clés |
| --- | --- | --- |
| `studio_assessments` | une ligne par take | `school`, `take_id` (unique ensemble), `student_user_id`, `engine_version`, `flags`, `metrics`, `payload`, `status` |
| `studio_assessment_findings` | une ligne par constat | `kind`, `rule`, `evidence`, `confidence` (0-100), `verdict`, `decision`, `decided_by` |

- `CREATE TABLE IF NOT EXISTS` + contraintes ajoutées seulement si absentes ⇒
  **rejouable** sans erreur sur une base déjà migrée.
- 6 contraintes `CHECK` : école, segment, statut, preuve, décision, bornes de confiance.
- **Aucune colonne ajoutée** à `ot_studio_takes` / `aq_studio_takes`.
- Annulation : `drizzle/0005_v5_studio_assessment.down.sql` supprime **uniquement**
  ces deux tables, ne touche ni les takes ni les analyses existantes.
- Vérifié : base héritée 65 tables → 67 → retour à 65 après annulation.

**Dépendances** : zéro paquet npm, zéro paquet Python, zéro service externe.
Le moteur est du TypeScript pur, exécuté côté serveur dans la route API.

---

## Livrable 7 — Tests

| Suite | Contenu | Résultat |
| --- | --- | --- |
| `tests/unit/recitation-assessment.test.ts` | 25 tests : récitation parfaite sans constat, mot manquant/répété/substitué/ajouté, ordre des versets, tashkeel seul, madd/ghunnah/qalqalah, silence du lâm solaire, dosage enfant/adulte, double comptage | 25/25 |
| `tests/integration/studio-assessment.test.ts` | 9 tests : calcul et persistance, idempotence + conservation des décisions, refus d'un take d'autrui, drapeau coupé, lecture vide, non-fuite entre élèves, refus d'un élève de juger, passage en `reviewed`, isolation Ahl Al-Quran | 9/9 |
| `tests/benchmark/assessment-benchmark.test.ts` | banc d'essai sur corpus annoté (précision, rappel, F1, latence p50/p95) | **ignoré** tant qu'aucun corpus enseignant n'existe |
| Suite complète du projet | 13 fichiers | **163 réussis, 1 ignoré** (le benchmark), aucune régression |

`npx tsc --noEmit` : propre. `npm run build` : propre, route
`/api/studio/assessment` enregistrée.

---

## Livrable 8 — Benchmark avant/après (protocole, et pourquoi pas de chiffre)

**Aucun chiffre avant/après n'est publié aujourd'hui, volontairement.** Il
n'existe aucun corpus d'enregistrements annotés par un enseignant : produire un
pourcentage sur des données inventées serait un mensonge documenté.

Ce qui existe déjà et tourne :

```powershell
# 1) placer le corpus annoté (voir docs/V5-6-CORPUS-ANNOTATION.md)
docs/benchmarks/corpus/recitation-gold.jsonl

# 2) mesurer
npx vitest run tests/benchmark/assessment-benchmark.test.ts
# → docs/benchmarks/benchmark-report.json + benchmark-report.md
```

Le rapport donne précision, rappel, F1, faux positifs, faux négatifs, latence
p50/p95 et le détail par enregistrement. À partir de 20 enregistrements, le test
échoue si la précision tombe sous 85 % ou le rappel sous 65 % : c'est un garde-fou
de version, pas une décoration.

**Vérification du banc lui-même** : exécuté sur
`tests/fixtures/recitation-gold.example.jsonl` (6 cas **synthétiques**, écrits
pour valider l'outil) → 100 % de précision et de rappel, latence médiane 0,6 ms,
p95 2,6 ms. **Ces chiffres ne mesurent pas le moteur** : ils prouvent seulement
que la chaîne de mesure fonctionne et que les six cas témoins passent.

**Comparaison ancien/nouveau** : l'« ancien » moteur est
`analyzeStudioRecitation` (inchangé, toujours utilisé par le Studio). Le
benchmark V5-6 mesure le nouveau. La comparaison directe se fera sur **les mêmes
enregistrements**, en gardant les deux sorties côte à côte, dès que le corpus
existera.

---

## Livrable 9 — Installation et rollback

**Installation (Windows)**

```powershell
py -3 "C:\Projects\Quranic-School-Archives\install_v5_6.py" `
  --project "C:\Projects\Quranic-School-Management" `
  --pg-bin "C:\Program Files\PostgreSQL\17\bin"
```

Le script : sauvegarde la base **et** les fichiers avant toute écriture,
applique `0005` en transaction, vérifie en lecture seule (16 colonnes, 19
colonnes, 3 index, 6 contraintes, takes intacts), lance `tsc`, `eslint`,
`next build`, `vitest`, puis écrit `RAPPORT-EXECUTION.md`. En cas d'échec il
restaure les fichiers et, sauf `--keep-schema-on-failure`, annule la migration.
`.env.local` n'est jamais modifié. `--dry-run` analyse sans rien changer.

**Rollback sans installateur**

```powershell
psql -U postgres -d quranic_school -v ON_ERROR_STOP=1 -f drizzle/0005_v5_studio_assessment.down.sql
```

**Rollback instantané, sans SQL** — les drapeaux, dans `.env.local` du serveur
(à faire côté client, jamais dans le dépôt) :

| Variable | Défaut | Effet |
| --- | --- | --- |
| `QURAN_ASSESSMENT_ENABLED` | `true` | `false` ⇒ le panneau ne s'affiche plus, la route répond `{enabled:false}`, **le Studio fonctionne exactement comme avant** |
| `QURAN_ASSESSMENT_ACOUSTIC` | `off` | `tajweedformer` utilise les indicateurs existants comme preuve acoustique |
| `QURAN_ASSESSMENT_SERVICE_URL` | vide | futur service Python isolé |
| `QURAN_ASSESSMENT_ALLOW_EXTERNAL_AUDIO` | `false` | **garde-fou mineurs** : envoi audio externe interdit par défaut |
| `QURAN_ASSESSMENT_CONFIDENCE` | `0.8` | seuil de condamnation (0,5 – 0,99) |
| `QURAN_ASSESSMENT_MAX_WORDS` | `400` | borne de charge par requête |

**Dégradé gracieux** : si le calcul échoue, la route renvoie une erreur claire et
le panneau affiche « L'évaluation n'a pas pu être calculée. L'enregistrement reste
disponible. » — enregistrement, lecture, envoi à l'enseignant et historique
continuent de fonctionner.

---

## Livrable 10 — Limites (ce que le moteur ne fait pas)

1. **Il ne comprend pas l'audio par lui-même.** Il travaille sur un transcript
   produit par le navigateur (`browser-speech`) ou par Tajweedformer. Une erreur
   d'ASR est présentée comme « à revoir », jamais comme une faute.
2. **Madd, ghunnah et qalqalah sont des attentes, pas des constats.** Sans tête
   acoustique, ils alimentent « À écouter » et les exercices. Ils ne deviennent
   des constats que si `QURAN_ASSESSMENT_ACOUSTIC` fournit une mesure.
3. **Durées non mesurées.** Les positions (`startMs`/`endMs`) proviennent des
   timings estimés du Studio, pas d'un alignement forcé ; l'interface le dit.
4. **Hafs uniquement**, avec les variantes de waqf/wasl courantes. Les autres
   riwāyāt ne sont pas modélisées.
5. **Pas de jugement de beauté de la voix**, pas de score global « /100 » : une
   note chiffrée unique masquerait la seule information utile, à savoir *où*.
6. **Pas de sourate mémorisée hors mushaf embarqué** : la référence textuelle
   vient de `src/lib/quran.ts`.
7. **Aucune validation par un enseignant pour l'instant** : le corpus annoté est
   le prochain jalon, et c'est lui qui autorisera — ou non — à parler de précision.

---

## Ce que voit l'enseignant, concrètement

- **À écouter** : « madd muttasil · v.1 · 4 » avec la lettre attendue. C'est une
  consigne, pas un reproche.
- **À revoir** : « mot manquant · v.1 · mot 3 — ٱلرَّحْمَٰنِ » avec
  `preuve : transcription`, `confiance : 74 %`, badge **à relire**, et deux
  boutons ✔ / ✘ pour confirmer ou écarter. Toute décision est auditée
  (`studio.assessment.review`).
- **Exercices** : 2 à 3 consignes ciblées, formulées « Bravo… » pour les enfants
  d'Otrojah, neutres pour les adultes d'Ahl Al-Quran.
- **Limites** : un bloc dépliable, en clair, sur ce qui n'a pas été mesuré.
