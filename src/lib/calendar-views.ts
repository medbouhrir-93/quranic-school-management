/**
 * V5-6.79 — Les trois vues du calendrier : jour, semaine, mois.
 *
 * Le constat : `views/calendar.tsx` ne savait afficher qu'une **grille
 * mensuelle**. Le contrat demande trois vues (jour, semaine, mois) ; en ajouter
 * deux ne doit pas ajouter d'écran — ce sont trois façons de regarder le même
 * calendrier, dans la carte existante.
 *
 * Tout est pur ici : aucune lecture d'horloge, aucun `Date` dans les calculs de
 * date, donc reproductible en test et sûr pendant le rendu. Le formatage
 * localisé, lui, reste dans le composant (il dépend de l'interface).
 *
 * Convention de semaine : **lundi premier**, comme la grille mensuelle existante
 * (`(getDay() + 6) % 7`). Deux conventions dans la même école seraient une source
 * de rendez-vous manqués.
 */

import { daysInMonth, firstWeekday, pad } from "@/lib/calendar-days";

export type CalendarView = "day" | "week" | "month";

export const CALENDAR_VIEWS: readonly CalendarView[] = ["day", "week", "month"];

/** Une date `AAAA-MM-JJ` découpée, ou `null` si la chaîne est mal formée. */
export function parseDay(iso: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function isValidDay(iso: string): boolean {
  return parseDay(iso) !== null;
}

export function toIso(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Rang du jour dans la semaine, 0 = lundi. `null` si la date est invalide. */
export function weekdayIndex(iso: string): number | null {
  const parts = parseDay(iso);
  if (!parts) return null;
  // firstWeekday donne le rang du 1er du mois ; on décale jusqu'au jour demandé.
  return (firstWeekday(parts.year, parts.month) + parts.day - 1) % 7;
}

/** Décale d'un nombre de jours, en changeant de mois et d'année si nécessaire. */
export function shiftDay(iso: string, delta: number): string {
  const parts = parseDay(iso);
  if (!parts) return iso;
  let { year, month, day } = parts;
  let reste = Math.trunc(delta);
  while (reste !== 0) {
    if (reste > 0) {
      const fin = daysInMonth(year, month);
      if (day < fin) { day += 1; reste -= 1; continue; }
      day = 1;
      if (month === 12) { month = 1; year += 1; } else { month += 1; }
      reste -= 1;
    } else {
      if (day > 1) { day -= 1; reste += 1; continue; }
      if (month === 1) { month = 12; year -= 1; } else { month -= 1; }
      day = daysInMonth(year, month);
      reste += 1;
    }
  }
  return toIso(year, month, day);
}

/** Le lundi de la semaine contenant `iso`. */
export function weekStart(iso: string): string {
  const rang = weekdayIndex(iso);
  if (rang === null) return iso;
  return shiftDay(iso, -rang);
}

/** Les sept jours de la semaine contenant `iso`, du lundi au dimanche. */
export function weekDays(iso: string): string[] {
  const debut = weekStart(iso);
  return Array.from({ length: 7 }, (_, index) => shiftDay(debut, index));
}

/**
 * La grille du mois : `null` pour les cases vides avant le 1er et après le
 * dernier jour, comme la grille existante. Le lundi reste la première colonne.
 */
export function monthGrid(iso: string): (string | null)[] {
  const parts = parseDay(iso);
  if (!parts) return [];
  const decalage = firstWeekday(parts.year, parts.month);
  const total = daysInMonth(parts.year, parts.month);
  const cases: (string | null)[] = Array.from({ length: decalage }, () => null);
  for (let jour = 1; jour <= total; jour += 1) cases.push(toIso(parts.year, parts.month, jour));
  return cases;
}

/** Décale d'une période : un jour, une semaine ou un mois. */
export function shiftPeriod(iso: string, view: CalendarView, delta: number): string {
  if (view === "day") return shiftDay(iso, delta);
  if (view === "week") return shiftDay(iso, delta * 7);
  const parts = parseDay(iso);
  if (!parts) return iso;
  const total = parts.year * 12 + (parts.month - 1) + Math.trunc(delta);
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const dernier = daysInMonth(year, month);
  return toIso(year, month, Math.min(parts.day, dernier));
}

/** Bornes inclusives de la période affichée. */
export function periodRange(iso: string, view: CalendarView): { from: string; to: string } {
  if (view === "day") return { from: iso, to: iso };
  if (view === "week") {
    const jours = weekDays(iso);
    return { from: jours[0], to: jours[jours.length - 1] };
  }
  const parts = parseDay(iso);
  if (!parts) return { from: iso, to: iso };
  return { from: toIso(parts.year, parts.month, 1), to: toIso(parts.year, parts.month, daysInMonth(parts.year, parts.month)) };
}

/** Forme minimale d'un événement : ce lib n'a besoin que de ces quatre champs. */
export type DatedEvent = { startDate: string; endDate?: string | null };

/**
 * Un événement occupe une journée s'il la **chevauche** : un événement du 3 au 5
 * apparaît les trois jours. Un `endDate` absent ou vide vaut « même jour ».
 * Les dates mal formées sont ignorées plutôt que de faire tomber l'écran.
 */
export function overlapsDay(event: DatedEvent, iso: string): boolean {
  if (!isValidDay(iso) || !isValidDay(event?.startDate ?? "")) return false;
  const fin = isValidDay(event.endDate ?? "") ? String(event.endDate) : event.startDate;
  const debut = event.startDate;
  return debut <= fin ? debut <= iso && iso <= fin : debut <= iso || iso <= fin;
}

/** Les événements d'une journée, dans l'ordre où ils sont fournis. */
export function eventsOnDay<T extends DatedEvent>(events: readonly T[], iso: string): T[] {
  return events.filter((event) => overlapsDay(event, iso));
}

/**
 * Les événements d'une période, groupés par jour — un événement qui dure trois
 * jours apparaît trois fois, une fois par case. Les jours sans événement ne
 * figurent pas dans la table : l'écran décide de la case vide.
 */
export function eventsByDay<T extends DatedEvent>(events: readonly T[], from: string, to: string): Record<string, T[]> {
  const table: Record<string, T[]> = {};
  if (!isValidDay(from) || !isValidDay(to) || from > to) return table;
  let jour = from;
  let garde = 0;
  while (jour <= to && garde < 400) {
    const trouves = eventsOnDay(events, jour);
    if (trouves.length) table[jour] = trouves;
    jour = shiftDay(jour, 1);
    garde += 1;
  }
  return table;
}

/** Le titre de la période : `AAAA-MM-JJ` pour un jour, la semaine pour une semaine, l'ancrage pour un mois. */
export function periodLabelKey(view: CalendarView): "day" | "week" | "month" {
  return view;
}
