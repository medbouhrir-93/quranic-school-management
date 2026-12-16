"use client";

import { useState, type ReactNode } from "react";

/**
 * V5-6.71 — Afficher une liste courte, mais le DIRE.
 *
 * Le motif relevé dans la feuille de route : `.slice(0, 40)` posé sur une liste
 * sans que rien, à l'écran, ne signale qu'il reste des lignes. L'école comptait
 * quarante jours d'assiduité et croyait en voir la totalité. Un chiffre tronqué
 * en silence n'est pas un raccourci d'affichage : c'est une information fausse.
 *
 * Deux règles, ici :
 *   1. **jamais de coupe muette** — s'il reste des lignes, un bouton le dit, avec
 *      leur nombre exact (« Voir les 27 autres ») ;
 *   2. **le repli est réversible** — le même bouton ramène à la vue courte, donc
 *      rien ne devient inaccessible.
 *
 * `limite` reste un choix de lecture (une carte de tableau de bord n'a pas la
 * place d'un registre) : ce qui change, c'est que le choix est visible et défait
 * d'un clic. Là où une liste est le sujet de l'écran, c'est la pagination qui
 * s'applique (`src/lib/table-page.ts`), pas ce composant.
 */

type Langue = "fr" | "en" | "ar";

const MOTS: Record<Langue, { plus: (n: number) => string; moins: string }> = {
  fr: { plus: (n) => `Voir les ${n} autres`, moins: "Réduire" },
  en: { plus: (n) => `Show ${n} more`, moins: "Show less" },
  ar: { plus: (n) => `عرض ${n} أخرى`, moins: "إظهار أقل" },
};

export function ShowMore({
  hidden,
  expanded,
  onToggle,
  lang = "fr",
}: {
  hidden: number;
  expanded: boolean;
  onToggle: () => void;
  lang?: Langue;
}) {
  if (hidden <= 0 && !expanded) return null;
  const mots = MOTS[lang] ?? MOTS.fr;
  return (
    <button
      type="button"
      onClick={onToggle}
      className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[#dfe5dc] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#2d6148] transition hover:border-[#b9cabd] hover:bg-[#f6f8f2]"
      aria-expanded={expanded}
    >
      {expanded ? mots.moins : mots.plus(hidden)}
    </button>
  );
}

/**
 * Rend `rows` en entier jusqu'à `limit`, puis derrière un bouton explicite.
 * Composant (et non simple fonction) pour porter son propre état : il s'utilise
 * aussi bien dans une carte que dans un `map` de cellules de calendrier.
 */
export function LimitedRows<T>({
  rows,
  limit,
  lang = "fr",
  children,
  className,
}: {
  rows: readonly T[];
  limit: number;
  lang?: Langue;
  children: (rows: T[]) => ReactNode;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const hidden = Math.max(0, rows.length - limit);
  const visibles = hidden > 0 && !expanded ? rows.slice(0, limit) : [...rows];

  return (
    <div className={className}>
      {children(visibles)}
      {hidden > 0 && (
        <ShowMore hidden={hidden} expanded={expanded} onToggle={() => setExpanded((v) => !v)} lang={lang} />
      )}
    </div>
  );
}

/**
 * Variante sans état, pour les endroits où l'on ne peut pas rendre de bouton
 * (une cellule de calendrier, une ligne de tableau imprimée) : on n'y coupe
 * jamais en silence, on écrit le reste comme un fait.
 */
export function resteLabel(hidden: number, lang: Langue = "fr") {
  if (hidden <= 0) return null;
  if (lang === "ar") return `+${hidden}`;
  if (lang === "en") return `+${hidden} more`;
  return `+${hidden} autre${hidden > 1 ? "s" : ""}`;
}
