import { INTL_LOCALE, type Locale } from "@/i18n/locales";

// Dates and numbers follow the interface language. The provider keeps this in sync.
let activeFormatLocale: string = INTL_LOCALE.en;
export function setFormatLocale(locale: Locale) { activeFormatLocale = INTL_LOCALE[locale]; }
export function formatLocale() { return activeFormatLocale; }
export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

const EASTERN_DIGITS = /[٠-٩۰-۹]/g;

/** Converts any Eastern Arabic / Persian numerals and separators to Western 0–9. */
export function toWesternDigits(text: string): string {
  return text
    .replace(EASTERN_DIGITS, (ch) => {
      const code = ch.charCodeAt(0);
      return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
    })
    .replaceAll("٫", ".")
    .replaceAll("٬", ",")
    .replaceAll("٪", "%");
}

/** Formats numbers using plain Western digits (e.g. 78952 or 1,865) in all languages. */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions) {
  return toWesternDigits(
    new Intl.NumberFormat("en-US", { numberingSystem: "latn", useGrouping: false, ...options }).format(value),
  );
}

/**
 * V5-6.70 — La monnaie de la plateforme est le **dollar canadien**.
 *
 * Elle était écrite en `USD` avec `useGrouping: false` : un montant de 1 250 $
 * s'affichait « USD1250 », sans séparateur — illisible dès quatre chiffres, et
 * dans une monnaie que l'école n'utilise pas. Un seul formateur, ici, pour les
 * deux écoles : registres, paie, frais, reçus, exports, centre de contrôle.
 *
 * Les chiffres restent latins (`latn`) : c'est la règle de la plateforme, y
 * compris en arabe — un montant doit se lire de la même façon sur un reçu et
 * dans un tableur.
 */
export function money(cents: number) {
  const montant = Number.isFinite(cents) ? cents / 100 : 0;
  return toWesternDigits(
    new Intl.NumberFormat("en-CA", {
      style: "currency",
      currency: "CAD",
      currencyDisplay: "narrowSymbol",
      numberingSystem: "latn",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(montant),
  );
}

export function formatDate(value?: string | null, options?: Intl.DateTimeFormatOptions) {
  if (!value) return "—";
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return toWesternDigits(
    new Intl.DateTimeFormat(formatLocale(), { numberingSystem: "latn", ...(options ?? { month: "short", day: "numeric", year: "numeric" }) }).format(date),
  );
}

export function initials(name: string) {
  return name.split(" ").slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

export function todayLabel() {
  return toWesternDigits(
    new Intl.DateTimeFormat(formatLocale(), { numberingSystem: "latn", weekday: "long", month: "long", day: "numeric" }).format(new Date()),
  );
}

export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const content = rows.map((row) => row.map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
