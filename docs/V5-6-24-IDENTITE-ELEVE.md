# V5-6.24 — L'identité de l'élève entre avec l'import

**Lot :** V5-6.24 · **Version installée :** `V5-BATCH-6.24` · **Précédent :** V5-6.23 (vue du dimanche soir)
**Migration :** `0014_v5_student_identity.sql` (trois colonnes **nullables**) + son `.down.sql`

Vous avez répondu à ma question : « all » voulait dire **l'identité de l'élève** — date de
naissance, sexe, tuteur et téléphone du tuteur. C'est fait, et c'est **additif** : aucune
donnée existante n'est touchée.

---

## Ce qui entre dans l'import

| Colonne du fichier | En-têtes acceptés | Obligatoire ? |
|---|---|---|
| `date_naissance` | date de naissance, naissance, né le, birth date, date of birth, dob | non — mais **remplace l'âge** |
| `sexe` | sexe, genre, gender | non |
| `tuteur` | tuteur, tutrice, nom du tuteur, parent, responsable, guardian | non |
| `telephone_tuteur` | téléphone du tuteur, téléphone, tel, phone, contact | non |

Trois choses à savoir :

1. **Un ancien fichier à six colonnes passe toujours.** Rien n'est devenu obligatoire.
2. **L'âge peut manquer si la date de naissance est là** : il est alors calculé
   (anniversaire compris). Si les deux sont écrits, c'est l'âge écrit qui fait foi.
3. **Une date de naissance impossible refuse la ligne, en la nommant.** « 31/02/2016 »,
   « 2018 » (une année seule n'est pas une date) ou une date dans le futur : la ligne est
   refusée avec son numéro, les autres entrent. On préfère un refus visible à une fausse
   date qui ressurgira des mois plus tard sur un certificat.

---

## Le piège d'Excel, réglé

Un tableur ne stocke pas « 04/03/2016 » : il stocke **un nombre de jours** depuis 1900 et
affiche une date par-dessus. Le lecteur de classeur rend ce nombre ; l'import le reconnaît
et le convertit. Sans cela, la colonne « date de naissance » aurait donné des dates en 1905
pour tout le monde — la panne la plus silencieuse du monde.

Formats lus : `04/03/2016`, `4-3-2016`, `04.03.2016`, `2016-03-04`, et le nombre Excel.

---

## Ce qui est écrit en base, et ce qui ne l'est pas

- **À la création** de l'élève : la date de naissance, le sexe, le nom et le téléphone du
  tuteur sont repris du fichier.
- **À la réinscription** d'un élève déjà connu : **rien n'est réécrit.** L'import reste
  insert-only. Corriger une fiche existante se fait à la main, pas par un fichier de
  rentrée — sinon un vieux fichier ressaisi écraserait le travail de l'année.
- `parent_email` reste **reporté**, comme convenu.

Le téléphone est gardé **tel que l'école l'écrit** (`+1 514 555 0123` garde ses espaces et
son indicatif) ; seul ce qui n'est manifestement pas un numéro est refusé (une adresse
courriel dans la colonne « téléphone », par exemple).

---

## Ce que la migration fait — et comment on revient en arrière

`0014` ajoute trois colonnes **nullables** à `students` : `birth_date` (type date),
`guardian_name`, `guardian_phone`. Aucun défaut, aucune ligne réécrite, aucune contrainte
retirée. Deux contraintes de **vraisemblance** seulement (date entre 1900 et 2100 ;
téléphone de 6 à 40 caractères), et elles tolèrent `NULL` : les élèves dont on ignore la
naissance restent valides.

Le retour arrière (`0014_v5_student_identity.down.sql`) **refuse de s'exécuter** tant qu'une
identité a été saisie : il faut exporter, puis autoriser explicitement
(`SET LOCAL my.allow_data_loss = '1'`). On ne détruit pas en silence une date de naissance.

---

## Vérifications

- Modèle CSV **et** modèle Excel contiennent les quatre colonnes, avec des exemples remplis
  (un modèle vide laisse deviner le format de la date — c'est justement là qu'on se trompe).
- Import HTTP réel : la date est stockée comme une **vraie date**, l'âge se déduit quand il
  manque, les refus reviennent numérotés, les lignes saines entrent.
- Réinscription d'un élève connu avec une identité différente : **la fiche n'est pas
  réécrite** (testé).
- Migration `0014` : rejouable, sonde de vérification, et retour arrière testé dans les
  deux sens sur une base jetable.

**Recette complète, base reconstruite :** 9/9, `0` test marqué `[harness]`,
**501 tests passés / 1 ignoré** (502), `tsc`, `eslint` et `next build` propres.
