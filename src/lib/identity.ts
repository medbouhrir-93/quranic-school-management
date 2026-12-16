/**
 * V5-6.74 — L'identité d'un compte : un état, une adresse, une session.
 *
 * L'audit a relevé trois manques que ce module traite, et un qu'il refuse de
 * traiter par la bande :
 *
 *  1. **Un compte n'avait pas d'état.** Le fermer voulait dire le supprimer —
 *     donc perdre son historique, ses écritures, ses enregistrements.
 *     `invited` → `active` → `suspended` suffit, et `suspended` se défait.
 *  2. **Une session ne se révoquait pas.** Retirer un accès supposait d'attendre
 *     l'expiration (trente jours). Le compteur `sessionVersion` rend la
 *     révocation immédiate : un cookie qui porte une autre version ne vaut plus.
 *  3. **Deux adresses pouvaient être « la même ».** `Marie@ecole.ca` et
 *     `marie@ecole.ca` sont un seul compte ; c'est l'adresse normalisée qui sert
 *     de clé, et la base porte l'index unique correspondant (migration 0025).
 *  4. **Les rôles personnalisés ne sont pas ici.** Le type `Role` est une union
 *     fermée utilisée dans toute la plateforme ; l'ouvrir demande une passe de
 *     compatibilité à part entière, pas une ligne ajoutée au passage. Le dossier
 *     de lot le dit, et le plan le place après l'identité.
 *
 * Ce fichier ne touche ni base ni réseau : on peut éprouver chaque règle sans
 * serveur, ce qui est la seule façon de garantir qu'une règle d'accès tient.
 */

export const ACCOUNT_STATUSES = ["invited", "active", "suspended"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export function isAccountStatus(value: unknown): value is AccountStatus {
  return typeof value === "string" && (ACCOUNT_STATUSES as readonly string[]).includes(value);
}

/**
 * Normalise une adresse pour la comparaison. `trim` + minuscules, rien d'autre :
 * toucher au reste (points, alias `+`) inventerait des collisions que les écoles
 * n'attendent pas.
 */
export function emailKey(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}

export type SignInVerdict =
  | { ok: true }
  | { ok: false; code: "suspended" | "invited" | "unknown-status" };

/**
 * Peut-on se connecter avec cet état de compte ?
 *
 * Le refus est **explicite** : un compte suspendu ne reçoit pas « identifiants
 * invalides ». Dire la vérité évite deux choses : l'utilisateur qui essaie
 * vingt fois un mot de passe correct, et le support qui cherche une panne qui
 * n'existe pas. Le mot de passe a déjà été vérifié quand on arrive ici.
 */
export function signInVerdict(status: string | null | undefined): SignInVerdict {
  if (status === "active") return { ok: true };
  if (status === "suspended") return { ok: false, code: "suspended" };
  if (status === "invited") return { ok: false, code: "invited" };
  // `inactive` (Ahl Al-Quran, avant ce lot) et toute valeur inconnue : on refuse,
  // parce qu'un état qu'on ne comprend pas ne doit pas ouvrir une porte.
  return { ok: false, code: "unknown-status" };
}

/**
 * Une session portant `cookieVersion` vaut-elle encore, pour un compte à
 * `currentVersion` ? La comparaison est stricte : une révocation incrémente, et
 * un cookie plus récent que la base (cas d'une restauration) ne vaut rien non
 * plus — c'est le sens de « strictement égal ».
 */
export function sessionStillValid(cookieVersion: number | null | undefined, currentVersion: number | null | undefined): boolean {
  const cookie = Number(cookieVersion ?? 0);
  const current = Number(currentVersion ?? 0);
  return Number.isFinite(cookie) && Number.isFinite(current) && cookie === current;
}

/** Les états qu'une direction peut poser, avec leur sens en une ligne. */
export const STATUS_MEANING: Record<AccountStatus, string> = {
  invited: "Created, never signed in — the account activates on first sign-in.",
  active: "Can sign in and work normally.",
  suspended: "Closed without being deleted: history stays, access stops.",
};

/**
 * Une adresse peut-elle être envoyée par courriel ? On ne valide pas la
 * délivrabilité (impossible ici), seulement la forme — la même règle que partout
 * ailleurs dans la plateforme, pour qu'un compte ne soit pas refusé par un écran
 * et accepté par un autre.
 */
export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export type DuplicateReport = { duplicate: boolean; key: string };

/** Le message, pas la contrainte SQL : c'est ce que l'utilisateur peut lire. */
export function duplicateEmailMessage(email: string): string {
  return `Un compte utilise déjà l'adresse ${emailKey(email)}. Une adresse ne peut servir qu'à un compte.`;
}
