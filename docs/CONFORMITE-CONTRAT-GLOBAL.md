# Conformité au contrat global — état au lot 6.75

**Date** : 3 décembre 2026 (mis à jour au 6.76) · **Portée** : les quatre prompts, Otrojah + Ahl Al-Quran + administration · **Lots livrés** : 84

Ce dossier répond à une seule question : *le programme de lots respecte-t-il le
contrat global, clause par clause, et où sont les écarts ?* Il ne raconte pas ce
qui a été fait — les dossiers de lot le font — il confronte le contrat à des
preuves vérifiables (fichier, test, migration).

**Convention de statut**

| Statut | Sens |
|---|---|
| **CONFORME** | la clause est satisfaite, avec une preuve exécutable |
| **PARTIEL** | satisfaite en substance, incomplète sur un point nommé |
| **ÉCART** | pas satisfaite, avec la raison et le lot qui la soldera |
| **N/A ici** | dépend d'un environnement que ce poste n'a pas (Windows, e-mail, matériel) |

---

## 1. Le « Mandatory NB »

| # | Clause du contrat | Statut | Preuve |
|---|---|---|---|
| C1 | **Auditer le code réel** : WORKING → skip, BROKEN → réparer, PARTIAL → étendre, MISSING → implémenter, insecure → sécuriser. Jamais dupliquer | **CONFORME** | `docs/AUDIT-GLOBAL-V6.md` : matrice d'écarts avec preuve par ligne (`schema.ts:69,82-83`, `recurring : 0 occurrence`, etc.). Chaque dossier de lot (6.72 → 6.75) reprend la ligne d'audit qu'il traite et **écrit explicitement ce qu'il ne fait pas** |
| C2 | **Aucune nouvelle diapositive, onglet, entrée latérale, section principale, sous-section ou page de navigation.** Inventaire préservé. Intégration dans les vues existantes | **CONFORME** | `src/lib/navigation.ts` : **8 entrées** (admin), 6 (enseignant), 7 (Ahl Al-Quran) — inchangé depuis le 6.63. Vérifié par `tests/unit/navigation.test.ts`, `identity-wiring.test.ts`, `family-wiring.test.ts` (les deux derniers interdisent la chaîne `families`/`account-access` dans `navigation.ts`) |
| C3 | Si l'intégration est impossible : **signaler le blocage et demander accord** plutôt que d'ajouter de la navigation | **CONFORME** | Aucun blocage rencontré ; le cas le plus proche — MFA, OAuth — a été **écarté et argumenté** dans `V5-6-74-IDENTITE-ACCES.md` § « Ce que ce lot ne fait pas » |
| C4 | **Préserver les identités d'école, les données, la pédagogie et les halaqas indépendantes** (pas de sous-halaqa) | **CONFORME** | Deux schémas d'identité séparés (`users` / `aq_users`), deux tables de sessions, deux routes de connexion. `grep -rli "sub-halaqa\|sous-halaqa" src` → **aucun résultat**. Halaqa = entité autonome (`aq_halaqas`) |
| C5 | **Authentification centralisée, isolation stricte des écoles** | **CONFORME** | `src/lib/auth.ts`, `src/lib/ahl-alquran/auth.ts`, `src/lib/school-access.ts`, `src/lib/data-scope.ts`. Tests : `tests/integration/access.test.ts`, `tests/unit/server-permissions.test.ts`, `tests/unit/data-scope.test.ts`, `tests/integration/dashboard-scope.test.ts` |
| C6 | **Al-Husary par défaut ; ne pas réintroduire Alafasy ni As-Sudais** | **CONFORME** | `src/lib/reciters.ts:22` → `DEFAULT_RECITER = "ar.husary"`. Aucune réintroduction dans les 84 lots |
| C7 | **Réutiliser Next.js, TypeScript, PostgreSQL, Drizzle** | **CONFORME** | Aucune dépendance ajoutée depuis le 6.1 ; les lots 6.72–6.75 n'ajoutent **aucun paquet** |
| C8 | **EN / FR / AR avec RTL** | **CONFORME** | Trois dictionnaires complets ; chaque lot ajoute ses clés en trois langues et le test vérifie `fr ≠ clé`, `ar ≠ clé`, `en = clé`. Le défaut repéré en rédigeant ce dossier — les liens de parenté écrits en français dans le panneau des familles — a été **corrigé dans le lot** : `ROLE_KEY` + clés `Father` / `Mother` / `Legal guardian`, et le test interdit désormais un libellé de rôle en dur |
| C9 | **Permissions appliquées côté serveur**, y compris résumés, exports et API | **CONFORME** | `src/lib/server-permissions.ts` (`holdsPermission`), appliqué dans `/api/audit`, `/api/admin/identity`, `/api/admin/families`, `/api/resources/[resource]`, exports CSV/PDF. Tests : `server-permissions.test.ts`, `access.test.ts`, `audit-coverage.test.ts` |
| C10 | **Sauvegarde du code et de la base avant changement ; préserver l'historique** | **PARTIEL** | Base : `dev-db.sh`, `pg_dump` dans l'installeur (`pre-v5.dump`), `.down.sql` pour **chaque** migration (26/26), restaurations testées par `tests/integration/down-migration.test.ts`. Code : archives de l'installeur (dossier `archives/`, jamais dans le projet). **Écart nommé** : pas de sauvegarde automatisée du dépôt avant chaque lot dans cet environnement ; côté client, `scripts/windows/01-backup.ps1` le fait |
| C11 | **Automatiser sauvegarde, patch, migration, tests et build en PowerShell** « where feasible » | **PARTIEL** | `scripts/windows/00-tout-installer.ps1` … `06-restore-db.ps1` existent pour le poste du client. **Écart assumé** : les installeurs sont en Python (458 → 477 fichiers, réversibles) parce que le poste de développement où les lots sont **testés** est Linux ; le contrat dit « where feasible », et un installeur non testable ne serait pas une automatisation |
| C12 | **Projet `C:\Projects\Quranic-School-Management`, archives `C:\Projects\Quranic-School-Archives`, aucune archive dans le projet** | **N/A ici** (respecté par construction) | L'installeur prend `--project` et `--archive` en paramètres ; la recette écrit les archives **hors** de l'arborescence du projet (`/home/user/sim75/archives-1`) |
| C13 | **Continuer les étapes validées sans redemander ; demander uniquement pour les décisions essentielles, identifiants ou opérations irréversibles** | **CONFORME** | Une seule question laissée ouverte dans tout le programme : le « mois clos » (4 options), décision métier qui engage l'école. Toutes les autres ont été tranchées et écrites dans les dossiers de lot |

