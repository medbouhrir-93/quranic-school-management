# Rapport de fin — V5-6.77 « Traduction & sens de lecture » (EN / FR / AR)

**Date** : 3 décembre 2026 · **Portée** : portail d'administration générale, Otrojah,
Ahl Al-Quran · **Rôles** : tous · **Nature** : correction seule — aucun écran, onglet,
élément de navigation ou fonctionnalité ajouté.

---

## 1. Architecture de traduction existante (conservée, complétée)

| Élément | Rôle |
| --- | --- |
| `src/i18n/index.ts` | fusionne les dictionnaires, expose `tr()`, `interpolate()`, `pick()` |
| `src/i18n/locales.ts` | `en`/`fr`/`ar`, direction, formats, chiffres latins, cookie `noor_lang` |
| `src/i18n/provider.tsx` | langue à l'écran, persistance de la préférence, `lang`/`dir` sur le document |
| `src/i18n/server.ts` | langue du premier rendu côté serveur |
| `src/i18n/scoped.ts` | **nouveau** — `makeScoped()` : branche un dictionnaire d'école sur le moteur commun |
| `src/i18n/dict/*` | dictionnaires de domaine, clé = phrase anglaise |

Rien n'a été remplacé : les dictionnaires existants (`shell`, `auth`, `quran`,
`generated/nourania`, `generated/quran-games`, `domain-a…f`) gardent leur place et leur
format. Le lot **ajoute** ce qui manquait et **supprime** ce qui était en double.

## 2. Causes racines

1. **Deux conventions de clé** : phrase anglaise, ou identifiant (`studio.title`).
   Dans le second cas, l'anglais n'avait aucun texte et affichait la clé brute.
2. **Dictionnaires écrits après les écrans** : une clé oubliée ne provoque aucune
   erreur, elle s'affiche. Aucun test ne mesurait la couverture.
