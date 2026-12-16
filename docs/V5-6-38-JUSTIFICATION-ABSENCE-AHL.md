# V5-6.38 — Justification d'absence à Ahl Al-Quran

**Lot livré le 30 novembre 2026.** Migration `0017`. 39 tests ajoutés. Aucune
donnée existante déplacée, réécrite ni supprimée.

---

## 1. Le constat, en une phrase

Otrojah reconnaît une absence justifiée depuis le lot 6.16 : la famille dépose un
motif et une pièce, l'école décide, le registre passe à « excusée ».
**Ahl Al-Quran, la seconde école du même produit, n'avait rien de tout cela** :
elle tenait le registre (`aq_attendance`) et laissait un adulte inscrit sans
moyen d'expliquer un jour manqué — et l'administration sans moyen de trancher.

C'est la dernière asymétrie entre les deux écoles sur le plan V5. Elle est
traitée ici, avec **les mêmes règles**, pas une seconde version des règles.

---

## 2. Ce qui existe maintenant

### 2.1 Côté élève (adulte inscrit à une halaqa)

Dans la rubrique « Présences », sous l'historique : **« Absences à justifier »**.

- la liste des jours marqués `absent` au registre qui ne sont ni déjà justifiés,
  ni en cours d'examen ;
- un motif (10 à 500 caractères) et, s'il en a un, un document
  (PDF / JPEG / PNG / WEBP, **2 Mio** maximum) ;
- le suivi de ses demandes : en attente, reconnue, non retenue — avec la note de
  décision de l'école quand il y en a une.

L'écran dit explicitement que **déposer ne change rien** : le registre ne bouge
qu'après la décision de l'école. C'est la même validation à deux temps que pour
les questionnaires.

### 2.2 Côté école (direction, enseignant de la halaqa)

Dans « Gestion scolaire » : **« Justifications à traiter »**, la file des demandes
en attente, avec deux seules issues — accepter ou refuser — et une note
facultative. L'enseignant ne voit que les halaqas qu'il encadre.

- **Accepter** écrit `excused` dans `aq_attendance` : l'absence devient une
  absence reconnue, plus réclamée.
- **Refuser** ne touche à rien : l'absence reste non justifiée, et la note dit
  pourquoi.
