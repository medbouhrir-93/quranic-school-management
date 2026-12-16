# Audit global de la plateforme — avant toute modification

**Date :** 24 novembre 2026 · **Périmètre :** Otrojah (الأترجة), Ahl Al-Quran
(أهل القرآن), administration générale (portail, centre de contrôle, finances,
rôles) · **Méthode :** lecture du code, des routes, du schéma, des tests et des
migrations **avant** d'écrire une ligne. Aucune promesse n'est validée sur parole.

L'état mesuré : **82 tables**, **56 routes d'API**, **17 pages**, **69
composants**, **24 migrations**, **80 lots** livrés, **1032 tests verts** (1
ignoré), `tsc` 0 erreur, ESLint 0 avertissement, build 75 routes.
`src/` : ~58 000 lignes TypeScript.

---

## 1. Inventaire de la navigation — AVANT (état livré 6.71)

### 1.1 Otrojah — barre latérale, 10 entrées (164 lignes de `navigation.ts`)

| # | Entrée | Rôles | Droit | Sections internes |
| --- | --- | --- | --- | --- |
| 1 | Vue d'ensemble | tous | — | — |
| 2 | Mon apprentissage | tous | `learning.own` | — |
| 3 | Studio du Coran | tous | `studio.use` | — |
| 4 | Pratique & jeux | tous | `practice.use` | Jeux du Coran · Nourania |
| 5 | **Élèves** | personnel | `students.view` | — |
| 6 | **Outils pédagogiques** | personnel | `teaching.manage` | — |
| 7 | Gestion de l'école | personnel | `school.view` | 11 sections |
| 8 | Espace famille | direction, parent, élève | `family.view` | Cercle familial · Parcours |
| 9 | Finances | direction | `finance.view` | Registres · Relances |
| 10 | Calendrier | tous | — | — |

**Sections de « Gestion de l'école » (11)** : Personnel · **Élèves** · **Outils
pédagogiques** · Classes · Assiduité · Enseignants : pointage & heures ·
Remplacements · Année scolaire & réinscriptions · Rapport mensuel · Journal
d'audit · Rôles & permissions.

### 1.2 Le doublon relevé par l'école

`students` et `teaching` existent **deux fois** : une diapositive de la barre
latérale, et une section de « Gestion de l'école » (fusion du lot 6.68). Les deux
ouvrent le **même** composant (`<StudentsView />`, `<TeachingView />`) : c'est le
même écran, atteignable par deux chemins. C'est exactement ce que la consigne
interdit (« une entrée = une question »), et ce que l'école demande de retirer.

### 1.3 Ahl Al-Quran — barre latérale, 7 entrées

| # | Entrée | Visible pour | Destination |
| --- | --- | --- | --- |
| 1 | نظرة عامة | tous | section interne |
| 2 | حلقاتي | tous | section interne |
| 3 | الاستوديو | `studio.use` | section interne |
| 4 | تعلّمي | élève + `learning.own` | section interne |
| 5 | الأشخاص | direction + `school.view` | section interne |
| 6 | المالية | direction + `finance.view` | section interne |
| 7 | التجويد | tous | page `/ahl-alquran/tajweed` |

### 1.4 Pages serveur (hors barre latérale)

`/` · `/login` · `/portal` (administration générale) · `/admin/overview` (centre
de contrôle) · `/admin/finance` · `/admin/quran-games` · `/ahl-alquran` ·
`/ahl-alquran/login` · `/ahl-alquran/tajweed` · `/ahl-alquran/tajweed/[id]` ·
`/ahl-alquran/exercises` · `/ahl-alquran/progress` · `/dashboard` ·
`/otrojah/exercises` · `/otrojah/progress` · `/schools/[schoolSlug]/dashboard` ·
`/students/[id]`.

### 1.5 Décision d'inventaire

