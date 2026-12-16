"use client";

import { useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { activeSectionId, nextSectionId, sectionCountLabel, sectionHint, sectionList, sectionMetrics, type SectionItem } from "@/lib/section-nav";
import { cn } from "@/lib/utils";

/**
 * V5-6.48 — Navigation verticale par sections.
 *
 * Remplaçait une barre d'onglets horizontale là où elle devenait impraticable
 * (onze entrées dans « إدارة المدرسة »). Les titres seuls, une liste qui défile
 * verticalement, et le détail de la section choisie à côté.
 *
 * - **grand écran** : liste à gauche (sticky, défilante), détail à droite ;
 * - **petit écran** : liste en haut, plafonnée, détail dessous ;
 * - **clavier** : flèches haut/bas, début/fin — une liste qu'on ne peut pas
 *   parcourir au clavier n'est pas une navigation.
 */
export function SectionNav({
  items,
  value,
  onChange,
  label,
  className,
}: {
  items: SectionItem[];
  value: string;
  onChange: (id: string) => void;
  /** Nom accessible de la liste (ex. « Administration de l'école »). */
  label: string;
  className?: string;
}) {
  const { t } = useI18n();
  const propre = sectionList(items);
  const actif = activeSectionId(propre, value);

  const refs = useRef(new Map<string, HTMLButtonElement>());

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const pas = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!pas) return;
    event.preventDefault();
    const suivant = nextSectionId(propre, actif, pas);
    onChange(suivant);
    refs.current.get(suivant)?.focus();
  }

  return (
    <nav aria-label={label} className={cn("card p-2", className)}>
      <div role="tablist" aria-orientation="vertical" onKeyDown={onKeyDown} className="scroll-thin max-h-64 overflow-y-auto lg:sticky lg:top-24 lg:max-h-[calc(100vh-8rem)]">
        {propre.map((item) => {
          const choisi = item.id === actif;
          const compte = sectionCountLabel(item.count);
          const contexte = sectionHint(item);
          const chiffres = sectionMetrics(item);
          return (
            <button
              key={item.id}
              ref={(node) => {
                if (node) refs.current.set(item.id, node);
                else refs.current.delete(item.id);
              }}
              type="button"
              role="tab"
              aria-selected={choisi}
              tabIndex={choisi ? 0 : -1}
              title={sectionHint(item) ?? undefined}
              onClick={() => onChange(item.id)}
              className={cn(
                "flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-start text-[12px] font-semibold transition",
                choisi ? "bg-forest-900 text-white" : "text-[#5f6f66] hover:bg-[#f1f4ee] hover:text-forest-800"
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate">{item.label}</span>
                {contexte && <span className={cn("mt-0.5 block truncate text-[10px] font-normal", choisi ? "text-white/65" : "text-[#97a099]")}>{contexte}</span>}
                {chiffres.length > 0 && (
                  <span className={cn("mt-1 block space-y-0.5 border-t pt-1 text-[9.5px] font-medium tabular-nums", choisi ? "border-white/15 text-white/55" : "border-[#eef1ec] text-[#a4aca5]")}>
                    {chiffres.map((ligne) => <span key={ligne} className="block truncate">{ligne}</span>)}
                  </span>
                )}
              </span>
              {compte !== null && (
                <span className={cn("rounded-full px-1.5 py-0.5 text-[9px] font-bold", choisi ? "bg-white/20 text-white" : "bg-[#eef1ec] text-[#7d8880]")}>{compte}</span>
              )}
              {choisi ? <ChevronLeft size={13} className="shrink-0 rtl:rotate-180" aria-hidden="true" /> : <ChevronRight size={13} className="shrink-0 opacity-0 rtl:rotate-180" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <p className="px-3 pb-1 pt-2 text-[9px] leading-4 text-[#9aa29b] lg:hidden">{t("Choose a section to see its details.")}</p>
    </nav>
  );
}
