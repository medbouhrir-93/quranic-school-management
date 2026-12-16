# Guide d'installation — Lot V5-BATCH-3.2 (Windows)

Module : **Gestion scolaire et permissions**, lot 3 — feuille hebdomadaire des heures
enseignants, relevé mensuel imprimable, journal des corrections de paie — pour
**Otrojah** et **Ahl Al-Quran**.

Ce lot **complète** les lots 1 et 2 déjà installés. Il réapplique 0001 et 0002 (sans effet
si elles sont déjà passées) puis ajoute la migration 0003.

Ton projet local reste la source de vérité : l'installateur écrit **uniquement** les
fichiers listés, ne touche jamais `.env.local`, et sauvegarde tout avant de modifier.

---

## 0. Ce qui change dans la version 3.2

Cette version corrige le retour d'usage des 24 novembre : **un enseignant ajouté dans
« Enseignants & employés » n'apparaissait pas dans « Présence des enseignants »**, alors
que la paie le voyait. Cause : la présence est indexée sur le compte utilisateur
(`users.id`), que ce formulaire ne créait pas ; la paie, elle, pointe la fiche `staff`.
Le détail complet est dans `docs/V5-3-2-REPERTOIRE-ENSEIGNANTS.md`.

Ce qui change concrètement :

1. **Un enseignant ajouté est immédiatement visible** dans la présence, la feuille
   hebdomadaire et le relevé. Le compte nécessaire est rattaché (ou créé) tout seul.
   Ce compte ne permet pas de se connecter : il sert d'identité pour les heures.
2. **La migration 0004 rattrape les enseignants déjà saisis** avant cette version
   (aucune donnée supprimée, le script `down` est non destructif).
3. **Classe ⇄ enseignant liés dans les deux sens** : choisir une classe affiche son
   enseignant, choisir un enseignant restreint les classes à la sienne (ou la
   sélectionne). Les listes sont annotées (« CM1 — Oustad Youssef »).
4. **Statuts hérités tolérés** : `Active`, `active`, `NULL` ou vide ne cachent plus un
   enseignant ; seuls `inactive / archived / left / terminated / suspended…` sont écartés.
5. **Ahl Al-Quran** : un utilisateur promu par une Halaqa est reconnu comme enseignant,
   et plusieurs enseignants par Halaqa sont gérés (le correctif s'applique aux deux
   écoles).
6. **Bannière de rattrapage** dans le panneau si un enseignant n'a pas d'e-mail
   exploitable, avec le bouton « Créer / lier les comptes maintenant » (journalisé).

