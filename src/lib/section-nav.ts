/**
 * V5-6.48 — Le modèle d'une navigation par sections.
 *
 * Le constat, côté école : « إدارة المدرسة » alignait **onze** entrées sur une
 * seule ligne horizontale. Pour atteindre « سجل التدقيق » (la dernière), il
 * fallait faire défiler la barre à l'horizontale — sur un poste sans pavé
 * tactile, c'est un défaut d'usage, pas un détail esthétique.
 *
 * La règle retenue : au-delà de `MAX_TAB_SECTIONS` entrées, on n'affiche plus des
 * onglets mais une **liste verticale de titres** ; le détail de la section
 * choisie s'affiche à côté. En dessous de ce seuil, les onglets restent plus
 * rapides, et on ne touche à rien.
 *
 * Ce module ne contient que des fonctions pures : pas de React, pas de DOM.
 */

/** Au-delà de ce nombre d'entrées, les onglets horizontaux deviennent impraticables. */
export const MAX_TAB_SECTIONS = 6;

export type SectionItem = {
  id: string;
  label: string;
  /** Compteur affiché à droite du titre ; absent = pas de compteur. */
  count?: number;
  /** Une ligne de contexte sous le titre — « qu'est-ce que je vais trouver ? ». */
  hint?: string;
  /**
   * Deux lignes de chiffres au maximum : le périmètre réel de la section, calculé
   * à l'affichage. Voir `sectionMetrics` — jamais de valeur inventée, jamais de
   * date de dernière mise à jour (elle vieillit sans prévenir et n'aide personne).
   */
  metrics?: string[];
};

/**
 * V5-6.50 — La direction a tranché : titre, **une** ligne de contexte, et
 * **deux** lignes de chiffres, sur les deux écrans. C'est un choix assumé : la
 * liste est plus haute, mais on sait ce qu'il y a derrière chaque titre avant de
 * cliquer. Le plafond de deux lignes est ce qui l'empêche de redevenir un
 * tableau de bord : au-delà, chaque entrée pèserait plus que le panneau qu'elle
 * ouvre.
 */
export const MAX_SECTION_METRICS = 2;

/** Longueur maximale d'une ligne de contexte : au-delà, elle est tronquée. */
export const MAX_HINT_LENGTH = 56;

/** Longueur maximale d'une ligne de chiffres. */
export const MAX_METRIC_LENGTH = 34;

/**
 * Nettoie une liste de sections : identifiants vides retirés, doublons retirés
 * (le premier gagne), ordre conservé. Une section sans libellé n'a pas de sens :
 * elle est retirée aussi — un bouton vide dans une liste est un piège.
 */
export function sectionList(items: readonly SectionItem[]): SectionItem[] {
  const vus = new Set<string>();
  const propre: SectionItem[] = [];
  for (const item of items) {
    const id = typeof item.id === "string" ? item.id.trim() : "";
    const label = typeof item.label === "string" ? item.label.trim() : "";
    if (!id || !label || vus.has(id)) continue;
    vus.add(id);
    const hint = sectionHint(item);
    const metrics = sectionMetrics(item);
    propre.push({ ...item, id, label, hint: hint ?? undefined, metrics: metrics.length ? metrics : undefined });
  }
  return propre;
}

/**
 * La ligne de contexte d'une section, nettoyée : espaces retirés, chaîne vide
 * ramenée à `null`, et longueur plafonnée (une ligne, pas un paragraphe).
 */
export function sectionHint(item: Pick<SectionItem, "hint">): string | null {
  const brut = typeof item.hint === "string" ? item.hint.replace(/\s+/g, " ").trim() : "";
  if (!brut) return null;
  return brut.length > MAX_HINT_LENGTH ? `${brut.slice(0, MAX_HINT_LENGTH - 1).trimEnd()}…` : brut;
}

/**
 * Les lignes de chiffres d'une section, nettoyées : espaces normalisés, lignes
 * vides retirées, longueur plafonnée, **deux lignes au maximum**.
 *
 * Elles sont calculées à l'affichage à partir des données que l'écran possède
 * déjà — pas de valeur inventée, pas de « dernière mise à jour ».
 */
export function sectionMetrics(item: Pick<SectionItem, "metrics">): string[] {
  if (!Array.isArray(item.metrics)) return [];
  return item.metrics
    .map((ligne) => (typeof ligne === "string" ? ligne.replace(/\s+/g, " ").trim() : ""))
    .filter(Boolean)
    .map((ligne) => (ligne.length > MAX_METRIC_LENGTH ? `${ligne.slice(0, MAX_METRIC_LENGTH - 1).trimEnd()}…` : ligne))
    .slice(0, MAX_SECTION_METRICS);
}

/**
 * V5-6.52 — Fusionne ce qu'un panneau vient de publier avec un repli.
 *
 * Trois sections (الإنابة المؤقتة، السنة الدراسية، سجل التدقيق) ne connaissent
 * leurs chiffres qu'une fois leur panneau ouvert : l'écran ne les a pas. Plutôt
 * que d'inventer une valeur ou de dupliquer trois appels réseau, le panneau
 * publie ses compteurs quand il les a, et la liste affiche le périmètre en
 * attendant — qui est vrai, lui aussi.
 *
 * Les lignes vivantes passent devant ; le repli complète jusqu'à deux lignes.
 */
export function mergeMetrics(live: readonly (string | null | undefined)[], fallback: readonly string[]): string[] {
  const reelles = live.map((ligne) => (typeof ligne === "string" ? ligne.replace(/\s+/g, " ").trim() : "")).filter(Boolean);
  return sectionMetrics({ metrics: [...reelles, ...fallback] });
}

/**
 * L'identifiant réellement actif. Une section mémorisée qui n'existe plus (droits
 * retirés, module fermé) ne doit pas laisser un écran vide : on retombe sur la
 * première section disponible.
 */
export function activeSectionId(items: readonly SectionItem[], current: string | null | undefined): string {
  const propre = sectionList(items);
  if (!propre.length) return "";
  return propre.some((item) => item.id === current) ? String(current) : propre[0].id;
}

/** Vrai quand il faut une liste verticale plutôt que des onglets. */
export function needsSectionNav(items: readonly SectionItem[]): boolean {
  return sectionList(items).length > MAX_TAB_SECTIONS;
}

/**
 * Section suivante / précédente, pour les flèches du clavier dans la liste.
 * Boucle aux extrémités : depuis la dernière, la flèche descend revient à la
 * première (le contraire laisserait l'utilisateur bloqué en bas).
 */
export function nextSectionId(items: readonly SectionItem[], current: string, delta: number): string {
  const propre = sectionList(items);
  if (!propre.length) return "";
  const index = propre.findIndex((item) => item.id === current);
  if (index === -1) return propre[0].id;
  const taille = propre.length;
  const suivant = (((index + delta) % taille) + taille) % taille;
  return propre[suivant].id;
}

/** Compteur lisible : `null` quand il n'y a rien à compter. */
export function sectionCountLabel(count: number | undefined): string | null {
  if (count === undefined || count === null || !Number.isFinite(count)) return null;
  const valeur = Math.trunc(count);
  return valeur >= 0 ? String(valeur) : null;
}
