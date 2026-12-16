# V5-6.26 — Les présences d'un mois, à l'écran

**Lot :** V5-6.26 · **Version installée :** `V5-BATCH-6.26` · **Précédent :** V5-6.25 (lint propre)
**Base de données :** **aucune modification.**

Le registre de présence se **saisissait** (V5.4), s'**exportait** en CSV (V5-6.12) et
**notifiait** les familles (V5-6.13). Il manquait le geste le plus courant : **regarder**.
Répondre à « combien d'absences en novembre, et qui ? » obligeait encore à ouvrir le CSV
dans un tableur.

---

## Ce que l'écran montre

Nouvel onglet **« Statistiques de présence »** (direction et enseignants) :

- un **mois** et une **classe** (ou « toutes mes classes ») ;
- quatre compteurs : taux de présence, absences, absences justifiées, retards ;
- un **tableau par classe** (élèves, jours renseignés, absences, taux) quand plusieurs
  classes sont affichées ;
- un **tableau par élève**, trié du plus absent au moins absent — l'ordre dans lequel on
  veut les voir, pas l'ordre alphabétique ;
- un encadré **« à surveiller ce mois »** nommant les élèves concernés ;
- le lien **d'export CSV du même mois**, à côté : on regarde ici, on imprime là.

Les conventions sont celles du rapport existant, sans réinvention :

| Cas | Traitement |
|---|---|
| Retard | compté comme une **présence** dans le taux, mais affiché à part |
| Absence justifiée | reste une **absence**, distinguée de l'injustifiée |
| Jour **sans saisie** | ne compte **ni** présence **ni** absence — le taux porte sur les jours renseignés |
| Classe sans aucune présence | apparaît quand même, avec un taux **vide** (—), jamais « 0 % » |

---

## Ce que la route garantit

`GET /api/attendance/report?period=2026-11[&classId=12]`

- **Le périmètre est celui de l'export**, à l'identique : la direction voit tout, un
  enseignant voit ses classes (remplacements actifs compris), et une classe hors périmètre
  est **refusée (403)** — jamais silencieusement retirée de la réponse, ce qui laisserait
  croire qu'elle est vide.
- **Une famille n'obtient rien** : le registre d'une classe entière ne la regarde pas.
- **Les chiffres sont ceux du CSV** : les deux passent par la même fonction pure
  (`buildMonthlyReport`). Un chiffre ne peut pas diverger entre l'écran et le fichier.

---

## Vérifications

- **5 tests unitaires** sur les totaux par classe : élève compté une seule fois, taux
  identique à celui du rapport (retard = présence), classe sans présence avec taux vide,
  tri stable, école vide.
- **7 tests HTTP** : période invalide (400), famille et visiteur refusés (403), chiffres
  exacts du mois, classe vide, **enseignant limité à ses classes**, **classe hors périmètre
  refusée**, identifiant de classe absurde.
- Campagne complète : **513 tests passés / 1 ignoré** (514), 35 fichiers verts.
- `eslint --max-warnings=0`, `tsc --noEmit`, `next build` : propres.

**Recette installeur :** 9/9, `0` test marqué `[harness]`.

---

## Retour arrière

Aucune migration. Deux fichiers ajoutés (la route et le panneau), quatre modifiés ; les
versions précédentes sont sauvegardées par l'installeur. Retirer l'onglet suffit à revenir
à l'état d'avant : rien n'a été déplacé en base.
