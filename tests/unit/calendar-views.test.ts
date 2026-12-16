import { describe, expect, it } from "vitest";

import {
  eventsByDay,
  eventsOnDay,
  isValidDay,
  monthGrid,
  overlapsDay,
  periodRange,
  shiftDay,
  shiftPeriod,
  weekDays,
  weekStart,
  weekdayIndex,
} from "@/lib/calendar-views";

/**
 * V5-6.79 — les trois vues du calendrier.
 *
 * Aucun accès base, aucune horloge : ces fonctions sont des calculs de calendrier
 * et se vérifient par des dates choisies à la main — y compris les pièges :
 * changement d'année, 29 février, semaine à cheval sur deux mois, événement de
 * plusieurs jours.
 */
describe("la semaine commence le lundi", () => {
  it("trouve le lundi pour chaque jour de la semaine", () => {
    // 2026-11-23 est un lundi.
    expect(weekStart("2026-11-23")).toBe("2026-11-23");
    expect(weekStart("2026-11-24")).toBe("2026-11-23");
    expect(weekStart("2026-11-29")).toBe("2026-11-23");
  });

  it("donne le rang du jour, 0 = lundi", () => {
    expect(weekdayIndex("2026-11-23")).toBe(0);
    expect(weekdayIndex("2026-11-29")).toBe(6);
  });

  it("rend sept jours consécutifs, même à cheval sur deux mois", () => {
    const jours = weekDays("2026-12-30");
    expect(jours).toHaveLength(7);
    expect(jours[0]).toBe("2026-12-28");
    expect(jours[6]).toBe("2027-01-03");
    expect(new Set(jours).size).toBe(7);
  });
});

describe("le décalage de jours", () => {
  it("change de mois et d'année", () => {
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2027-01-01", -1)).toBe("2026-12-31");
    expect(shiftDay("2026-02-28", 1)).toBe("2026-03-01");
  });

  it("gère le 29 février d'une année bissextile", () => {
    expect(shiftDay("2028-02-28", 1)).toBe("2028-02-29");
    expect(shiftDay("2028-02-29", 1)).toBe("2028-03-01");
    expect(isValidDay("2026-02-29")).toBe(false);
  });

  it("refuse une date mal formée sans faire tomber l'écran", () => {
    expect(shiftDay("2026-13-01", 1)).toBe("2026-13-01");
    expect(isValidDay("2026-11-31")).toBe(false);
    expect(isValidDay("")).toBe(false);
  });
});

describe("la grille du mois", () => {
  it("place le 1er sous le bon jour de la semaine", () => {
    // 1er novembre 2026 = dimanche → 6 cases vides avant (lundi → samedi).
    const cases = monthGrid("2026-11-15");
    expect(cases.slice(0, 6)).toEqual([null, null, null, null, null, null]);
    expect(cases[6]).toBe("2026-11-01");
    expect(cases.filter(Boolean)).toHaveLength(30);
  });

  it("ne produit aucune case le mois suivant le dernier jour", () => {
    const cases = monthGrid("2026-02-10");
    expect(cases.filter(Boolean)).toHaveLength(28);
    // Le 1er février 2026 tombe un dimanche : six cases vides avant lui.
    expect(cases.indexOf("2026-02-01")).toBe(6);
    expect(cases.slice(0, 6).every((c) => c === null)).toBe(true);
  });
});

describe("les périodes", () => {
  it("donne les bornes de chaque vue", () => {
    expect(periodRange("2026-11-24", "day")).toEqual({ from: "2026-11-24", to: "2026-11-24" });
    expect(periodRange("2026-11-24", "week")).toEqual({ from: "2026-11-23", to: "2026-11-29" });
    expect(periodRange("2026-11-24", "month")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  });

  it("décale d'un jour, d'une semaine, d'un mois", () => {
    expect(shiftPeriod("2026-11-24", "day", 1)).toBe("2026-11-25");
    expect(shiftPeriod("2026-11-24", "week", -1)).toBe("2026-11-17");
    expect(shiftPeriod("2026-01-31", "month", 1)).toBe("2026-02-28");
    expect(shiftPeriod("2026-12-15", "month", 1)).toBe("2027-01-15");
  });
});

describe("les événements", () => {
  const evenements = [
    { id: 1, startDate: "2026-11-24", endDate: null },
    { id: 2, startDate: "2026-11-26", endDate: "2026-11-28" },
    { id: 3, startDate: "2026-12-02", endDate: "" },
  ];

  it("affiche un événement de plusieurs jours chaque jour qu'il couvre", () => {
    expect(overlapsDay(evenements[1], "2026-11-26")).toBe(true);
    expect(overlapsDay(evenements[1], "2026-11-27")).toBe(true);
    expect(overlapsDay(evenements[1], "2026-11-28")).toBe(true);
    expect(overlapsDay(evenements[1], "2026-11-29")).toBe(false);
  });

  it("traite un endDate vide comme « même jour »", () => {
    expect(eventsOnDay(evenements, "2026-12-02")).toHaveLength(1);
    expect(eventsOnDay(evenements, "2026-12-03")).toHaveLength(0);
  });

  it("groupe par jour sur une période, sans inventer de case vide", () => {
    const table = eventsByDay(evenements, "2026-11-23", "2026-11-29");
    expect(Object.keys(table).sort()).toEqual(["2026-11-24", "2026-11-26", "2026-11-27", "2026-11-28"]);
    expect(table["2026-11-26"].map((event) => event.id)).toEqual([2]);
  });

  it("ignore une date invalide au lieu de tout faire tomber", () => {
    expect(overlapsDay({ startDate: "n'importe quoi" }, "2026-11-24")).toBe(false);
    expect(eventsByDay(evenements, "2026-11-30", "2026-11-23")).toEqual({});
  });
});
