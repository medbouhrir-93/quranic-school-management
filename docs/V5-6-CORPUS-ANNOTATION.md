# V5-6 — Corpus d'annotation de la récitation

**But** : disposer d'enregistrements dont un enseignant a dit ce qu'il a
réellement entendu, pour mesurer le moteur au lieu de l'affirmer.

Sans ce corpus, aucune comparaison avant/après n'est publiable. Le moteur est
livré et mesuré sur des cas témoins ; **sa précision réelle sur des élèves
d'Otrojah et des adultes d'Ahl Al-Quran reste à établir**.

---

## 1. Ce qu'on enregistre

| | Otrojah (enfants) | Ahl Al-Quran (adultes) |
| --- | --- | --- |
| Volume cible | 40 enregistrements | 40 enregistrements |
| Récitateurs | 10 à 12 élèves, niveaux mélangés | 8 à 10 adultes |
| Portions | Al-Fatiha, Al-Ikhlas, Al-Falaq, An-Nas, puis 3–5 versets de la sourate en cours | Sourates de mémorisation en cours, 5 versets |
| Durée | 20 à 60 s | 30 à 120 s |

**Autorisation** : pour les mineurs, l'accord écrit du responsable est
obligatoire avant tout enregistrement, et le corpus reste **hors ligne**
(dossier local de l'école). Aucun envoi vers un service externe. C'est la raison
d'être de `QURAN_ASSESSMENT_ALLOW_EXTERNAL_AUDIO=false` par défaut.

**Anonymisation** : le fichier ne contient **aucun nom d'élève**. L'identifiant
est un code (`otrojah-A-07`) dont la correspondance est tenue par la direction,
dans un fichier séparé jamais copié dans le dépôt.

---

## 2. Comment on annotait

Pour chaque enregistrement, l'enseignant écoute avec le mushaf sous les yeux et
note **uniquement ce qu'il a entendu**, en trois passes :

1. **Les mots** : manquant, répété, substitué, ajouté — avec la position (verset,
   mot). Une hésitation corrigée immédiatement par l'élève n'est **pas** annotée :
   le moteur doit apprendre à ne pas la signaler.
2. **Les règles** : madd trop court/allongé, ghunnah absente, qalqalah absente.
   Une seule annotation par règle et par verset, pas une par lettre.
3. **Le waqf** : si l'élève s'arrête à un endroit licite (waqf) et reprend
   (wasl), ce n'est **pas** une faute. On l'indique avec `"notes"` pour que le
   benchmark ne compte pas ces cas comme des faux négatifs.

Deux enseignants annotent 10 enregistrements en commun. En dessous de 80 %
d'accord sur ces 10, le protocole est revu avant de continuer : un corpus
incohérent mesure le désaccord des correcteurs, pas le moteur.

---

## 3. Format du fichier — `docs/benchmarks/corpus/recitation-gold.jsonl`

Une ligne JSON par enregistrement. Les lignes commençant par `//` sont ignorées.

```json
{
  "id": "otrojah-A-07",
  "school": "otrojah",
  "segment": "child",
  "engine": "browser-speech",
  "ayahs": [{ "number": 1, "arabic": "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ" }],
  "transcript": "بسم الله الرحمن الرحيم",
  "durationSec": 34,
  "annotator": "enseignant-otrojah-1",
  "notes": "waqf sur الرحيم, reprise correcte",
  "gold": [
    { "kind": "missing_word", "ayahNumber": 1, "word": "ٱلرَّحْمَٰنِ" }
  ]
}
```

Champs :

| Champ | Obligatoire | Remarque |
| --- | --- | --- |
| `id` | oui | code anonyme, unique |
| `school` | non | `otrojah` (défaut) ou `ahl-alquran` |
| `segment` | non | `child` (défaut) ou `adult` |
| `engine` | non | `browser-speech` (défaut), `tajweedformer`, `manual-transcript` |
| `ayahs` | oui | **texte uthmani exact** de la portion (copié depuis le Studio) |
| `transcript` | oui | ce que le moteur a réellement reçu pour cet enregistrement |
| `gold` | oui | `[]` si l'enseignant n'a rien entendu — ces cas mesurent les faux positifs |
| `gold[].kind` | oui | `missing_word`, `repeated_word`, `substituted_word`, `extra_word`, `verse_order`, `letter_substitution`, `tashkeel`, `madd`, `ghunnah`, `qalqalah` |
| `gold[].word` | recommandé | mot attendu, pour rattacher le constat au bon endroit |
| `notes` | non | contexte humain (waqf, hésitation, bruit) |

**Le `transcript` doit être celui de l'enregistrement**, pas une transcription
corrigée à la main : sinon on mesure la qualité de la correction, pas le moteur.

---

## 4. Mesure

```powershell
npx vitest run tests/benchmark/assessment-benchmark.test.ts
```

Sorties : `docs/benchmarks/benchmark-report.json` et `benchmark-report.md`.

Interprétation :

- **Précision** = part des constats du moteur qu'un enseignant reconnaît. C'est
  la mesure la plus importante : un faux positif décourage un enfant.
- **Rappel** = part des erreurs de l'enseignant que le moteur retrouve.
- **Faux positifs sur un enregistrement parfait** : la cible est **zéro**. Le
  banc les compte séparément (`exemple-01-parfait` dans les cas témoins).

Garde-fou automatique à partir de 20 enregistrements : le test échoue si la
précision passe sous 85 % ou le rappel sous 65 %.

---

## 5. Jalon suivant (non lancé)

Une fois 40 + 40 enregistrements annotés :

1. lancer le benchmark sur le moteur actuel → **état de référence** ;
2. archiver `benchmark-report.json` avec `engineVersion` (`5.6.0`) ;
3. ne proposer un service Python (`quran-transcript`) que si le gain dépasse le
   coût d'exploitation d'un service supplémentaire sur le poste de l'école ;
4. rejouer le benchmark sur le **même corpus** après chaque évolution : c'est la
   seule façon d'affirmer qu'une version est meilleure qu'une autre.
