/**
 * V5-6.53 — Chercher et feuilleter un registre qui grandit.
 *
 * Le constat de l'école : « ce sera difficile si le nombre d'élèves augmente, ou
 * si سجل الرسوم الدراسية grossit ». Replier les sections derrière des titres
 * (6.48) règle la hauteur de l'écran ; ça ne règle pas le nombre de lignes.
 *
 * Trois gestes, donc, sur les registres : chercher, compter, feuilleter. Et trois
 * propriétés tenues ici, dans des fonctions pures :
 *
 *   · la recherche ignore la casse, les accents et les espaces superflus — on
 *     tape « fatima » et on trouve « Fatîma » ;
 *   · une page vide n'existe pas : demander la page 9 d'un registre qui en a 2
 *     renvoie la page 2, jamais un écran blanc ;
 *   · le compteur affiché est celui du **résultat filtré**, pas du registre
 *     entier : « 3 résultats », pas « 3 sur 412 » quand on a cherché.
 */

/** Lignes par page. Assez pour lire, assez peu pour ne pas faire défiler. */
export const PAGE_SIZE = 20;

/** Minuscules, sans accents, espaces normalisés : « Fatîma  Ndiaye » → « fatima ndiaye ». */
export function normalizeSearch(text: string): string {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Les lignes qui contiennent la recherche, dans l'ordre d'origine.
 * Une recherche vide (ou faite d'espaces) renvoie tout : on ne filtre pas par
 * accident au premier rendu.
 */
export function filterRows<T>(rows: readonly T[], query: string, haystack: (row: T) => string): T[] {
  const besoin = normalizeSearch(query);
  if (!besoin) return [...rows];
  const mots = besoin.split(" ").filter(Boolean);
  return rows.filter((row) => {
    const texte = normalizeSearch(haystack(row));
    return mots.every((mot) => texte.includes(mot));
  });
}

/** Nombre de pages ; un registre vide a **une** page (la page vide, justement). */
export function pageCount(total: number, size: number = PAGE_SIZE): number {
  const pas = size > 0 ? Math.trunc(size) : PAGE_SIZE;
  return Math.max(1, Math.ceil(Math.max(0, total) / pas));
}

/** Ramène une page demandée dans les bornes réelles. */
export function clampPage(page: number, pages: number): number {
  if (!Number.isFinite(page)) return 1;
  return Math.min(Math.max(1, Math.trunc(page)), Math.max(1, pages));
}

/** La tranche de lignes d'une page donnée (page ramenée dans les bornes). */
export function pageSlice<T>(rows: readonly T[], page: number, size: number = PAGE_SIZE): T[] {
  const pages = pageCount(rows.length, size);
  const sûre = clampPage(page, pages);
  const pas = size > 0 ? Math.trunc(size) : PAGE_SIZE;
  const debut = (sûre - 1) * pas;
  return rows.slice(debut, debut + pas);
}

/** `true` quand la pagination a un sens : une seule page n'a pas besoin de flèches. */
export function hasPages(total: number, size: number = PAGE_SIZE): boolean {
  return pageCount(total, size) > 1;
}