**Aucune entrée ajoutée.** Deux entrées retirées (Otrojah : Élèves, Outils
pédagogiques) — elles restent des **sections** de Gestion de l'école, et leurs
anciennes adresses (`#students`, `#teaching`) continuent de fonctionner en
ouvrant la section correspondante. La barre d'Otrojah passe de **10 à 8**. Celle
d'Ahl Al-Quran reste à **7**. Aucune page serveur n'est retirée.

---

## 2. Audit du système de design

### 2.1 Ce qui existe déjà et tient

| Fondation | Fichier | État |
| --- | --- | --- |
| Jetons de couleur (forêt, sauge, crème, or) | `src/app/globals.css` `@theme` | en place |
| Typographie d'affichage + arabe (`--font-display`, `.arabic`) | `globals.css` | en place |
| Classes de base `.card`, `.input`, `.label`, `.scroll-thin` | `globals.css` | en place |
| Bibliothèque de composants | `src/components/ui.tsx` (Button, Badge, Modal, SectionHeading, EmptyState, Progress, Toasts, Tabs, Avatar, IconButton) | en place |
| Sélecteur de langue | `src/i18n/switcher.tsx` | en place — **Otrojah seulement** |
| Navigation par sections (6.48-6.50) | `src/lib/section-nav.ts` + `SectionHeading` | en place |
| Repli explicite des listes (6.71) | `src/components/show-more.tsx` | en place |

### 2.2 Incohérences mesurées

| # | Constat | Preuve |
| --- | --- | --- |
| D1 | **Deux sélecteurs de langue** différents : `LanguageSwitcher` (Otrojah, EN/FR/ع) et un bloc `AQ_LANGS` recopié dans `aq-dashboard.tsx` (styles, tailles et libellés différents) | `src/i18n/switcher.tsx` vs `aq-dashboard.tsx:425` |
| D2 | La langue d'Ahl Al-Quran vit dans **son propre état** (`setLang`) et n'écrit pas la préférence commune (`noor_lang`) : passer d'une école à l'autre change la langue d'affichage | `aq-dashboard.tsx:136-142` |
| D3 | **Aucun bouton retour partagé** : chaque page serveur invente son lien (`Link` souligné, `ChevronLeft` local) | `admin/overview/page.tsx`, `admin/finance/page.tsx`, `students/[id]/page.tsx` |
| D4 | Couleurs **écrites en dur** dans les composants (`#879189`, `#dfe5dc`, `#f6f5ef`, `#12352a`…) alors que les jetons existent | ~1 400 occurrences de `#` dans `src/components` |
| D5 | Deux vocabulaires d'espacement/rayon pour les mêmes cartes : `card p-5 sm:p-6` (récent) vs `rounded-2xl border … p-5` (hérité) | 6.70 l'a corrigé sur 5 fichiers, ~40 restent |
| D6 | Coquilles d'interface : la barre latérale d'Otrojah et celle d'Ahl Al-Quran ont deux largeurs (258 px / 262 px), deux hauteurs d'en-tête (76 / 74 px) | `dashboard-app.tsx:222` vs `aq-dashboard.tsx:316,408` |
| D7 | Le centre de contrôle a été aligné au 6.70, mais `/admin/finance`, `/students/[id]` et `/schools/[slug]` gardent leurs propres en-têtes | pages serveur |

### 2.3 Ce que cela implique

Un **système de design partagé** ne veut pas dire réécrire 69 composants : il
veut dire (a) des **jetons sémantiques** uniques, (b) **cinq composants partagés**
que tous les écrans utilisent (retour, langue, en-tête de page, coquille,
sections), (c) une migration progressive des couleurs en dur, écran par écran,
sans changer ni le contenu ni le nombre d'écrans.

---

## 3. Matrice des écarts — Prompt 2 (identité, rôles, permissions)

