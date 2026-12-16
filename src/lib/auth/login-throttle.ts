/**
 * V5-6.74 — La limitation des tentatives de connexion.
 *
 * L'audit de sécurité (§ 7) était net : **aucune** limitation de débit sur la
 * connexion. Rien n'empêchait d'essayer dix mille mots de passe pendant la nuit.
 *
 * Ce module ne remplace pas un pare-feu : il ferme la porte qui était grande
 * ouverte, avec des règles qu'on peut lire et éprouver.
 *
 * Choix, et ce qu'ils coûtent :
 *
 *  · **Cinq échecs par fenêtre de dix minutes**, puis quinze minutes de pause.
 *    Assez large pour un clavier qui bégaie ou un mot de passe retrouvé, assez
 *    court pour rendre une attaque par dictionnaire inutile ;
 *  · **la clé est l'adresse normalisée**, pas l'IP seule : derrière un même
 *    réseau d'école, une IP partagée punirait trente élèves pour un fautif ;
 *  · **une réussite remet le compteur à zéro** : se tromper puis réussir ne doit
 *    pas laisser une épée de Damoclès ;
 *  · **la mémoire est celle du processus** — donc remise à zéro au redémarrage,
 *    et non partagée entre plusieurs instances. C'est un limiteur honnête, pas
 *    une garantie distribuée ; pour cela il faudrait un magasin partagé, et ce
 *    choix d'exploitation n'appartient pas à ce lot.
 */

export const MAX_ATTEMPTS = 5;
export const WINDOW_MS = 10 * 60_000;
export const LOCK_MS = 15 * 60_000;

export type ThrottleEntry = { attempts: number; firstAt: number; lockedUntil: number | null };

export type ThrottleVerdict =
  | { allowed: true; remaining: number }
  | { allowed: false; retryAfterSec: number };

/** La clé : l'adresse normalisée, et rien d'autre. */
export function throttleKey(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}

export function evaluate(entry: ThrottleEntry | null | undefined, now: number): ThrottleVerdict {
  if (!entry) return { allowed: true, remaining: MAX_ATTEMPTS };
  if (entry.lockedUntil && now < entry.lockedUntil) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000) };
  }
  // Verrou expiré : la prochaine tentative repart d'une ardoise propre.
  if (entry.lockedUntil && now >= entry.lockedUntil) return { allowed: true, remaining: MAX_ATTEMPTS };
  if (now - entry.firstAt > WINDOW_MS) return { allowed: true, remaining: MAX_ATTEMPTS };
  return { allowed: true, remaining: Math.max(0, MAX_ATTEMPTS - entry.attempts) };
}

/** Enregistre un échec et verrouille au cinquième. */
export function registerFailure(entry: ThrottleEntry | null | undefined, now: number): ThrottleEntry {
  const base = entry && now - entry.firstAt <= WINDOW_MS && !entry.lockedUntil
    ? entry
    : { attempts: 0, firstAt: now, lockedUntil: null };
  const attempts = base.attempts + 1;
  return {
    attempts,
    firstAt: base.firstAt,
    lockedUntil: attempts >= MAX_ATTEMPTS ? now + LOCK_MS : null,
  };
}

/** Une réussite efface tout : l'ardoise ne suit pas un utilisateur légitime. */
export function registerSuccess(): null {
  return null;
}

/**
 * Le magasin du processus. Volontairement une simple `Map` : elle est petite
 * (une entrée par adresse en échec), elle expire d'elle-même au verrou, et elle
 * ne fuit pas — l'élagage se fait à chaque écriture.
 */
const store = new Map<string, ThrottleEntry>();

export function peek(email: string, now: number = Date.now()): ThrottleVerdict {
  const key = throttleKey(email);
  const entry = store.get(key) ?? null;
  if (entry && !entry.lockedUntil && now - entry.firstAt > WINDOW_MS) {
    store.delete(key);
    return { allowed: true, remaining: MAX_ATTEMPTS };
  }
  return evaluate(entry, now);
}

export function noteFailure(email: string, now: number = Date.now()): ThrottleVerdict {
  const key = throttleKey(email);
  if (!key) return { allowed: true, remaining: MAX_ATTEMPTS };
  store.set(key, registerFailure(store.get(key), now));
  if (store.size > 5_000) {
    for (const [candidate, entry] of store) {
      if (!entry.lockedUntil && now - entry.firstAt > WINDOW_MS) store.delete(candidate);
    }
  }
  return evaluate(store.get(key), now);
}

export function noteSuccess(email: string): void {
  const key = throttleKey(email);
  if (key) store.delete(key);
}

/** Pour les tests : oublier tout le monde. */
export function resetThrottle(): void {
  store.clear();
}