- Une décision est un **acte daté** : elle porte son auteur et son horodatage, et
  ne se rejoue pas (la deuxième tentative reçoit un 409 qui nomme l'état).

### 2.3 Ce qui n'est jamais permis

| Situation | Réponse |
| --- | --- |
| Justifier un jour **sans ligne de registre** | 404 — un oubli de saisie n'est pas une absence |
| Justifier une **présence** | 409 `not_absent` |
| Justifier un **retard** | 409 `is_late` — un retard ne se convertit jamais |
| Deux demandes ouvertes sur la même absence | 409 `already_pending` (et index unique partiel en base) |
| Déposer pour l'absence d'un élève d'une autre halaqa | 403 |
| Décider sa propre demande | 403 — la décision appartient à l'école |
| Lire la pièce jointe d'autrui | 403 |

---

## 3. Les règles, réutilisées et non réécrites

`src/lib/absence-justification.ts` (lot 6.16) reste la **seule** définition des
règles. `src/lib/aq-absence-justification.ts` ne fait que :

1. les réexporter (`checkJustificationRequest`, `applyJustificationDecision`) ;
2. ajouter ce qui est propre à la seconde école : **qui dépose**
   (`canSubmitAqJustification`), **qui décide** (`canDecideAqJustification`), le
   **résumé** d'un dossier (`summarizeAqJustifications`) et les **libellés**
   affichés.

Conséquence pratique : corriger une phrase dans les règles profite aux deux
écoles d'un coup, et aucune divergence ne peut s'installer en silence.

---

## 4. La migration `0017`

`drizzle/0017_v5_aq_attendance_justifications.sql` — **ADDITIVE**, idempotente,
transactionnelle. Une table : `aq_attendance_justifications`.

| Colonne | Rôle |
| --- | --- |
| `attendance_id` | la ligne de registre justifiée (`ON DELETE CASCADE`) |
| `student_id` | l'élève concerné (`aq_users`) |
| `halaqa_id` | dénormalisé : l'historique reste lisible si la halaqa disparaît |
| `reason`, `status` | motif et état (`pending` / `accepted` / `rejected`) |
| `file_name`, `file_type`, `file_size`, `file_sha256`, `file_data` | la pièce, en base (base64), comme la première école |
| `submitted_by`, `decided_by`, `decided_at`, `decision_note` | qui a déposé, qui a décidé, quand, avec quelle note |

Trois garde-fous portés par la **base**, pas seulement par le code :

- `status IN ('pending','accepted','rejected')` ;
- `file_size` entre 1 octet et 2 Mio ;
- `status <> 'pending'` **exige** un auteur *et* une date de décision.

Plus un index unique **partiel** : une seule demande `pending` par ligne de
registre (`WHERE status = 'pending'`).

### 4.1 Retour arrière

`0017_..._attendance_justifications.down.sql` refuse de supprimer la table tant
qu'une pièce jointe existe, et **laisse les absences déjà passées à `excused`
telles quelles** : on retire le dossier d'une demande, on ne réécrit pas
l'histoire du registre.

> **Défaut corrigé au passage (0015, 0016, 0017).** L'échappatoire documentée
> était `SET LOCAL v5_force_down = 'oui'`. PostgreSQL **refuse** un paramètre
> personnalisé sans point : l'ordre échoue (`unrecognized configuration
> parameter`) et le garde-fou restait donc fermé à jamais — un retour arrière
> devenait impossible même en le voulant. Les trois fichiers acceptent désormais
> **`SET LOCAL v5.force_down = 'oui'`** (nom à deux parties, la forme valide), et
> lisent encore l'ancien nom pour ne rien casser. Vérifié sur la base : refus
> sans autorisation, suppression avec autorisation.

---

## 5. L'API

| Méthode | Route | Qui | Effet |
| --- | --- | --- | --- |
| `GET` | `/api/ahl-alquran/attendance/justifications?studentId=N` | élève concerné, direction, enseignant de sa halaqa | liste, **sans les octets** |
| `GET` | `…/justifications?pending=1` | direction, enseignant (borné à ses halaqas) | file « à traiter » |
| `POST` | `…/justifications` | élève concerné, direction, enseignant de la halaqa | crée une demande `pending` → **201** |
| `PATCH` | `…/justifications/{id}` | direction, enseignant de la halaqa | `{ decision: "accepted" \| "rejected", note? }` |
| `GET` | `…/justifications/{id}/file` | mêmes droits que la demande | la pièce (`nosniff`, `no-store`) |

Codes : 400 (saisie invalide), 403 (hors périmètre), 404 (demande ou registre
introuvable), 409 (état du registre, doublon, décision déjà prise), 201 (créée).

**Journalisation** — chaque acte laisse une trace nominative dans
`school_audit_log` (école `ahl-alquran`) :

- `aq.attendance.justification.submit`
- `aq.attendance.justification.accepted`
- `aq.attendance.justification.rejected`
- `aq.attendance.justification.file.read` (chaque **lecture** d'une pièce)

---

## 6. Les tests (39 nouveaux, 684 au total)

`tests/unit/aq-absence-justification.test.ts` — **23 tests**, sans base :
qui dépose, qui décide, ce qui peut être justifié (sans registre / présence /
retard / motif court / format refusé / 2 Mio / encodage corrompu), ce que la
décision laisse au registre, le résumé du dossier, les noms d'audit, et le
garde-fou du retour arrière.

`tests/integration/aq-attendance-justifications.test.ts` — **16 tests**, base
réelle, requêtes HTTP à la main :

- dépôt : 201 sans changer le registre (`absent` reste `absent`), doublon 409,
  retard 409, jour non saisi 404, motif court 400, autre élève 403, enseignant de
  la halaqa autorisé ;
- lecture : périmètre élève / enseignant / direction, file bornée aux halaqas de
  l'enseignant, aucune octet dans les listes ;
- décision : un élève ne décide pas (403), accepter écrit `excused` et horodate,
  une décision ne se rejoue pas (409), refuser ne touche à rien, enseignant hors
  périmètre 403 ;
- pièce jointe : contenu restitué, `content-type`, `nosniff`, `no-store`, lecture
  journalisée, accès d'un tiers refusé.

Résultat : **684 passés / 1 ignoré** (48 fichiers + 1 ignoré) ; `eslint .` 0 ;
`tsc --noEmit` 0 ; `next build` OK (les trois routes apparaissent en `ƒ`).

---

## 7. La feuille de route, remise à jour

`docs/ROADMAP-AUDIT-2026-11-26.md` annonçait encore comme « absent » ou
« partiel » des points livrés depuis. Chaque ligne a été revérifiée dans le
dépôt et annotée avec le lot qui la clôt :

| Point | Verdict réel |
| --- | --- |
| V5.4 Justification des absences | fait (6.16 ; Ahl Al-Quran **6.38**) |
| V5.4 Statistiques par classe / halaqa | fait (6.26) |
| V5.4 Historique individuel | fait (6.16) |
| V5.5 Inscriptions et réinscriptions | fait (6.17) |
| V5.5 Années scolaires | fait (6.17, migration 0010) |
| V5.5 Historique administratif | fait (panneau d'audit + `GET /api/audit`) |
| V6.1 Attribution à plusieurs élèves | fait (console questionnaires) |
| V6.1 Vrai/faux · Association · Examen chronométré | fait (6.18, migration 0011) |
| V6.2 Programme de Tajwid en 4 niveaux | fait (6.33) |
| V6.3 Plan hebdomadaire de Hifz / Muraja'a | fait (6.20, migrations 0012/0013) |
| V6.4 Rapport mensuel consolidé | fait (6.29) |

Autrement dit : **le plan V5/V6 issu de l'audit est clos**, et la feuille de
route ne le contredit plus.

---

## 8. Recette

```bash
cd project
rm -rf .next                       # un cache de build périmé fait échouer `next build`
npx tsc --noEmit && npx eslint . --max-warnings=0
npx vitest run                     # 684 passés / 1 ignoré
npx next build
```

Migration, deux fois puis retour arrière (idempotence et garde-fou) :

```bash
psql "$DATABASE_URL" -f drizzle/0017_v5_aq_attendance_justifications.sql   # 2e passage : NOTICE only
psql "$DATABASE_URL" -f drizzle/0017_v5_aq_attendance_justifications.down.sql
# -> ERROR: 0017 (annulation) : N pièce(s) jointe(s) encore présente(s)...
printf "BEGIN;\nSET LOCAL v5.force_down = 'oui';\n" > /tmp/force.sql
cat drizzle/0017_v5_aq_attendance_justifications.down.sql >> /tmp/force.sql
echo "COMMIT;" >> /tmp/force.sql && psql "$DATABASE_URL" -f /tmp/force.sql
```

---

## 9. Restauration

L'installation fait une sauvegarde avant d'écrire. Pour revenir en arrière :
restaurer la sauvegarde du dossier `backups/` créée par l'installeur, ou jouer
`drizzle/0017_v5_aq_attendance_justifications.down.sql` (avec
`SET LOCAL v5.force_down = 'oui'` si des pièces jointes existent). Aucune autre
table n'est touchée par ce lot : la révocation est sans effet de bord.