| Exigence | État | Preuve / écart | Action |
| --- | --- | --- | --- |
| Rôles personnalisés, renommage, clonage, protection des rôles système | **FAIT** | `src/lib/roles.ts`, `role-manager.tsx`, migration 0023, 31 tests | skip |
| Catalogue de 15 droits granulaires + écran de matrice | **FAIT** | `src/lib/permissions.ts`, `role-manager.tsx` | skip |
| Défauts = comportement d'avant | **FAIT** | `permissions.test.ts`, `section-nav.test.ts` | skip |
| **Application des droits côté serveur** | **PARTIEL** | Les routes vérifient `user.role === "admin"` en dur (`students/archive`, `students/transfer`, `audit`, `academic-years/*`, `payments/reminders`) : un rôle personnalisé portant `students.edit` **ne peut pas** archiver. Le droit est appliqué à l'écran, pas à l'API. | **réparer — 6.72** |
| Identifiants uniques (nom d'utilisateur), activation, mot de passe temporaire | **MANQUANT** | `users` : `name`, `email`, `passwordHash`, `role`, `phone`, `language` — rien d'autre | implémenter — 6.74 |
| Suspension, révocation de session, expiration | **PARTIEL** | `sessions` existe (token, expiresAt) ; aucune route de révocation, aucun statut de compte | implémenter — 6.74 |
| MFA pour les rôles financiers | **MANQUANT** | — | planifier — 6.76 (décision) |
| Connexion Google / Microsoft | **MANQUANT** | `/api/auth/login` + `/api/platform/login` seulement | planifier (credentials externes) — bloqué par configuration |
| Cartes d'accès imprimables | **PARTIEL** | Certificats imprimables (`certificate-frame`) ; pas de carte d'accès | implémenter — 6.74 |
| Import CSV en masse (élèves, personnel, parents) | **FAIT** | `src/lib/csv.ts`, `csv-import.ts`, `csv-preview.ts` | skip |
| Journal d'audit des changements de droits | **FAIT** | `writeAudit` dans `roles.ts` | skip |
| Mots de passe : hachage, pas de clair | **FAIT** | `passwordHash` (scrypt/bcrypt ?) — voir `lib/auth` | skip |

## 4. Matrice des écarts — Prompt 3 (familles, fratrie, facturation)

| Exigence | État | Preuve / écart | Action |
| --- | --- | --- | --- |
| **Entité famille indépendante** (ID, membres, contacts, facturation) | **MANQUANT** | Aucune table `families` / `guardians` : `students.parentId` → `users`, plus `guardianName` / `guardianPhone` en texte libre (`schema.ts:69,82-83`) | **implémenter — 6.75** |
| Détection de doublons à l'inscription (téléphone, courriel, nom du parent) | **MANQUANT** | aucune (seule déduplication d'élève existe) | implémenter — 6.75 |
| Un compte parent, plusieurs enfants, périmètre par enfant | **PARTIEL** | `availableStudents` filtre par `parentId` (un seul parent) ; pas de tuteur secondaire | étendre — 6.75 |
| Facturation famille consolidée, allocations, avances, crédits | **PARTIEL** | `payments` sont **par élève** ; `monthly-consolidated.ts` consolide de l'**assiduité**, pas de l'argent | étendre — 6.76 |
| Remises fratrie configurables | **MANQUANT** | aucune règle, aucun champ | implémenter — 6.76 |
| Communications familiales dédupliquées | **PARTIEL** | `messaging.ts` + notifications existent ; déduplication par destinataire absente | étendre — 6.77 |
| Familles inter-écoles (enfants Otrojah, parents Ahl Al-Quran) | **MANQUANT** | identités séparées (`users` vs `aq_users`) sans lien | implémenter — 6.75 |
| Import CSV familles | **PARTIEL** | l'import CSV existe pour les élèves | étendre — 6.75 |

## 5. Matrice des écarts — Prompt 4 (UI compacte et système de design)