3. **Trois moteurs de traduction** (`tr`, `aqt`, `st`) et une quatrième pratique
   (phrases traduites dans l'appel `tr(en, fr, ar)`), donc quatre endroits où oublier.
4. **RTL traité écran par écran**, à la main, quand on y pensait.
5. **Écrans d'entrée jamais repris** : connexion et portail écrits avant le dictionnaire.
6. **Chaîne de style absente** : `@tailwindcss/postcss` installé, aucun `postcss.config`.
   Le navigateur ne recevait pas Tailwind ; aucun lot précédent ne l'avait vu, faute de
   recette visuelle.

## 3. Erreurs corrigées

| # | Erreur | Correction |
| --- | --- | --- |
| 1 | 434 clés appelées sans traduction (affichées en anglais dans une interface FR ou AR) | 434 entrées FR + AR ajoutées (`domain-g.ts`) |
| 2 | 134 clés-identifiants affichant leur propre nom en anglais | texte anglais fourni (`keyed-english.ts`), FR/AR conservés |
| 3 | 90 textes écrits en dur (52 dans les jeux, 12 sur connexion/portail) | extraits vers `domain-h.ts` / `domain-i.ts` et passés par `t()` |
| 4 | 184 phrases traduites dans l'appel (5 fichiers) | 143 phrases uniques entrées au dictionnaire, appels ramenés à `tr(lang, clé)` ; `pick()` pour les libellés venus des données |
| 5 | `aqt()` : dictionnaire de 220 clés + interpolation propres | 204 clés réellement propres à l'école dans `dict/aq.ts`, moteur commun ; 10 clés identiques supprimées, 8 réalignées sur le glossaire |
| 6 | `st()` : dictionnaire de 88 clés + moteur propre | 88 clés dans `dict/studio.ts`, moteur commun |
| 7 | 4 clés déclarées deux fois (`role.*`) + 36 doublons identiques | doublons supprimés, valeurs uniques conservées |
| 8 | `useI18nLite()` renvoyait « Transférer / Archiver » en français quelle que soit la langue | passe par le dictionnaire |
| 9 | `EmptyState`, `ResourceFormModal`, titres de questionnaires : libellés anglais en dur | passés par `t()` |
| 10 | 13 classes physiques, 47 icônes directionnelles non miroir | propriétés logiques + `rtl:rotate-180` |
| 11 | Latin `text-right` sur du texte coranique en RTL non justifié | conservé **volontairement** (bloc `dir="rtl" lang="ar"`), documenté comme exception |
| 12 | Aucun `postcss.config` → aucune classe CSS appliquée | `postcss.config.mjs` ajouté (le style des écrans s'applique enfin) |
| 13 | `Quran Studio` : deux libellés vides dans toutes les langues (`nr.game.live.blurb`, `nr.game.tutor.blurb`) | textes EN/FR/AR fournis |
| 14 | Audience des écoles (« Jeunes et non-arabophones ») écrite en français dans les données | clé du dictionnaire, traduite à l'affichage |
| 15 | Pagination, tri, tableaux : alignements physiques | `text-start` / `text-end` |

## 4. Clés et textes corrigés — chiffres

| Mesure | Avant | Après |
| --- | --- | --- |
| Clés déclarées | non mesurable (aucun outil) | **2 432** |
| Clés ajoutées par le lot | — | **760** (342 + 119 + 165 + 134) |
| Clés appelées par `t()` (hors dictionnaires) | 1 434 hors AQ | **1 883**, toutes couvertes |
| Clés appelées sans traduction | **434** | **0** |
| Clés-identifiants affichées brutes en anglais | **134** | **0** |
| Textes JSX en dur | **90** | **10** (marque « Quranic School Management », sigles CSV/PDF, nom du produit) |
| Classes physiques | **13** | **0** (2 exceptions coraniques documentées) |
| Icônes directionnelles non miroir | **47** | **0** |
| Doublons de clés | **40** repérés | **0** (29 retirés des dictionnaires de domaine) |

## 5. Dictionnaires consolidés

```
src/i18n/dict/
  shell.ts  auth.ts  quran.ts  generated/*        ← inchangés (existants)
  domain-a…f.ts                                   ← nettoyés (doublons retirés)
  domain-g.ts   342 clés nouvelles         [fr, ar]
  domain-h.ts   119 phrases d'écran        [fr, ar]
  domain-i.ts   165 textes en dur          [fr, ar]
  keyed-english.ts 134 textes anglais des clés-identifiants
  aq.ts         208 clés Ahl Al-Quran      [ar, fr, en]
  studio.ts      88 clés Studio            [ar, fr, en]
```
Deux dictionnaires d'école subsistent — c'est voulu : ce sont des **surcharges
d'identité** (`أهل القرآن` vs `أترجة`), pas des dictionnaires parallèles. Ils passent
par le **même** moteur, la **même** interpolation et les **mêmes** chiffres latins.

## 6. RTL réparé

- `lang` / `dir` posés sur le document (serveur puis client) : plus d'écran sans direction.
- Barre latérale, fil d'Ariane, pagination, tableaux, dialogues, onglets, accordéons,
  notifications : alignements et marges en propriétés logiques.
- Flèches « précédent / suivant », chevrons de sections, liens « ouvrir » : miroir.
- Ne sont pas miroir : chiffres, heures, montants, courriels, codes d'adhésion, numéros
  d'ayah (chiffres latins partout).
- Texte coranique : `dir="rtl" lang="ar"` conservé sur chaque bloc, y compris en
  interface FR/EN ; aucune retouche de graphie, de tashkeel ou de numérotation.
- Typographie arabe : police Naskh pour les titres, interlignage dédié
  (`html[lang="ar"] .font-display`), aucune lettre manquante constatée sur les captures.

## 7. Fichiers modifiés

**45 fichiers modifiés** — dont : `src/i18n/index.ts`, `src/i18n/dict/domain-b…f.ts`,
`src/i18n/dict/generated/nourania.ts`, `src/lib/ahl-alquran/i18n.ts`,
`src/lib/tajweedformer/i18n.ts`, `src/lib/platform/schools.ts`, `package.json`, et les
écrans : connexion, portail, dossier élève, suivi pédagogique, formulaire d'exercices,
historique d'enregistrements, gestion de l'école, finances, journal d'audit,
remplacements (+ calendrier), présence et heures des enseignants, Studio (récitation,
évaluation), Ahl Al-Quran (tableau de bord, questionnaires, console, programme), jeux du
Coran (arène, atelier/administration, monde et Hifz, questions en attente, arcade),
vues (tableau de bord, calendrier, famille, apprentissage, élèves, studio), `ui.tsx`.

**10 fichiers ajoutés** — `src/i18n/scoped.ts`, `src/i18n/dict/{domain-g,domain-h,domain-i,aq,studio,keyed-english}.ts`,
`scripts/check-i18n.mjs`, `scripts/capture-i18n.mjs`, `tests/unit/i18n-coverage.test.ts`,
`postcss.config.mjs`.

**Base de données : aucune migration.** Aucune donnée n'a changé de forme, de valeur ni de
devise : les formats d'affichage suivent la langue, les montants stockés ne bougent pas.

## 8. Modules et rôles couverts par les contrôles

- Contrôles **automatiques** (exécutés à chaque passage) : dictionnaire complet (3 langues
  × 2 432 clés), interpolation, clés-identifiants, doublons, texte en dur, classes
  physiques, codes de langue. Suite complète : **1 220 tests passés, 1 ignoré**, 95
  fichiers de test verts.
- Contrôles **visuels réels** (navigateur, `next start`, base PostgreSQL locale) :
  connexion, portail de choix d'école, tableau de bord d'administration, suivi
  pédagogique, dossier élève, tableau de bord Ahl Al-Quran, questionnaires de Tajwid,
  file de vérification des questions — chacun en EN, FR et AR, en 1280 px et (pour les
  deux écrans les plus denses) en 390 px. Voir `CAPTURES-I18N-6-77.html`.
- Rôles : les écrans capturés le sont avec le rôle **direction d'école** (administration
  complète). Les rôles enseignant, parent et élève partagent les mêmes dictionnaires et
  les mêmes composants ; leurs écrans ont été vérifiés par les tests et par la lecture du
  code, mais **n'ont pas tous été capturés** — voir limites.
- Les deux écoles : Otrojah (portail, dossier élève, suivi, jeux, questions de Tajwid) et
  Ahl Al-Quran (tableau de bord, questionnaires, console enseignante).

## 9. Résultats automatisés (sortie du lot)

```
$ npm run typecheck     → aucune erreur
$ npx eslint src tests  → 0 erreur, 0 avertissement
$ npm run i18n:check    → Clés déclarées : 2432 · Clés appelées : 1883
                          Texte JSX en dur : 10 · Classes physiques : 0
                          ✔ Aucun défaut bloquant
$ npm test              → Test Files 95 passed | 1 skipped
                          Tests 1220 passed | 1 skipped
$ npx next build        → compilé, 0 erreur (l'avertissement CSS a disparu)
$ python3 scripts/check_installer_payload.py install_v5_6_77.py
                        → [OK] V5-BATCH-6.77, 505 fichiers, payload fermé
```

Livrables : `install_v5_6_77.py` (505 fichiers, script 2 044 Kio), dossier public
`/home/user/quranic-school` (464 fichiers) et `QURANIC-SCHOOL-GITHUB.zip` (1,5 Mo),
`CAPTURES-I18N-6-77.html` (21 paires avant/après + 2 paires mobile).

## 10. Captures avant / après

`CAPTURES-I18N-6-77.html` — même compte, même base, deux serveurs (`6.76` et `6.77`),
sept écrans × trois langues, plus le tableau de bord en mobile FR et AR.
Les paires montrent, sur chaque écran : le français forcé qui devient arabe (connexion),
le français en dur qui devient trilingue (suivi pédagogique, dossier élève, Tajwid), et
les flèches qui se retournent (tableau de bord arabe).

## 11. Limites restantes — dites franchement

1. **Revue linguistique humaine** : indispensable et **non remplaçable par les tests**.
   Les tests prouvent que rien ne manque et que les variables survivent ; ils ne jugent
   ni le style arabe, ni le registre, ni la justesse d'un terme métier. Les 434 clés absentes
   comblées françaises et arabes doivent être relues par un arabophone et un
   francophone natifs, en particulier le vocabulaire financier (`arriéré`, `crédit`,
   `bourse`) et le vocabulaire de la mémorisation (`الحفظ` vs `المراجعة`).
2. **Libellés venus de la base** : motifs d'absence saisis par l'école, titres de
   questionnaires, notes d'enseignants s'affichent tels qu'ils ont été saisis. Ce sont des
   données : ils ne sont pas traduits, volontairement.
3. **Captures non exhaustives par rôle** : les écrans parent et élève n'ont pas tous été
   capturés faute de comptes semés pour ces rôles dans l'environnement de recette. Ils
   partagent les dictionnaires vérifiés ; une passe visuelle reste à faire au lot 6.79
   (finitions).
4. **Tablette** : captures en 1280 px et 390 px seulement ; le palier 768 px n'a pas été
   capturé.
5. **`postcss.config.mjs`** corrige un défaut antérieur au lot : la mise en page des
   écrans change donc visuellement (elle devient celle qui était écrite). Ce n'est pas un
   changement de design, mais cela peut surprendre à la première ouverture.
6. **Dictionnaires d'école** : `aq.ts` et `studio.ts` restent distincts (identité d'école,
   vocabulaire propre). Ils ne sont plus des moteurs parallèles, mais deux fichiers à
   maintenir — c'est assumé et documenté.
