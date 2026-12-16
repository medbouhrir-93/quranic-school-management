/**
 * V5-6.59 — Un aperçu dit toujours ce qu'il cache.
 *
 * Un tableau de bord montre les cinq premiers éléments d'une liste : c'est
 * normal, et même souhaitable. Ce qui ne l'est pas, c'est de le faire sans le
 * dire. Sur trois écrans, `.slice(0, 5)` coupait la liste sans mention, et une
 * famille qui avait sept évaluations n'en voyait que cinq sans savoir qu'il y en
 * avait deux autres.
 *
 * `previewRows` rend les lignes visibles **et** le nombre de lignes cachées, pour
 * que chaque aperçu puisse écrire « +2 sur 7 » à côté de son titre.
 */

export const PREVIEW_LIMIT = 5;

export function previewRows<T>(
  rows: readonly T[] | null | undefined,
  limit: number = PREVIEW_LIMIT,
): { visibles: T[]; caches: number; total: number } {
  const toutes = rows ?? [];
  const pas = Number.isFinite(limit) && limit > 0 ? Math.trunc(limit) : PREVIEW_LIMIT;
  return {
    visibles: toutes.slice(0, pas),
    caches: Math.max(0, toutes.length - pas),
    total: toutes.length,
  };
}

/** « +12 sur 24 » — la mention à afficher à côté du titre d'un aperçu. */
export function previewLabel(resultat: { caches: number; total: number }): string {
  if (resultat.caches <= 0) return "";
  return `+${resultat.caches} / ${resultat.total}`;
}
