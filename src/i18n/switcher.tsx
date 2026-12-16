"use client";

import { useI18n } from "./provider";
import { LanguageSelector } from "@/components/language-selector";

/**
 * Le sélecteur de langue d'Otrojah et de l'administration.
 *
 * V5-6.72 — Il ne dessine plus rien : la forme et les libellés sont ceux du
 * composant partagé (`src/components/language-selector.tsx`), utilisé aussi par
 * Ahl Al-Quran et par les finances. Ce fichier ne garde que ce qui lui est
 * propre : brancher le choix sur le fournisseur de langue de la plateforme.
 */
export function LanguageSwitcher({
  className,
  compact = false,
  dark = false,
}: {
  className?: string;
  compact?: boolean;
  dark?: boolean;
}) {
  const { locale, setLocale, t } = useI18n();
  return (
    <LanguageSelector
      value={locale}
      onChange={setLocale}
      compact={compact}
      dark={dark}
      className={className}
      ariaLabel={t("language.label")}
    />
  );
}
