# V5-6.46 — La récitation porte sur un passage

**Livré le 1er décembre 2026.** Une migration additive (0020), aucune donnée
touchée.

Deux demandes, un même sujet : dans Otrojah, on ne récite pas « une ayah », on
récite **un passage**.

---

## 1. L'onglet de Tajweed quitte Otrojah

L'onglet **« وضع التسميع » (TajweedFormer)** n'existe plus dans l'écran Coran
d'Otrojah. Les quatre autres restent, dans l'ordre :

| Onglet | Arabe | Ce qu'il fait |
| --- | --- | --- |
| Read & listen | اقرأ واستمع | texte du mushaf, traduction, écoute |
| Recitation checker | مدقق التلاوة | micro + comparaison mot à mot |
| Continue the Ayah | أكمل الآية | rappel actif |
| My recordings | تسجيلاتي | l'historique de l'élève |

L'écran s'ouvre désormais sur **Read & listen**. Le composant TajweedFormer
(`src/components/studio/recitation-studio.tsx`) **n'est pas supprimé** : il reste
utilisé par **Ahl Al-Quran**, où il a sa place. Seul son onglet Otrojah disparaît.

## 2. Choisir un passage : sourate entière, plusieurs ayahs, ou une

Une seule barre de sélection, en haut, dans **les deux** écrans concernés :

```
Passage   Du verset [2 ▾]  Au verset [4 ▾]  [ Sourate entière ]   3 versets
                                     [ ▶ Écouter le passage ]  [ 🎤 Réciter le passage ]
```

### اقرأ واستمع (Read & listen)

- Les ayahs du passage sont **surlignés** dans le texte : ce que l'élève écoute
  est exactement ce qu'il voit.
- « Écouter le passage » joue la sélection d'affilée ; « Sourate entière » remplit
  d'un coup l'intervalle (1 → dernier verset).
- Le lecteur de droite n'affiche plus « Ayah 3 » mais le libellé du passage
  (« Al-Ikhlas 2–4 », « Al-Ikhlas · la sourate entière »).

### مدقق التلاوة (Recitation checker)

- La carte de référence affiche **tous** les versets du passage (défilement quand
  c'est la sourate entière).
- La comparaison mot à mot porte sur **le texte concaténé du passage** : réciter
  trois ayahs d'affilée est jugé sur les trois, pas sur la première.
- L'enregistrement enregistre l'étendue réellement récitée.

## 3. Ce que la base doit savoir : migration 0020

`recordings` ne connaissait qu'une ayah. Une ligne doit maintenant dire **où le
passage finit** :

```sql
ALTER TABLE recordings ADD COLUMN IF NOT EXISTS to_ayah integer;
UPDATE recordings SET to_ayah = ayah WHERE to_ayah IS NULL;   -- l'existant = 1 ayah
ALTER TABLE recordings ADD CONSTRAINT recordings_passage_order
  CHECK (to_ayah IS NULL OR to_ayah >= ayah);
```

- **Additive** et rejouable ; aucune ligne supprimée, aucune colonne retirée.
- Les enregistrements déjà présents reçoivent leur propre fin : ils restent
  lisibles comme « une seule ayah ».
- Le `down.sql` **refuse** de s'exécuter si une récitation couvre réellement
  plusieurs ayahs — cette information ne se reconstitue pas.

## 4. La règle, écrite une seule fois

`src/lib/quran-passage.ts` borne et ordonne un passage, et en donne le texte, le
libellé et la longueur. L'interface et l'API l'utilisent **toutes les deux**, donc
elles ne peuvent pas diverger :

| Situation | Résultat |
| --- | --- |
| intervalle donné à l'envers (7 → 3) | remis dans l'ordre (3 → 7) |
| bornes hors sourate (0, 999) | ramenées dans la sourate |
| sourate inconnue (200, 999) | **refusée** (400 côté API), pas remplacée par Al-Fatihah |
| aucune fin envoyée | une seule ayah — les anciens appels ne changent pas |

## 5. Vérifications

| Étape | Résultat |
| --- | --- |
| Dépôt complet | **803 tests passés / 1 ignoré** (61 fichiers) |
| `tests/unit/quran-passage.test.ts` | **8 tests** — bornes, ordre, texte, libellés |
| `tests/integration/quran-recording-passage.test.ts` | **6 tests** — étendue écrite en base, référence = passage entier, appels sans `toAyah` inchangés, refus 400, garde-fou SQL |
| `tsc --noEmit` / `eslint` / `next build` | 0 erreur / 0 problème / build OK |

## 6. Fichiers

| Fichier | Rôle |
| --- | --- |
| `src/components/views/quran-studio.tsx` | onglet Tajweed retiré ; barre de passage dans les deux écrans |
| `src/lib/quran-passage.ts` | borner, ordonner, textes et libellés d'un passage |
| `src/app/api/recordings/route.ts` | accepte `toAyah`, compare au passage entier |
| `drizzle/0020_v5_recording_passage.sql` (+ `.down.sql`) | colonne `to_ayah`, contrainte d'ordre |
| `src/db/schema.ts`, `src/lib/types.ts` | `toAyah` exposé |
| `src/i18n/dict/domain-b.ts` | libellés fr / ar de la sélection |