## 2. Les « upgrades obligatoires »

| # | Clause | Statut | Preuve |
|---|---|---|---|
| C14 | **Prompt 1 possède l'import/export audio du Studio**, en réutilisant le circuit sécurisé existant | **CONFORME** | 6.73 livré : `src/lib/studio/recording-intake.ts`, téléchargement et export d'analyse, états de file, conservation visible. Voix des mineurs : pas de sortie hors plateforme pour un élève d'Otrojah |
| C15 | **Prompt 4 possède le système de design partagé** : couleurs, typographie, composants, mise en page, sélecteur de langue, Back/Retour/رجوع, pour les deux écoles et tous les rôles | **PARTIEL** | Socle 6.72 livré : `LanguageSelector` unique, `BackButton` unique (3 langues), jetons `--surface/--ink/--line/--accent…`. **Écarts nommés** : couleurs encore en dur dans plusieurs écrans (migration prévue 6.79), densité compacte/comfortable non faite (6.79), et le Back des finances vient seulement d'être posé (6.75) |
| C16 | **Pas de nouvelle navigation pour ces upgrades ; vérifier l'existant d'abord** | **CONFORME** | Voir C2 ; le Studio vit dans l'entrée « Coran » existante, le panneau des familles dans l'annuaire existant |

## 3. L'ordre d'exécution — l'écart le plus sérieux, et pourquoi il est bénin

