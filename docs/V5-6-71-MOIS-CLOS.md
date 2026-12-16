# « Mois clos » — la conception, avant la ligne de code

**Demande** : « *mois clos : figer un mois (colonne + contrainte), à planifier* »
(feuille de route, point 5c). Ce document n'installe rien : il fixe la décision
pour qu'un lot ultérieur ne l'improvise pas. Rédigé le 24 novembre 2026.

---

## 1. Le besoin, dit par l'école

Une fois le mois terminé et les comptes arrêtés, plus rien ne doit bouger : ni un
paiement saisi en retard, ni une dépense « oubliée », ni une correction de paie.
Aujourd'hui la plateforme n'a **aucun moyen de dire** « ce mois est arrêté ». Le
registre reste modifiable indéfiniment, et la seule trace est le journal d'audit,
qui raconte les changements sans les empêcher.

Un mois clos n'est pas un mois verrouillé par l'informatique : c'est un mois dont
l'école assume les chiffres. Il faut donc deux choses, et dans cet ordre : **la
trace** (qui a clos, quand, sur quels totaux), puis **le refus** (toute écriture
sur ce mois échoue, avec un message qui dit quoi faire).

## 2. Ce qui est figé, et ce qui ne l'est pas

| Objet | Figé par la clôture ? | Pourquoi |
| --- | --- | --- |
| Paiements reçus / attendus du mois | **oui** | c'est le cœur du mois arrêté |
| Dépenses du mois | **oui** | idem |
| Paie des enseignants du mois | **oui** (versement), **non** (pointages) | un pointage manquant se corrige, un versement arrêté ne se réécrit pas |
| Inscriptions / élèves | non | la vie scolaire continue |
| Notes, assiduité, mémorisation | non | pédagogie, pas comptabilité |
| Annulation d'une écriture du mois | **oui**, sauf « annulation post-clôture » explicite (voir § 5) | |

Le point délicat est le dernier : une école doit pouvoir annuler un chèque
impayé trois semaines après la clôture. La clôture ne doit donc pas être un mur
sans porte, mais une porte qui laisse une trace.

## 3. Le schéma proposé (additif, comme toujours)

Aucune colonne existante n'est modifiée. Deux ajouts :

```
-- 0025_v5_month_closures.sql
CREATE TABLE IF NOT EXISTS month_closures (
  id            serial PRIMARY KEY,
  school        text        NOT NULL,          -- 'otrojah' | 'ahl-alquran'
  period        text        NOT NULL,          -- 'YYYY-MM'
  closed_at     timestamptz NOT NULL DEFAULT now(),
  closed_by     integer     NOT NULL,
  -- Les totaux au moment de la clôture : c'est la photo du mois, pas un cache.
  totals        jsonb       NOT NULL,          -- { received, expected, expenses, payrollPaid, net }
  entries       integer     NOT NULL,          -- nombre d'écritures figées
  note          text,
  CONSTRAINT month_closures_unique   UNIQUE (school, period),
  CONSTRAINT month_closures_period   CHECK (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  CONSTRAINT month_closures_school   CHECK (school IN ('otrojah', 'ahl-alquran')),
  CONSTRAINT month_closures_note     CHECK (note IS NULL OR length(btrim(note)) >= 3)
);

CREATE TABLE IF NOT EXISTS month_reopenings (
  id            serial PRIMARY KEY,
  closure_id    integer NOT NULL REFERENCES month_closures(id) ON DELETE RESTRICT,
  reopened_at   timestamptz NOT NULL DEFAULT now(),
  reopened_by   integer NOT NULL,
  reason        text NOT NULL,                 -- jamais moins de 10 caractères
  CONSTRAINT month_reopenings_reason CHECK (length(btrim(reason)) >= 10)
);
```

Deux tables plutôt qu'une colonne `closed boolean` : une clôture et une
réouverture ne sont pas des états, ce sont des **événements**. Avec des
événements, l'écran peut répondre à « pourquoi ce mois est-il ouvert alors qu'il
a été clos en mars ? » sans fouiller le journal d'audit.

**Pourquoi pas une colonne `closed` sur `payments` ?** Parce que la clôture porte
sur un **mois d'une école**, pas sur chaque ligne : une colonne par ligne oblige à
réécrire des milliers de lignes (donc à mentir sur leur date de modification), et
se désynchronise dès qu'une ligne est ajoutée après coup. La règle se lit sur la
période, à l'écriture.

## 4. La contrainte : un déclencheur, pas un `CHECK`

