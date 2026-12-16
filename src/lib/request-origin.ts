/**
 * V5-6.67 — « D'où vient cette écriture ? », une seule fois et pour toutes les routes.
 *
 * Trois routes écrivaient ce contrôle à la main, avec la même comparaison :
 *
 *     origin && new URL(origin).host !== req.nextUrl.host  →  403
 *
 * Sur un serveur nu, cette comparaison est juste. Derrière le proxy de l'aperçu
 * (et derrière la plupart des reverse-proxies), elle est fausse : le navigateur
 * envoie `Origin: https://<hôte-public>` alors que la requête, elle, arrive avec
 * l'hôte interne. Résultat : **toute écriture financière répondait 403
 * « Cross-origin request denied »** au moment de valider un paiement — alors que
 * la requête était parfaitement légitime et authentifiée.
 *
 * La règle est donc écrite ici, en clair, et les routes l'appellent :
 *
 *  1. **Pas d'`Origin`** : ce n'est pas un navigateur (cron, script, `curl`).
 *     La session reste la garde — on ne refuse pas un appelant qui n'a pas de
 *     notion d'origine.
 *  2. **L'hôte de l'origine est connu du serveur** : l'URL de la requête, `Host`,
 *     `X-Forwarded-Host`, `X-Original-Host`, ou la liste blanche d'exploitation
 *     (`ALLOWED_ORIGINS`). C'est le cas normal, proxy compris.
 *  3. **Le navigateur dit lui-même que c'est la même origine**
 *     (`Sec-Fetch-Site: same-origin | same-site`) : cet en-tête est posé par le
 *     navigateur, une page hostile ne peut pas le falsifier.
 *  4. **Origine opaque** (`Origin: null`, cas d'un aperçu dans une iframe
 *     `sandbox`) **avec un appel `fetch`** (`Sec-Fetch-Mode: cors | same-origin`) :
 *     c'est le cas de nos propres écrans dans l'aperçu. Un formulaire hostile,
 *     lui, part en `Sec-Fetch-Mode: navigate` + `Sec-Fetch-Site: cross-site` —
 *     et reste refusé.
 *
 * Ce que ce contrôle protège encore, et pourquoi il n'est pas devenu décoratif :
 * un POST de formulaire forgé depuis un autre site arrive avec `Origin` hostile,
 * `Sec-Fetch-Site: cross-site`, `Sec-Fetch-Mode: navigate` — refusé. Les cookies
 * de session sont `HttpOnly` + `SameSite=Lax`, donc jamais envoyés sur un POST
 * inter-sites : deux verrous, pas un seul.
 */

const SAME_SITE_VALUES = new Set(["same-origin", "same-site"]);
const FETCH_MODES = new Set(["cors", "same-origin"]);

/** L'hôte d'une origine, en minuscules ; `null` si la valeur n'est pas une URL. */
export function hostOfOrigin(origin: string | null | undefined): string | null {
  if (!origin) return null;
  const value = origin.trim();
  if (!value || value === "null") return null;
  try {
    const host = new URL(value).host.toLowerCase();
    return host || null;
  } catch {
    return null;
  }
}

/** Tous les hôtes par lesquels le serveur peut être joint, d'après la requête. */
export function knownHosts(request: Request): string[] {
  const hosts = new Set<string>();
  const add = (value: string | null | undefined) => {
    for (const part of String(value ?? "").split(",")) {
      const host = part.trim().toLowerCase();
      if (host) hosts.add(host);
    }
  };
  try { add(new URL(request.url).host.toLowerCase()); } catch { /* URL relative */ }
  add(request.headers.get("host"));
  add(request.headers.get("x-forwarded-host"));
  add(request.headers.get("x-original-host"));
  const allowlist = (process.env.ALLOWED_ORIGINS ?? "").split(",").map((entry) => entry.trim()).filter(Boolean);
  for (const entry of allowlist) add(hostOfOrigin(entry));
  return [...hosts];
}

/**
 * Vrai si l'écriture peut être acceptée : même origine, ou appelant non-navigateur.
 * Le refus ne dit jamais pourquoi en détail — la route répond 403, un point.
 */
export function requestOriginAllowed(request: Request): boolean {
  const origin = request.headers.get("origin");
  // 1. Pas de navigateur, pas d'origine.
  if (origin === null) return true;

  const host = hostOfOrigin(origin);
  // 2. L'hôte est connu du serveur (proxy compris).
  if (host && knownHosts(request).includes(host)) return true;

  const site = (request.headers.get("sec-fetch-site") ?? "").trim().toLowerCase();
  // 3. Le navigateur atteste la même origine.
  if (SAME_SITE_VALUES.has(site)) return true;

  const mode = (request.headers.get("sec-fetch-mode") ?? "").trim().toLowerCase();
  // 4. Origine opaque d'un `fetch` : l'aperçu dans une iframe `sandbox`.
  if (host === null && origin.trim() === "null" && FETCH_MODES.has(mode)) return true;

  return false;
}