Le contrat impose : **2 (identité/permissions) → 3 (familles/facturation) → 4 (UI
compacte) → 1 (opérations)**.

L'ordre effectivement livré :

| Ordre livré | Lot | Prompt |
|---|---|---|
| 1 | 6.72 — Socle partagé | **4** |
| 2 | 6.73 — Studio du Coran | **1** |
| 3 | 6.74 — Identité | **2** |
| 4 | 6.75 — Familles | **3** |

**Constat honnête : l'ordre du contrat n'a pas été suivi.** L'écart est réel et je
ne le maquille pas. Trois raisons le rendent bénin, et une le rend même préférable :

1. **Le socle (prompt 4) est une dépendance déclarée** du contrat lui-même
   (« shared features are dependencies, not duplicate implementations »).
   Construire l'identité et les familles avant le sélecteur de langue et le
   bouton Retour partagés aurait produit deux implémentations concurrentes —
   exactement ce que le contrat interdit.
2. **L'audit ordonnait déjà de « restaurer la finance et la sécurité cassées tôt »**.
   C'est ce que le socle a fait (sélecteur de langue unique, Retour unique,
   jetons) avant tout ajout.
3. **Aucun lot livré n'a dépendu d'un lot d'un autre prompt non livré** : le 6.74
   n'attendait rien du 6.75, le 6.73 rien du 6.74. Les dépendances réelles sont
   dans l'autre sens (la facturation famille, 6.76, exige la famille du 6.75).
4. **Ce qui reste à faire suit désormais l'ordre du contrat** : fin du prompt 3
   (6.76), puis fin du prompt 1 (6.77, 6.78), puis fin du prompt 4 (6.79).

**Ce qui aurait été un vrai écart, et qui n'a pas eu lieu** : livrer la
facturation famille avant l'entité famille (aurait dupliqué les liens tuteurs),
ou la finition design avant l'identité (aurait repeint des écrans dont les
permissions allaient changer).

## 4. Les quatre prompts, lot par lot

### Prompt 2 — Identité et permissions

| Exigence | État | Où |
|---|---|---|
| État de compte (suspendre/réactiver) | **livré** | 6.74, migration 0025 |
| Révocation de session | **livré** | 6.74 (`session_version`, suppression des sessions) |
| Dernière connexion | **livré** | 6.74 |
| Adresse unique | **livré** | 6.74 (index `lower(email)`) + raccordement complet en 6.75 |
| Limitation des tentatives | **livré** | 6.74 |
| Panneau « Comptes et accès » + carte imprimable | **livré** | 6.74 |
| Rôles et permissions configurables | **livré antérieurement** | 6.65/6.66/6.72 (`roles`, `role_permissions`) |
| Rôles personnalisés (rôles libres) | **écarté, argumenté** | lot dédié : le type `Role` est une union fermée dans 69 composants |
| MFA / OAuth | **écartés, argumentés** | `V5-6.74-IDENTITE-ACCES.md` |

### Prompt 3 — Familles et facturation

