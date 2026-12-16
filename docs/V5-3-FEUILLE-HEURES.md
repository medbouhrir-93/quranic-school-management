# V5-3 — Feuille hebdomadaire, relevé mensuel, journal des corrections de paie

Lot 3 du chantier **V5 — School Management** (priorités 1 à 3). Il s'appuie sur les lots 1 et 2
et ne les remplace pas.

---

## 1. Ce que ce lot apporte

### 1.1 Feuille de présence hebdomadaire (Otrojah + Ahl Al-Quran)

Nouvel onglet **« Feuille & relevé »**, à côté de la présence des enseignants :

* grille **enseignants × 7 jours** (lundi → dimanche), heures **approuvées** par jour et
  heures **en attente** affichées séparément ;
* total de la semaine par enseignant et total général en pied de tableau ;
* une marque `! n` sur un jour signale les séances avec **demande de correction ouverte** ;
* navigation semaine précédente / suivante, ancrée sur ce que le serveur a réellement renvoyé
  (aucune lecture d'horloge dans l'interface) ;
* export CSV de la grille.

Une seule requête alimente les trois vues : `GET /api/teacher-attendance?view=summary`.
Un enseignant ne voit **que sa propre ligne**, même en manipulant les paramètres : le filtre
par rôle est appliqué côté serveur avant l'agrégation.

### 1.2 Relevé mensuel imprimable

Vue **« Mois »** :

* heures approuvées, en attente et nombre de corrections par enseignant sur le mois ;
* **statut de paie** du mois (`payé` / `à payer`) rapproché de `teacher_payroll` ;
* bouton **Imprimer / PDF** : la page utilise les styles d'impression du navigateur
  (`print:hidden` sur les contrôles, en-tête établissement + période) — **aucune dépendance
  ajoutée**, aucun moteur PDF embarqué.

### 1.3 Journal des corrections de paie

Vue **« Corrections »** :

* liste des demandes ouvertes sur la période affichée (enseignant, date, heures déclarées, motif
  rédigé par l'enseignant) ;
* **Appliquer** : la direction saisit les heures corrigées et un **motif obligatoire** → les heures
  sont ajustées, le drapeau de correction est levé, et l'action est tracée
  (`teacher_attendance.resolve_correction`, avant/après + motif + motif d'origine) ;
* **Rejeter** : la demande est close sans toucher aux heures (comportement du lot 1, conservé) ;
* **garde-fou paie** : si la paie du mois est déjà payée, l'application est refusée (HTTP 409) et
  rien n'est modifié — il faut passer par une régularisation explicite, jamais un écrasement
  silencieux.

Auparavant, le bouton « Appliquer la correction » réutilisait l'édition d'une ligne `approved`,
que le serveur refuse : la correction était donc impossible en pratique. C'est corrigé par une
action dédiée.

---

## 2. API

| Endpoint | Rôle |
| --- | --- |
| `GET /api/teacher-attendance?view=summary&school=…&anchor=YYYY-MM-DD` | semaine contenant la date (défaut : semaine courante côté serveur) |
| `GET /api/teacher-attendance?view=summary&school=…&period=YYYY-MM` | mois complet |
| `GET /api/teacher-attendance?view=summary&…&from=&to=` | fenêtre explicite (62 jours maximum) |
| `GET …&format=csv` | grille en CSV (UTF-8 BOM, CRLF, neutralisation de formules) |
| `POST /api/teacher-attendance` `{action:"resolve-correction", recordId, minutes, note}` | direction uniquement |

Réponse : `{ from, to, periods, days[], teachers[{teacherId, teacherName, approvedMinutes,
pendingMinutes, corrections, approvedHours, days[]}], totals, payroll[], corrections[] }`.

Validation : `from`/`to` passent par `isValidWorkDate` (calendrier strict). Une date comme
`2026-13-01` était acceptée par une regex permissive et faisait **boucler** la construction des
jours ; c'est exactement le genre de défaut que ce lot ferme.

---

## 3. Base de données

Migration `drizzle/0003_v5_teacher_hours.sql` — index uniquement, idempotente, transactionnelle :

* `teacher_attendance_correction_idx` (partiel `WHERE correction_pending = true`) : le journal des
  corrections reste rapide quelle que soit l'ancienneté de l'historique ;
* `teacher_attendance_week_idx` : lecture « toutes les heures entre deux dates » de la feuille ;
* `teacher_payroll_period_idx` : rapprochement paie / période pour le relevé mensuel.

Rollback : `drizzle/0003_v5_teacher_hours.down.sql` (supprime ces trois index, rien d'autre).

---

## 4. Tests ajoutés (15)

`tests/unit/teacher-hours.test.ts` (6) — arithmétique civile sans `Date` (changement de mois,
année bissextile, lundi d'une semaine, semaine à cheval sur deux mois), agrégation
approuvé/en attente/annulé, formatage des heures.

`tests/integration/teacher-hours-board.test.ts` (9) — matrice semaine, cloisonnement par rôle,
fenêtre trop large et date invalide refusées, relevé mensuel avec statut de paie, résolution d'une
correction avec trace d'audit, motif obligatoire, refus quand la paie est payée, rejet d'une
demande sans toucher aux heures, interdiction pour un enseignant de résoudre sa propre demande.

Total du lot : **129 tests** (104 du lot 2 + 16 du lot 3 + 9 du correctif 3.2), tous verts.
Le correctif 3.2 est décrit dans `docs/V5-3-2-REPERTOIRE-ENSEIGNANTS.md`.

---

## 5. Non vérifié

* Rendu navigateur réel (grille, RTL arabe, impression papier / PDF du navigateur).
* PostgreSQL 18 : validation sur PostgreSQL 17 ; aucune fonctionnalité récente utilisée.
* Votre configuration ESLint maison : contrôle fait avec `typescript-eslint` + `react-hooks` 7.x.

---

## 6. Lot suivant

V5-4 proposé : questionnaires de Tajwid adultes (priorité 4) — banque de questions, sessions
chronométrées, correction et historique par élève.
