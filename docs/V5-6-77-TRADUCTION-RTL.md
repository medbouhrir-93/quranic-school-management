# V5-6.77 — Traduction & sens de lecture (EN / FR / AR)

> Lot de **correction** : aucun écran ajouté, aucune entrée de navigation, aucun onglet,
> aucune page. On répare ce qui était incomplet ou faux dans la traduction et dans le
> rendu de droite à gauche, sur tout le portail (administration générale, Otrojah,
> Ahl Al-Quran) et pour tous les rôles.

---

## 1. Ce qui n'allait pas

L'audit a été conduit sur le code, pas sur les impressions. Trois familles de défauts,
mesurées avant toute modification :

| Défaut | Mesure avant le lot |
| --- | --- |
| Clés appelées par `t()` sans aucune traduction | **434** |
| Clés dont le nom est un identifiant (`studio.title`, `teach.noAssignments`) et qui s'affichaient **brutes en anglais** | **134** |
| Textes écrits en dur dans le JSX (donc dans une seule langue) | **90** (dont 52 dans les jeux du Coran, 12 sur les écrans de connexion) |
| Phrases traduites « à la volée » dans le composant : `tr("Export CSV", "Exporter CSV", "تصدير CSV")` | **184 appels**, 143 phrases uniques, 5 fichiers |
| Systèmes de traduction parallèles | **3** : `tr()` (commun), `aqt()` (Ahl Al-Quran, 220 clés), `st()` (Studio, 88 clés) |
| Classes CSS physiques (`ml-`, `pr-`, `text-right`, `border-l`…) | **13 occurrences**, plus **47 icônes directionnelles** non retournées en arabe |
| Clé dupliquée entre deux dictionnaires | **4** (`role.admin`, `role.teacher`, `role.parent`, `role.student`) + 36 doublons identiques |
| Chaîne de style Tailwind | **absente** : `@tailwindcss/postcss` installé, mais aucun `postcss.config` → **toutes les classes du projet étaient ignorées par le navigateur** |

Ce dernier point explique pourquoi aucun lot précédent n'avait « vu » les autres défauts :
les recettes ne lançaient que `tsc`, `eslint`, `vitest` et `next build`, jamais un
navigateur. Les captures de ce lot ont été faites après réparation de cette chaîne.

### Causes racines

1. **Deux conventions de clé** coexistaient : clé = phrase anglaise (nouveaux écrans) et
   clé = identifiant technique (`studio.title`). Dans la seconde, rien ne fournissait le
   texte anglais : l'anglais affichait la clé. Personne ne le voyait, parce que l'audit
   visuel se faisait en français.
2. **Les dictionnaires ont été écrits après les écrans.** Un écran ajouté sans son
   entrée n'échoue pas : il retombe sur la clé. Aucun test ne vérifiait la couverture.
3. **Trois moteurs pour une plateforme** : chaque espace (AQ, Studio) a créé son
   dictionnaire et sa fonction, avec sa propre interpolation. Les clés communes étaient
   recopiées trois fois, et corrigées une fois sur trois.
4. **Le RTL était traité par écran**, à la main, quand on y pensait : `dir` posé sur un
   `<section>`, flèches parfois retournées. Rien n'était systématique.
5. **Les écrans d'entrée (connexion, portail)** ont été écrits avant la mise en place
   du dictionnaire et n'ont jamais été repris : ils étaient français en dur.

---

## 2. Architecture retenue — une seule, celle qui existait

Aucun second cadre de traduction n'a été créé. L'architecture existante
(`src/i18n/index.ts` + `dict/`) est conservée et complétée :

```
src/i18n/
  index.ts              fusionne les dictionnaires, expose tr() et interpolate() et pick()
  locales.ts            en / fr / ar, direction, formats (chiffres latins partout)
  provider.tsx          langue à l'écran, cookie noor_lang, préférence enregistrée
  server.ts             langue du premier rendu (cookie)
  scoped.ts             makeScoped() : branche un dictionnaire d'école sur le moteur commun
  dict/
    shell.ts auth.ts quran.ts generated/{nourania,quran-games}.ts   (existants)
    domain-a … domain-f.ts                                          (existants)
    domain-g.ts   434 clés qui n'avaient aucune traduction           (nouveau)
    domain-h.ts   143 phrases qui vivaient dans les composants       (nouveau)
    domain-i.ts   textes en dur + libellés d'écrans                  (nouveau)
    keyed-english.ts  texte anglais des clés-identifiants            (nouveau)
    aq.ts         204 clés propres à Ahl Al-Quran (sur 220)          (nouveau)
    studio.ts      88 clés propres au Studio                         (nouveau)
```

Règles tenues :