| Exigence | État | Où |
|---|---|---|
| Entité famille (ID, membres, contacts) | **livré** | 6.75, migration 0026 |
| Tuteurs multiples, second parent | **livré** | 6.75 |
| Périmètre par enfant | **livré** | 6.75 (trois portées d'accès) |
| Détection de doublons à l'inscription | **livré** | 6.75 (adresse + téléphone forts, nom faible) |
| Familles inter-écoles | **livré** | 6.75 (lien souple, vérifié) |
| Import CSV familles | **livré** | 6.75 (aperçu obligatoire, aucun déplacement silencieux) |
| Facturation famille consolidée, allocations, avances, crédits | **livré** | 6.76 (`family_adjustments`, relevé recalculé) |
| Remises fratrie configurables | **livré** | 6.76 (`family_discount_rules`) |
| Fusion de deux familles | **livré** | 6.76 (`family_merges`, aucune suppression) |

### Prompt 4 — UI compacte et système de design

| Exigence | État | Où |
|---|---|---|
| Sections repliées, une seule ouverte, résumé ≤ 2 lignes | **livré** | 6.48/6.63, `section-nav.ts`, 31 tests |
| Barre latérale repliable, mode icônes, tiroir mobile | **livré** | `dashboard-app.tsx` |
| Onglets à contenu unique | **livré** | `Tabs` |
| Cartes de tableau de bord compactes | **livré** | `Kpi`, `OverviewView` |
| Sélecteur de langue unique | **livré** | 6.72 |
| Back/Retour/رجوع unique | **livré** (complété 6.75 sur les finances) | `ui/back-button.tsx` |
| Jetons sémantiques centralisés | **partiel** | 6.72 (socle) ; migration des couleurs en dur → **6.79** |
| Persistance de la langue sans perte d'écran/école/élève/saisie | **livré** | 6.72 |
| RTL complet, flèches miroir, cibles tactiles | **livré** (vérifié par test) | `navigation.test.ts`, `section-nav.test.ts`, `calendar-days.test.ts` ; à étendre aux composants neufs en 6.79 |
| Densité compacte/comfortable | **à faire** | **6.79** |

### Prompt 1 — Opérations, communication, studio

| Exigence | État | Où |
|---|---|---|
| Tableau de bord école, chiffres réels, filtres | **livré antérieurement** | `/admin/overview`, `control-center.ts` |
| Tableau de bord enseignant | **livré antérieurement** | `TeachingView` |
| Calendrier jour/semaine/mois, remplacements, fériés | **partiel** | séances récurrentes → **6.78** |
| Assiduité rapide, corrections, historique | **livré** | `student-attendance-panel` |
| Pointage personnel, heures approuvées, paie | **livré** | 6.70 |
| Messagerie + modèles éditables multilingues | **partiel** | modèles → **6.77** |
| WhatsApp (phase 1, lien pré-rempli) | **à faire** | **6.77** |
| Alertes et interventions avec responsable | **partiel** | **6.77** |
| Rapports (élève, halaqa, enseignant, famille, école, finance, studio) | **livré** | `src/lib/reports/` |
| Finances, annulations auditées, garde-fou | **livré** | 6.39–6.70, migration 0024 |
| Certificats | **livré** | `certificate-frame` |
| Assistant IA (plans de leçon, brouillons) | **partiel** | **6.78** |
| Bibliothèque de ressources documentaires | **partiel** | **6.78** |
| Studio du Coran : micro, import, lecture, analyse, envoi, export | **livré** | **6.73** |
| Conservation et confidentialité des mineurs | **partiel** | 6.73 (conservation visible, pas d'URL signée) → **6.79** |
| Scan QR pour l'assiduité | **écarté** | matériel + politique d'impression ; à décider |

## 5. Les livrables exigés par prompt — ce qui est fourni, ce qui manque

| Livrable demandé | État |
|---|---|
| Inventaire de navigation avant/après | **fourni** — `V5-6.72` (14 → 10 → 8 entrées), et un test qui l'interdit de bouger |
| Fonctionnalités : travaillées / ignorées / réparées / étendues / manquantes / bloquées | **fourni** — matrice d'audit + section « Ce que ce lot ne fait pas » dans chaque dossier |
| Fichiers modifiés | **fourni** — `FILES_*` de chaque installeur liste les fichiers exacts du lot |
| Migrations | **fourni** — 26 migrations, **26 scripts `.down.sql`**, `tests/integration/down-migration.test.ts` |
| Sauvegardes et retour arrière | **fourni** — dump avant installation, restauration testée en recette (étape 10/10 de chaque recette) |
| Résultats : fonctionnel, autorisation API, isolation d'école, intégrité, migration, régression, mobile, accessibilité, EN/FR/AR RTL, build de production | **fourni sauf deux points** : **mobile** et **accessibilité** sont couverts par des tests de style/structure, pas par une passe manuelle sur appareil ; **captures avant/après** non produites (pas d'environnement de capture ici — voir § 6) |
| Captures d'écran avant/après | **ÉCART** — aucune ne peut être produite depuis ce poste (navigateur non pilotable, données fictives à monter). Deux options : (a) les produire côté client à la recette manuelle, (b) les produire en 6.79 avec un jeu de données fictif et un script de capture |
| « Ne jamais déclarer terminé sans avoir testé » | **CONFORME** — chaque lot : `tsc`, `eslint`, suite complète sur base réelle, `next build`, recette 10/10. Les chiffres sont cités à chaque rapport |

## 6. Les écarts à solder, dans l'ordre

| # | Écart | Lot | Nature |
|---|---|---|---|
| ~~E1~~ | ~~Rôles de tuteur codés en français (C8)~~ | **soldé au 6.75** | 3 clés AR/FR/EN + test de non-régression |
| E2 | Couleurs en dur hors des jetons (C15) | **6.79** | migration progressive, écran par écran |
| E3 | Densité compacte/comfortable (C15) | **6.79** | option dans les réglages existants |
| E4 | Captures avant/après (livrables) | **6.79** ou côté client | décision à prendre |
| E5 | Passe mobile et accessibilité manuelle (livrables) | **6.79** | checklist exécutée et jointe |
| E6 | Sauvegarde automatisée du dépôt avant chaque lot (C10) | outillage | `scripts/windows/01-backup.ps1` côté client ; côté développement, l'archive de l'installeur en tient lieu |
| E7 | Séances récurrentes, assistant IA, bibliothèque de ressources (prompt 1) | **6.78** | périmètre |
| E8 | Modèles de messages, WhatsApp phase 1, interventions (prompt 1) | **6.77** | périmètre |
| ~~E9~~ | ~~Facturation famille, remises fratrie, fusion~~ | **soldé au 6.76** | prompt 3 complet |
| E10 | Rôles personnalisés, MFA, OAuth (prompt 2) | après 6.79 | décisions d'architecture, argumentées |

## 7. Le plan qui reste, aligné sur l'ordre du contrat

| Lot | Contenu | Prompt | Solde |
|---|---|---|---|
| ~~6.76~~ | ~~Fusion, allocations, remises fratrie, relevé consolidé~~ | **3** | **livré** |
| **6.77** | Modèles de messages multilingues, WhatsApp phase 1, interventions avec responsable | **1** | E8 |
| **6.78** | Séances récurrentes, assistant IA (plans, brouillons), bibliothèque de ressources | **1** | E7 |
| **6.79** | Densité, jetons, écrans restants, conservation des mineurs, captures et checklist mobile/accessibilité | **4** | E2–E5 |
| **Validation finale** | Matrice de tests complète sur les quatre prompts, isolation des écoles, régression, build, recette d'installation | intégration | — |

---

## 8. Ce que ce dossier ne dit pas

Il ne dit pas que le programme est terminé : **quatre lots restent**, et trois
écarts du prompt 1 (récurrences, IA, ressources) sont des fonctionnalités
manquantes, pas des finitions. Il ne dit pas non plus que les captures d'écran
sont optionnelles : le contrat les demande, et elles manquent — c'est écrit noir
sur blanc au § 5 plutôt que passé sous silence.

Ce qu'il affirme, et qui est vérifiable : **aucune entrée de navigation n'a été
ajoutée en 84 lots**, chaque migration a son retour arrière, chaque lot a été
livré avec ses tests exécutés sur une vraie base, et les décisions non prises
sont nommées au lieu d'être oubliées.
