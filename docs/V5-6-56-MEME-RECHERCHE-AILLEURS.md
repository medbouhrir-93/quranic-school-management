# V5-6.56 — La même recherche, dans les autres registres

**Lot** `V5-6.56` · **Installeur** `install_v5_6_57.py` · **Migration** aucune.

---

Le module `lib/table-page` (recherche insensible aux accents, tous les mots exigés,
vingt lignes par page, page jamais vide) n'était branché que sur les registres
financiers. Trois autres listes grandissent avec les années scolaires et n'avaient
rien : elles y passent.

## 1. L'annuaire des élèves — `views/students.tsx`

**Avant** : `name.includes(search.toLowerCase())` sur le nom et le numéro
d'admission. Deux mots (« amina ndiaye ») ne trouvaient rien ; « amel » ne trouvait
pas « Amélie » ; et les cent quatre-vingts élèves s'affichaient d'un bloc.

**Maintenant** : recherche commune (accents ignorés, tous les mots exigés, nom +
numéro + niveau), filtres de classe et de niveau conservés, **vingt élèves par
page** avec compteur et flèches. Les filtres ramènent aussi à la première page :
changer de classe en restant page 6 affichait une page vide.

## 2. L'historique des présences — `attendance/student-attendance-panel.tsx`

**Avant** : `.slice(0, 40)` en version longue, `.slice(0, 6)` en version compacte.
L'écran s'arrêtait donc à quarante jours **sans le dire** : une absence de mars
disparaissait de l'écran, et la famille n'avait aucun moyen de savoir qu'il y avait
plus. C'était la pire des trois situations : pas une erreur, un silence.

**Maintenant** : tous les jours sont là, cherchables (date, type, note, motif de
justification), vingt par page (six en compact), avec le compteur exact des jours
enregistrés et « aucun résultat pour cette recherche » quand la recherche ne rend
rien. Les totaux du haut (présences, retards, absences, taux) n'ont pas bougé : ils
se calculent sur tout l'historique, pas sur la page.

## 3. Les paiements de l'autre école — `finance/person-finance.tsx`

L'historique d'une personne (scolarité pour Ahl Al-Quran, rémunération pour les
enseignants) affichait tout d'un coup. Il se cherche (montant, période, échéance,
statut, numéro de reçu) et se feuillette par vingt. Libellés en trois langues,
message « aucun résultat » compris.

## 4. Ce que ça ne change pas

Aucune écriture, aucun total, aucune règle métier : uniquement l'affichage. Les
montants « total / payé / restant », les taux de présence et les compteurs du haut
restent calculés sur l'ensemble, jamais sur la page visible.

## 5. Recette

| Contrôle | Résultat |
| --- | --- |
| `tsc` / `eslint --max-warnings=0` | 0 / 0 |
| `npx vitest run` | **870 réussis / 1 ignoré (871)**, 65 fichiers |
| `registres-cherchables.test.ts` (neuf) | 7 tests : plus de `includes`, plus de troncature silencieuse, compteur réel, retour page 1, trois langues |
| `next build` | compilé, 10/10 pages |
