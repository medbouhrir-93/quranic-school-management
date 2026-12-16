# V5-6.67 — « Cross-origin request denied » : l'écriture financière derrière un proxy

**Date :** 2026-12-02 · **Lot :** 6.67 · **Installeur :** `install_v5_6_67.py`

## Le symptôme, tel qu'il a été signalé

> « in partie Finances i have this erreur **Cross-origin request denied** when i want to validate a payment or anything in Finances slide »

Dans les deux écoles. À chaque écriture de الشؤون المالية : valider un paiement,
régler une dépense, corriger une écriture, joindre un justificatif, marquer une
paie. La lecture, elle, fonctionnait — les chiffres s'affichaient normalement.

## La cause

Trois routes comparaient l'origine de la requête à **un seul** hôte :

```ts
const origin = req.headers.get("origin");
if (origin && new URL(origin).host !== req.nextUrl.host) → 403
```

Sur un serveur nu, c'est juste. Derrière un proxy — l'aperçu, un reverse-proxy
d'école, un tunnel — le navigateur envoie `Origin: https://<hôte public>` alors
que la requête arrive avec l'hôte **interne**. Les deux ne sont jamais égaux :
toute écriture était refusée, systématiquement, alors que la requête était
légitime et authentifiée.

C'est un contrôle qui avait l'air prudent et qui, en pratique, fermait la caisse.

## La correction

Une seule règle, dans `src/lib/request-origin.ts`, appelée par les quatre routes
d'écriture (`finance`, `finance/documents`, `payroll-reminders`, `roles`) :

| Cas | Décision | Pourquoi |
|---|---|---|
| Pas d'en-tête `Origin` | **accepté** | ce n'est pas un navigateur (cron, script, `curl`) ; la session reste la garde |
| Hôte de l'origine ∈ {URL de la requête, `Host`, `X-Forwarded-Host`, `X-Original-Host`, `ALLOWED_ORIGINS`} | **accepté** | c'est le cas normal, proxy compris |
| `Sec-Fetch-Site: same-origin \| same-site` | **accepté** | en-tête posé par le navigateur, infalsifiable par une page hostile |
| `Origin: null` **et** `Sec-Fetch-Mode: cors \| same-origin` | **accepté** | aperçu dans une iframe `sandbox` : origine opaque, appel `fetch` |
| Tout le reste (origine inconnue, `cross-site`, mode `navigate`) | **refusé 403** | formulaire forgé, `fetch` inter-sites |

Ce n'est pas un contrôle devenu décoratif : un POST de formulaire forgé depuis un
autre site arrive avec `Origin` hostile, `Sec-Fetch-Site: cross-site` et
`Sec-Fetch-Mode: navigate` — il est refusé. Et les cookies de session sont
`HttpOnly` + `SameSite=Lax`, donc jamais envoyés sur un POST inter-sites : deux
verrous, pas un seul.

`ALLOWED_ORIGINS` (liste séparée par des virgules) permet à une école derrière un
proxy d'origine inconnue de déclarer son hôte public, sans toucher au code.

## Vérifications

| Contrôle | Résultat |
|---|---|
| `tests/unit/request-origin.test.ts` | **15 cas** : lecture de l'hôte, hôtes connus, proxy, liste blanche, même origine attestée, origine opaque, formulaire forgé refusé |
| `tests/unit/finance-origin.test.ts` | **5 cas sur la vraie route** : `POST` / `PATCH` appelés avec les en-têtes d'un navigateur derrière un proxy ⇒ 415 (l'origine est passée), et 403 pour un formulaire inter-sites |
| Garde-fou d'architecture | les quatre routes doivent appeler `requestOriginAllowed`, et **aucune** ne doit plus contenir `nextUrl.host` ou `new URL(origin).host` |
| `npx tsc --noEmit` · `npx eslint` | 0 erreur |
| `npx vitest run` | 1017 passés / 1 ignoré |
| `npx next build` | 75 routes |

## Ce que ce lot ne change pas

Aucune règle financière, aucune migration, aucun écran. Le comportement de la
caisse est identique — elle répond simplement « oui » à une requête légitime.