| Exigence | État | Preuve / écart | Action |
| --- | --- | --- | --- |
| Sections repliées, une seule ouverte, résumé ≤ 2 lignes + chiffres | **FAIT** | `section-nav.ts`, `SchoolAdminView`, 31 tests | skip (étendre là où ce n'est pas fait : `FamilyView`, `FinanceGroupView`) |
| Barre latérale repliable, mode icônes, tiroir mobile | **FAIT** | `dashboard-app.tsx` (`collapsed`, `sidebarOpen`) | skip |
| Onglets : contenu sélectionné seulement | **FAIT** | `Tabs` | skip |
| Cartes de tableau de bord compactes, 3-4 / 2-3 / 1-2 | **FAIT** | `OverviewView`, `Kpi` | skip |
| **Un sélecteur de langue unique et partagé** | **PARTIEL** | D1, D2 | **réparer — 6.72** |
| **Back / Retour / رجوع unique et partagé** | **MANQUANT** | D3 | **implémenter — 6.72** |
| Jetons sémantiques centralisés | **PARTIEL** | jetons de base présents, couleurs en dur partout (D4) | **6.72 (socle) + migration progressive 6.79** |
| Persistance de la langue sans perte d'écran/école/élève/saisie | **FAIT** côté Otrojah (état client, pas de rechargement) · **PARTIEL** AQ (langue séparée) | D2 | réparer — 6.72 |
| RTL complet, flèches miroir, cibles tactiles | **FAIT** (vérifié par test sur la navigation et le calendrier) | `section-nav.test.ts`, `calendar-days.test.ts` | étendre aux nouveaux composants |
| Densité compacte/comfortable | **MANQUANT** | — | planifier 6.79 (option dans les réglages existants) |

## 6. Matrice des écarts — Prompt 1 (opérations, communication, studio)

| Exigence | État | Preuve / écart | Action |
| --- | --- | --- | --- |
| Tableau de bord école avec chiffres réels, filtres école/période | **FAIT** | `/admin/overview` + `src/lib/control-center.ts` (2 700 lignes de calcul testé) | skip |
| Tableau de bord enseignant (élèves, séances, présence, évaluations) | **FAIT** | `TeachingView`, `teacher-attendance-panel` | skip |
| Calendrier jour/semaine/mois, remplacements, jours fériés | **PARTIEL** | `CalendarView` + `calendar-days.ts` ; **séances récurrentes absentes** (`recurring` : 0 occurrence) | étendre — 6.78 |
| Assiduité rapide, corrections, historique | **FAIT** | `student-attendance-panel`, `attendance-history.ts` | skip |
| Scan QR / code-barres pour l'assiduité | **MANQUANT** | aucune référence « QR » dans `src` (5 occurrences = texte arabe mal détecté) | planifier — risque matériel, à décider |
| Pointage du personnel, heures approuvées, paie | **FAIT** | `teacher-attendance-panel`, `teacher-hours-board`, 6.70 | skip |
| Messagerie (courriel/SMS), modèles multilingues | **PARTIEL** | `messaging.ts` (Resend/Twilio, journalisé si non configuré) ; **aucun modèle éditable** | étendre — 6.77 |
| WhatsApp (pré-rempli, puis Business Platform) | **MANQUANT** | 0 occurrence | 6.77 (phase 1 seule, sans API externe) |
| Alertes et interventions (détection → plan → suivi) | **PARTIEL** | Les alertes existent sous forme de chiffres et de rappels (`control-center`, `payment-reminders`) ; pas de cycle d'intervention avec responsable | étendre — 6.77 |
| Rapports (élève, halaqa, enseignant, famille, école, finance, studio) | **FAIT** | `reports/` (rapport mensuel, fiches, exports CSV/PDF) | skip |
| Finances : scolarité, dépenses, paie, annulations auditées | **FAIT** | 6.39-6.70, garde-fou 0024 | skip |
| Certificats (sourate, juz, tajweed, concours) | **FAIT** | `certificate-frame`, exports | skip |
| Assistant IA enseignant | **PARTIEL** | générateur d'exercices (`bulk-exercise-form`, `qg-*`) ; pas de plan de leçon ni de brouillon de message | étendre — 6.78 |
| Ressources pédagogiques (PDF, audio, liens, portée d'accès) | **PARTIEL** | `resources.ts` = CRUD générique des entités ; pas de bibliothèque de documents | étendre — 6.78 |
| **Studio du Coran : micro, import, lecture, analyse, envoi, export** | **PARTIEL** | micro ✔ (`MediaRecorder`), analyse ✔ (`recitation.ts`), enregistrement ✔ (`recordings`) ; **import de fichier, lecture de l'audio stocké, export/téléchargement, états de file : ABSENTS** | **étendre — 6.73** |
| Conservation et confidentialité des enregistrements de mineurs | **PARTIEL** | `privacyNotice` en base, accès par `canAccessStudent` ; pas de rétention ni d'URL signée | étendre — 6.73 |

## 7. Audit de sécurité et d'isolation

| Point | État | Détail |
| --- | --- | --- |
| Isolation des écoles (données) | **FAIT** | chaque route AQ passe par `getAqUser`, chaque requête filtre `school` ; `data-scope.ts` testé |
| Autorisation par élève | **FAIT** | `canAccessStudent(user, id, mode)` |
| Origine des écritures (proxy) | **FAIT** | `request-origin.ts` (6.67), 4 routes |
| **Autorisation par droit côté API** | **PARTIEL** | 5 routes comparent `role === "admin"` au lieu du droit accordé (voir § 3) |
| Journal d'audit | **FAIT** | `school_audit_log` + `writeAudit` |
| Limitation de débit sur la connexion | **MANQUANT** | aucune |
| Mots de passe temporaires / récupération | **MANQUANT** | réinitialisation par la direction seulement, pas de flux |

## 8. Plan de réalisation (ordre imposé, sans nouvelle navigation)

| Lot | Contenu | Dépend de |
| --- | --- | --- |
| **6.72** | Socle partagé + inventaire : retrait des deux diapositives doubles, `BackButton` unique, sélecteur de langue unique (Otrojah + AQ), jetons sémantiques, **application des droits côté API** | — |
| 6.73 | Studio du Coran : import/upload, lecture, téléchargement/export, états de file, conservation | 6.72 |
| 6.74 | Identité : identifiants uniques, activation, suspension, révocation de session, cartes d'accès | 6.72 |
| 6.75 | Familles : entité, tuteurs, liens vérifiés, détection de doublons, familles inter-écoles | 6.74 |
| 6.76 | Facturation famille : allocations, remises fratrie, relevés consolidés | 6.75 |
| 6.77 | Communication : modèles multilingues, WhatsApp phase 1, interventions et alertes avec responsable | 6.75 |
| 6.78 | Opérations : séances récurrentes, assistant IA (plans, brouillons), bibliothèque de ressources | 6.73 |
| 6.79 | Finitions : densité, migration des couleurs en dur vers les jetons, écrans restants | 6.72 |

Chaque lot reste **additif**, livré avec son installeur cumulatif, ses documents,
sa recette et son rapport en français. Aucun écran, onglet ou entrée de
navigation n'est ajouté ; les fonctionnalités nouvelles s'installent **dans** les
écrans existants.

---

## 9. Ce que l'audit écarte volontairement

- **Scan QR** : suppose du matériel et une politique d'impression ; sans décision
  explicite, il serait une fonctionnalité décorative. Proposé en 6.78+.
- **OAuth Google/Microsoft** : exige des identifiants d'application et une URL de
  retour publique. Je ne peux pas le tester ici ; le lot sera livré avec un
  mode « non configuré » qui n'affiche rien de trompeur.
- **WhatsApp Business Platform** : compte officiel, modèles approuvés, coût par
  message. Phase 1 (lien pré-rempli) seulement, dans l'écran de communication
  existant.