Un `CHECK` ne peut pas interroger une autre table. La règle « ce mois est clos »
se pose donc en **déclencheur** `BEFORE INSERT OR UPDATE`, avec la même exigence
de forme que le garde-fou d'annulation (voir `AUDIT-6.48-6.53.md` § 4) :

- nom **stable et unique** par table (`<table>_month_closed`);
- il cherche la clôture sur `(school, to_char(date, 'YYYY-MM'))` ;
- s'il en trouve une, il lève une exception avec un message lisible :
  `le mois 2026-10 est clos depuis le 03/11/2026 (motif : clôture mensuelle)` ;
- une variable de session (ou un argument de la fonction) permet l'écriture
  « post-clôture » **uniquement** depuis la route d'annulation, qui enregistre
  alors une réouverture ;
- il est **recréé à chaque migration de garde-fou** (motif `IF EXISTS DROP` puis
  `CREATE`), jamais « créé s'il n'existe pas » — c'est la leçon de 0022.

Alternative écartée : une vue `security_barrier` ou des droits SQL par période.
Ingérable pour une école, et invisible dans l'interface.

## 5. L'annulation après clôture

Décision à prendre avec l'école (elle change le code, pas la structure) :

- **option A — refus simple** : une écriture d'un mois clos ne peut plus être
  annulée du tout. Simple, mais oblige à rouvrir pour un chèque impayé ;
- **option B — annulation tracée** (recommandée) : l'annulation reste possible,
  mais elle exige un motif, écrit une ligne dans `month_reopenings`, et l'écran
  du mois affiche « 2 écritures annulées après clôture » ;
- **option C — rouverture manuelle** : la direction rouvre le mois, corrige,
  reclôt. Le plus lourd, le plus clair.

Recommandation : **B** pour les annulations (elles sont déjà motivées depuis
6.39/6.70), **C** pour toute autre correction (montant, date, bénéficiaire).

## 6. Ce que verra l'école

1. Dans **الشؤون المالية**, un bouton **« Clore le mois »** sur la période
   affichée, visible seulement par la direction, et seulement si le mois est
   terminé.
2. Une confirmation qui **montre les totaux** avant de figer : « Reçu 12 450,00 $,
   attendu 13 000,00 $, dépenses 4 210,00 $, net 8 240,00 $. Clore octobre 2026 ? »
   — on ne fige pas un chiffre qu'on n'a pas lu.
3. Après clôture : un bandeau discret sur la période (« clos le 03/11/2026 par
   … »), et un cadenas sur les boutons d'ajout, avec l'infobulle qui explique.
4. Un historique des clôtures et réouvertures, dans le même écran, avec les motifs.
5. Les exports CSV/PDF portent la mention « mois clos » et la date de clôture.

## 7. Découpage proposé (deux lots, comme d'habitude)

| Lot | Contenu | Migration |
| --- | --- | --- |
| **6.72** | Tables, déclencheurs, route `POST /api/admin/finance/month-closure`, tests d'intégration (écriture refusée, annulation tracée, réouverture) | `0025_v5_month_closures.sql` |
| **6.73** | Écran : bouton, confirmation avec totaux, bandeau, historique, exports mentionnant la clôture | aucune |

## 8. Critères d'acceptation (à recopier dans la recette)

1. Un mois non clos s'écrit exactement comme aujourd'hui : **aucun changement de
   comportement** tant que rien n'est clos (c'est la règle d'or des lots additifs).
2. Une fois le mois clos : un paiement, une dépense ou un versement sur ce mois
   est **refusé par la base**, avec un message qui nomme le mois et la date de
   clôture — pas une erreur 500.
3. L'annulation d'une écriture d'un mois clos reste possible **avec motif** et
   laisse une trace dans l'historique des réouvertures.
4. Reclore un mois déjà clos est refusé (`month_closures_unique`), et le message
   propose de le rouvrir d'abord.
5. Le mois suivant n'est jamais affecté : la clôture d'octobre ne touche pas
   novembre.
6. Deux écoles, deux calendriers : clore octobre pour Otrojah ne clôt rien pour
   Ahl Al-Quran.
7. Le total de la clôture est **recalculé** au moment de clore (jamais repris d'un
   cache), et comparé aux écritures figées : s'ils diffèrent, la clôture échoue.

## 9. Décisions à confirmer avant le lot 6.72

1. Annulation après clôture : option A, B ou C ? (recommandation : **B**)
2. La clôture est-elle **par école** (recommandé) ou globale aux deux ?
3. Faut-il un délai de grâce (par ex. 5 jours) pendant lequel le mois reste
   ouvert malgré la date ?
4. Qui peut clore et rouvrir : direction seule, ou direction + comptable ?
