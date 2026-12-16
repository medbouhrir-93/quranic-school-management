# V5-6.12 — Le registre de présence devient lisible : export et statistiques

## Le manque, en une phrase

Jusqu'ici on pouvait **saisir** les présences, jamais les **relire** : aucune route
de lecture n'existait. Un parent qui demandait « combien d'absences en novembre ? »
obligeait la direction à compter à la main.

## Ce que le lot ajoute

**`GET /api/attendance/export?period=2026-11&classId=12`** — un CSV du mois :

| Période | Élève | Classe | Présences | Retards | Absences | Absences justifiées | Jours renseignés | Taux (%) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |

Une ligne par élève, une ligne **TOTAL**, et un fichier UTF-8 (BOM) qui s'ouvre
directement dans Excel.

Bouton **« Export month (CSV) »** dans le registre de présence : il prend le mois
du jour affiché et la classe affichée.

## Les règles, et pourquoi elles sont ainsi

- Un **retard** compte comme une présence dans le taux, mais reste compté à part :
  un retard n'est pas une absence, et il ne doit pas disparaître.
- Une **absence justifiée** reste une absence, distinguée de l'injustifiée.
- Un **jour sans saisie** ne devient jamais une absence. Le taux porte sur les
  jours réellement renseignés ; inventer des absences à partir d'un oubli de
  saisie serait faux, et injuste pour l'élève.
- Un **élève archivé** reste dans l'historique : ses présences passées existent.

## Les droits

- **Direction** : toutes les classes.
- **Enseignant** : uniquement les classes où il enseigne **réellement**,
  remplacements actifs compris. Une classe hors de son périmètre est **refusée**
  (403) et non silencieusement retirée : une omission silencieuse ferait croire à
  un mois sans données.
- **Élève, parent, assistant** : rien (403).
- Chaque export est **journalisé** (`school_audit_log`, action `attendance.export`) :
  un fichier nominatif qui sort du système doit laisser une trace.

## Vérifications

- `tsc --noEmit` : aucune erreur.
- ESLint sur les fichiers du lot : aucun problème.
- `npx vitest run` : **231 tests passés, 1 ignoré**, dont 12 nouveaux :
  - 7 tests unitaires sur la comptabilité (retard ≠ absence, jour vide, élève
    archivé, échappement CSV, bornes de mois bissextile) ;
  - 5 tests d'intégration sur les droits (période invalide, élève refusé,
    direction, classe hors périmètre refusée, journalisation).

## Étapes

1. Poser `install_v5_6_12.py` à la racine du projet.
2. Fermer le serveur (`Ctrl+C`).
3. Lancer `python install_v5_6_12.py`, puis taper `O`.
4. Étape 8 : 231 tests.
5. Ouvrir *Gestion scolaire* → registre de présence → choisir une classe et un
   jour → **Export month (CSV)** : le fichier doit s'ouvrir dans Excel avec les
   totaux.
