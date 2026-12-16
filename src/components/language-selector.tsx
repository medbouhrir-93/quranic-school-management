"use client";

import { cn } from "@/lib/utils";

/**
 * V5-6.72 — Le sélecteur de langue, une seule fois.
 *
 * L'audit a trouvé **trois** sélecteurs : celui d'Otrojah (`i18n/switcher.tsx`),
 * un bloc recopié dans Ahl Al-Quran (`AQ_LANGS`, autres tailles, autres
 * libellés), et un troisième dans les finances d'administration. Trois formes
 * pour un seul contrôle, et trois comportements.
 *
 * Ce composant est le contrôle unique. Il ne connaît **rien** de la langue : il
 * affiche les trois choix et remonte l'intention. Chaque application décide
 * ensuite comment la mémoriser — c'est la seule différence légitime entre les
 * écoles, et elle ne doit pas se voir à l'écran.
 *
 * Règles communes, tenues ici et nulle part ailleurs :
 *   · toujours trois choix, dans l'ordre de la plateforme : EN, FR, العربية ;
 *   · le choix actif est plein, les autres discrets ;
 *   · libellés courts (EN / FR / العربية) pour tenir dans un en-tête ;
 *   · le bouton arabe garde la typographie arabe, jamais la latine ;
 *   · `aria-pressed` sur chaque choix : un lecteur d'écran annonce l'état.
 */
export type SelectorLocale = "en" | "fr" | "ar";

const ORDRE: readonly SelectorLocale[] = ["en", "fr", "ar"];
const LIBELLES: Record<SelectorLocale, string> = { en: "EN", fr: "FR", ar: "العربية" };

export function LanguageSelector({
  value,
  onChange,
  compact = false,
  className,
  ariaLabel = "Language",
  dark = false,
}: {
  value: SelectorLocale;
  onChange: (locale: SelectorLocale) => void;
  /** Hauteur réduite : en-têtes denses, barres d'outils. */
  compact?: boolean;
  className?: string;
  ariaLabel?: string;
  /** Posé sur un en-tête sombre : le contrôle garde la même forme, pas les mêmes fonds. */
  dark?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex overflow-hidden rounded-xl border p-0.5",
        dark ? "border-white/25 bg-white/10" : "border-[var(--line)] bg-white",
        className,
      )}
    >
      {ORDRE.map((code) => {
        const actif = value === code;
        return (
          <button
            key={code}
            type="button"
            lang={code}
            aria-pressed={actif}
            onClick={() => onChange(code)}
            className={cn(
              "rounded-lg font-semibold transition",
              compact ? "px-2 py-1 text-[11px]" : "px-3 py-1.5 text-xs",
              actif
                ? dark
                  ? "bg-white text-forest-900 shadow-sm"
                  : "bg-forest-900 text-white shadow-sm"
                : dark
                  ? "text-white/75 hover:bg-white/15"
                  : "text-[var(--ink-muted)] hover:bg-[var(--surface-2)]",
              code === "ar" && "font-arabic",
            )}
          >
            {LIBELLES[code]}
          </button>
        );
      })}
    </div>
  );
}