- **une clé, trois textes** ; une clé absente est une erreur de recette, pas un repli ;
- **le repli anglais ne masque plus un oubli** : les tests échouent si une phrase
  française ou une clé brute peut s'afficher en anglais ;
- **les dictionnaires d'école ne dupliquent plus le vocabulaire commun** : 10 clés AQ
  identiques au dictionnaire commun ont été supprimées, 8 clés de navigation réalignées
  sur le glossaire (`Élèves`, pas `Étudiants`) ;
- **aucun contenu coranique touché** : ni graphie, ni tashkeel, ni numéro d'ayah, ni
  exemple de Nourania. Les lettres, les exemples et les enregistrements restent ceux de
  la source ;
- **aucun nom saisi, message d'origine ou note personnelle traduit** ;
- **la base n'a pas changé** : aucune migration dans ce lot.

---

## 3. Glossaire appliqué

| Anglais | Français | Arabe |
| --- | --- | --- |
| Dashboard | Tableau de bord | لوحة التحكم |
| Students | Élèves | الطلاب |
| Halaqas | Groupes d'apprentissage (Halaqas) | الحلقات |
| Memorization / Hifz | Mémorisation / Hifz | الحفظ |
| Review / Morajaa | Révision / Muraja‘a | المراجعة |
| Tuition fees | Frais de scolarité | الرسوم الدراسية |
| Attendance | Présence | الحضور والغياب |
| Notifications | Notifications | الإشعارات |
| Save | Enregistrer | حفظ |
| Reciter (par défaut) | Récitateur (Al-Husary) | القارئ (الحصري) |

« Save » reste **Enregistrer / حفظ** (action d'écran) et ne se confond jamais avec la
mémorisation coranique (**الحفظ**). Le récitateur par défaut reste **Mahmoud Khalil
Al-Husary** ; aucun enregistrement Alafasy ou As-Sudais n'a été introduit.

---

## 4. RTL — ce qui a été réparé

- `lang` et `dir` sont posés **par le document** (serveur au premier rendu, puis
  `applyToDocument`), pas par écran : un composant ne peut plus « oublier » le sens.
- **13 classes physiques → propriétés logiques** : `ml-auto` → `ms-auto`, `pr-1` → `pe-1`,
  `ml-1.5` → `ms-1.5`, `text-right` → `text-end` (hors texte coranique).
- **47 icônes directionnelles** (`ChevronLeft/Right`, `ArrowLeft/Right`) reçoivent
  `rtl:rotate-180` : la flèche « suivant » pointe vers la gauche en arabe.
- Les deux `text-right` restants sont **volontaires** : ils accompagnent un bloc
  `dir="rtl" lang="ar"` (verset). L'outil de contrôle les exclut explicitement.
- `space-x-*` n'est pas converti : depuis Tailwind 4 il s'appuie sur
  `margin-inline-start`, donc il suit déjà le sens de lecture.
- Ne sont pas miroir : chiffres, heures, montants, adresses électroniques, code
  d'adhésion, numéros d'ayah (chiffres latins partout, par `toWesternDigits`).

---

## 5. Contrôles automatisés intégrés

`npm run i18n:check` (script `scripts/check-i18n.mjs`) et `tests/unit/i18n-coverage.test.ts`
tournent avec la suite :

| Contrôle | Portée |
| --- | --- |
| clé utilisée mais absente des dictionnaires | tout `src/` |
| valeur vide ou blanche | EN, FR, AR, dictionnaires d'école |
| clé-identifiant affichée brute en anglais | tout le dictionnaire |
| variable `{…}` perdue ou ajoutée | FR et AR contre EN |
| phrase restée en anglais par accident | FR et AR |
| doublon de clé entre deux fichiers | dictionnaires de domaine |
| code de langue inconnu passé à `tr()` | tout `src/` |
| texte JSX en dur | seuil bloquant |
| classe physique | seuil bloquant, exceptions documentées |

Sortie du lot : **0 défaut bloquant**, 1 883 clés appelées, 2 432 clés déclarées,
10 textes en dur (marque et sigles, exemptés), **0 classe physique**.

---

## 6. Ce qui n'est pas dans ce lot

- 6.77 (communication), 6.78 (opérations), 6.79 (finitions) restent au programme.
- La **revue linguistique humaine** reste nécessaire : les tests prouvent la couverture,
  l'interpolation et l'absence de clé brute ; ils ne jugent pas le style arabe.
  Les textes ajoutés sont dans `domain-g`, `domain-h`, `domain-i`, `aq` et `studio`.
- Les libellés venus de la base (motifs d'absence saisis par l'école, titres de
  questionnaires) s'affichent tels qu'ils ont été saisis : ce sont des données.