Rappels du correctif 3.1, toujours inclus : 0003 supprime l'unicité héritée du lot 1 sur
`teacher_replacements` (cause de l'échec de la v3.0), l'API répond un 409 explicite si une
base n'a pas 0003, et l'annulation en cas d'échec ne touche qu'aux migrations créées par
l'exécution en cours.

Le nombre de tests passe de 120 à **129**.

---

## 1. Préparation (une seule fois)

1. Télécharge `v5_3_2.py` depuis l'espace de travail
   (bouton de téléchargement du fichier) et place-le ici :

   ```
   C:\Projects\Quranic-School-Archives\v5_3_1.py
   ```

2. Vérifie que Python 3 est présent. Dans **CMD** :

   ```bat
   py -3 --version
   ```

   Si la commande échoue : installe Python depuis python.org en cochant
   « Add python.exe to PATH », puis rouvre le terminal.

3. Arrête le serveur de développement (`Ctrl+C` dans la fenêtre `npm run dev`)
   et ferme les outils qui pourraient verrouiller des fichiers (VS Code peut rester ouvert).

---

## 2. Commande unique à exécuter

Ouvre **CMD** (pas PowerShell) et lance exactement ceci :

```bat
py -3 "C:\Projects\Quranic-School-Archives\v5_3_1.py" --project "C:\Projects\Quranic-School-Management" --archive "C:\Projects\Quranic-School-Archives" --pg-bin "C:\Program Files\PostgreSQL\18\bin"
```

Le script demande une seule confirmation (`O` + Entrée), puis enchaîne les 9 étapes :

| Étape | Contenu |
| --- | --- |
| 1 | Vérifie la structure du projet (package.json, src/db, src/app) et la version de Node |
| 2 | Contrôle la compatibilité des 62 fichiers (identique / nouveau / diverging / manquant) |
| 3 | Sauvegarde les fichiers **et** la base dans `Quranic-School-Archives\v5_batch_3.2_<horodatage>` |
| 4 | Écrit les fichiers aux bons endroits |
| 5 | Applique `0001`, `0002`, `0003` puis `0004_v5_teacher_accounts.sql` (transactionnel, rejouable) |
| 6 | Vérifie la base en lecture seule (tables, index, colonnes, colonnes de dérogation, index du lot 3) |
| 7 | `tsc --noEmit`, ESLint sur les fichiers du lot (bloquant) puis sur tout le dépôt (informatif), `next build` |
| 8 | `vitest run` : 129 tests sur une base jetable `quranic_school_v5_test` |
| 9 | Bilan + rapport ; en cas d'échec : annulation **des seules migrations créées par cette exécution** (celles déjà présentes sont conservées) puis restauration des fichiers |

### Variantes utiles

```bat
:: analyser sans rien modifier
py -3 "C:\Projects\Quranic-School-Archives\v5_3_1.py" --dry-run

:: sans les tests ni le build (installation rapide, ex. dépannage)
py -3 "...\v5_3_1.py" --skip-tests --skip-build

:: autre nom de base
py -3 "...\v5_1.py" --db-name quranic_school
```

`--help` liste toutes les options.

---

## 3. Ce que tu dois voir à la fin

```
  [OK]    Installation terminée sans échec

  Démarrer l'application :  npm run dev   (http://localhost:3000)
  Sauvegardes           :  C:\Projects\Quranic-School-Archives\v5_batch_3.2_2026...
  Rapport               :  ...\RAPPORT-EXECUTION.md
```

Puis :

1. `cd C:\Projects\Quranic-School-Management`
2. `npm run dev`
3. Dans l'application :
   - **Otrojah → Scolarité → Feuille & relevé** : onglets *Semaine / Mois / Corrections*.
     Déclarer 2 h un lundi, puis vérifier la grille et le total.
   - **Mois** : choisir un mois, contrôler le statut de paie, cliquer **Imprimer / PDF**.
   - **Corrections** : demander une correction côté enseignant, puis l'appliquer côté direction
     avec un motif (refus attendu si la paie du mois est payée).
   - **Otrojah → Scolarité → Remplacements** : bascule *Liste / Calendrier*, bouton
     **Vérifier les chevauchements** avant d'enregistrer.
   - Essayer de déléguer deux classes au même remplaçant sur la même période : le refus
     doit être explicite, avec la liste des conflits.
   - **Journal d'audit** : filtrer par « Paiements », puis par action `create` ; ouvrir
     « voir le détail » sur une ligne ; cliquer **Charger la suite**.
   - Modifier un élève (nom) : l'entrée d'audit ne doit contenir **que** le champ changé.

---

## 4. Vérifier par toi-même (facultatif)

```bat
cd C:\Projects\Quranic-School-Management
npx tsc --noEmit
npm test
```

Dans pgAdmin / psql :

```sql
SELECT indexname FROM pg_indexes WHERE schemaname='public'
  AND indexname IN ('teacher_attendance_idempotency_unique',
                    'teacher_replacement_active_window_idx',
                    'teacher_replacement_calendar_idx',
                    'school_audit_action_idx',
                    'teacher_attendance_correction_idx',
                    'teacher_attendance_week_idx',
                    'teacher_payroll_period_idx',
                    'aq_attendance_halaqa_student_date_unique');

-- Les quatre colonnes de dérogation (lot 2) :
SELECT column_name FROM information_schema.columns
 WHERE table_schema='public' AND table_name='teacher_replacements'
   AND column_name LIKE 'overlap_override%';
```

---

## 5. En cas de problème

| Symptôme | Action |
| --- | --- |
| « pg_dump/psql introuvables » | ajoute `--pg-bin "C:\Program Files\PostgreSQL\18\bin"` |
| « DATABASE_URL introuvable » | vérifie que `.env.local` contient `DATABASE_URL=postgresql://user:motdepasse@localhost:5432/quranic_school` |
| « La base ne contient pas teacher_attendance » | mauvais `--db-name` : rien n'a été modifié |
| Échec `next build` ou tests | les fichiers sont restaurés automatiquement ; envoie-moi le contenu de `RAPPORT-EXECUTION.md` |
| Retour arrière manuel | `powershell -ExecutionPolicy Bypass -File scripts\windows\05-rollback.ps1 -DbName quranic_school` puis restaure `.../db/pre-v5.dump` avec `06-restore-db.ps1` |

Aucun mot de passe n'est affiché ni journalisé : la connexion provient de `.env.local`.

---

## 6. Après installation

- `DEV-MANIFEST.md` et `DEV-MANIFEST.json` sont créés / mis à jour à la racine du projet :
  version installée, fichiers modifiés, migrations, tests, prochain lot.
- Chaque exécution crée un dossier d'archive horodaté (fichiers + dump complet + schéma pré-V5 + rapport).
- Le lot suivant prévu est indiqué dans le manifeste :
  **V5 lot 2 — audit étendu, calendrier des remplacements, contrôles de chevauchement**.