7. **10 textes en dur subsistent**, tous exemptés explicitement : nom de la marque,
   sigles (CSV, PDF), nom propre.

## 12. Ce que le lot n'a pas fait (volontairement)

- Aucun écran, onglet, entrée de navigation, section ou page ajouté.
- Aucun second cadre de traduction.
- Aucune modification du texte coranique, des lettres, des exemples ou des enregistrements.
- Aucun récitateur autre qu'Al-Husary par défaut ; aucun Alafasy, aucun As-Sudais.
- Aucune migration, aucune structure de base modifiée.
- Aucune traduction de noms saisis, de notes personnelles ou de messages d'origine.
- L'isolation des deux écoles n'a pas été touchée.

## 13. Reproduire

```bash
cd /home/user/project
bash /home/user/dev-db.sh                       # PostgreSQL local (port 5433)
npx tsc --noEmit
npx eslint src tests
npm run i18n:check                              # contrôle de couverture
DATABASE_URL=postgres://postgres@127.0.0.1:5433/quranic_school_v72_test \
  BASELINE_SQL=/home/user/baseline/drizzle/0000_baseline.sql npx vitest run
python3 scripts/build_installer_v6.py --lot 6.77
python3 scripts/check_installer_payload.py install_v5_6_77.py
```

Captures (nécessite deux serveurs, cf. `scripts/capture-i18n.mjs`) :

```bash
PORT=3100 node node_modules/next/dist/bin/next start   # état du lot
PORT=3200 node node_modules/next/dist/bin/next start   # état 6.76 (autre dossier)
LANGUES=fr,ar node scripts/capture-i18n.mjs
```
