import { describe, expect, it } from "vitest";
import {
  LEGACY_TARGETS, NAV_GROUPS, activeSection, allSections, defaultSectionId, groupById,
  groupsForRole, navSize, resolveNavTarget, sectionsForRole,
} from "@/lib/navigation";

/**
 * V5-6.63 — La carte de navigation, vérifiée avant d'être dessinée.
 *
 * Le défaut d'origine n'était pas visuel : c'était un défaut de **doublons**. Deux
 * entrées répondaient à la même question (vue d'ensemble / centre de contrôle ;
 * finances / relances ; cercle familial / parcours). Ce test interdit le retour
 * des doublons et garde la réduction : dix entrées au plus, quel que soit le rôle.
 */

describe("la carte", () => {
  it("tient en huit entrées pour la direction, et moins pour les autres (6.72)", () => {
    // V5-6.72 — Deux diapositives sont devenues des sections de l'école : la
    // direction passe de dix à huit entrées, l'enseignant de huit à six. Rien
    // n'a disparu : les deux sections sont dans Gestion de l'école.
    expect(navSize("admin")).toBe(8);
    expect(navSize("admin")).toBeLessThanOrEqual(10);
    expect(navSize("teacher")).toBe(6);
    expect(navSize("parent")).toBe(6);
    expect(navSize("student")).toBe(6);
  });

  it("Élèves et Outils pédagogiques ne sont plus des diapositives", () => {
    const ids = NAV_GROUPS.map((group) => group.id);
    expect(ids).not.toContain("students");
    expect(ids).not.toContain("teaching");
  });

  it("leurs anciennes adresses ouvrent la section correspondante de l'école", () => {
    expect(resolveNavTarget("students", "admin")).toEqual({ view: "school", section: "students" });
    expect(resolveNavTarget("#teaching", "admin")).toEqual({ view: "school", section: "teaching" });
    // Un rôle sans accès à l'école retombe sur sa première entrée, pas sur le vide.
    expect(resolveNavTarget("students", "parent").view).toBe("overview");
  });

  it("n'a aucun identifiant en double, ni entrée ni section", () => {
    const ids = NAV_GROUPS.map((group) => group.id);
    expect(new Set(ids).size).toBe(ids.length);
    const sections = allSections().map((row) => row.section.id);
    expect(new Set(sections).size).toBe(sections.length);
    // Une section ne peut pas porter le nom d'une entrée : `#journey` doit
    // désigner une seule chose.
    for (const id of sections) expect(ids).not.toContain(id);
  });

  it("chaque entrée a un libellé et au moins un rôle", () => {
    for (const group of NAV_GROUPS) {
      expect(group.labelKey).toMatch(/^nav\./);
      expect(group.roles.length).toBeGreaterThan(0);
    }
  });

  it("le centre de contrôle n'a plus sa propre diapositive", () => {
    expect(groupById("control-center")).toBeNull();
    expect(NAV_GROUPS.map((group) => group.id)).not.toContain("control-center");
  });

  it("les trois paires fusionnées existent comme sections, pas comme entrées", () => {
    const sections = allSections().map((row) => row.section.id);
    expect(sections).toEqual(expect.arrayContaining(["quran-games", "nourania", "circle", "journey", "registers", "reminders"]));
    for (const id of ["quran-games", "nourania", "journey", "reminders"]) {
      expect(NAV_GROUPS.map((group) => group.id)).not.toContain(id);
    }
  });
});

describe("les rôles", () => {
  it("la direction voit tout, les familles ne voient pas l'administration", () => {
    expect(groupsForRole("admin").map((group) => group.id)).toContain("finance");
    expect(groupsForRole("parent").map((group) => group.id)).not.toContain("finance");
    expect(groupsForRole("student").map((group) => group.id)).not.toContain("school");
    expect(groupsForRole("teacher").map((group) => group.id)).toContain("school");
  });

  it("les sections d'une entrée respectent le rôle", () => {
    const family = groupById("family");
    expect(family).not.toBeNull();
    expect(sectionsForRole(family!, "parent").map((section) => section.id)).toEqual(["circle", "journey"]);
    expect(defaultSectionId(family!, "parent")).toBe("circle");
    const single = groupById("overview");
    expect(sectionsForRole(single!, "admin")).toEqual([]);
    expect(defaultSectionId(single!, "admin")).toBeNull();
  });

  it("une section refusée retombe sur la première accessible", () => {
    const finance = groupById("finance")!;
    expect(activeSection(finance, "admin", "reminders")).toBe("reminders");
    expect(activeSection(finance, "admin", "inconnue")).toBe("registers");
  });
});

describe("les anciennes adresses mènent encore quelque part", () => {
  it("chaque cible héritée pointe vers une entrée réelle du rôle", () => {
    for (const [legacy, target] of Object.entries(LEGACY_TARGETS)) {
      const group = groupById(target.view);
      expect(group, `${legacy} → ${target.view}`).not.toBeNull();
      if (!target.section) continue;
      // V5-6.72 — Deux familles de cibles : celles des entrées qui déclarent
      // leurs sections dans la carte (`finance`, `family`, `practice`), et celles
      // de Gestion de l'école, dont les sections vivent dans l'écran lui-même.
      if (group!.sections?.length) {
        expect(sectionsForRole(group!, "admin").map((section) => section.id)).toContain(target.section);
      } else {
        expect(group!.id, `${legacy} → ${target.view}`).toBe("school");
        expect(["students", "teaching"]).toContain(target.section);
      }
    }
  });

  it("résout les anciennes entrées vers leur nouvelle section", () => {
    expect(resolveNavTarget("journey", "parent")).toEqual({ view: "family", section: "journey" });
    expect(resolveNavTarget("reminders", "admin")).toEqual({ view: "finance", section: "reminders" });
    expect(resolveNavTarget("quran-games", "student")).toEqual({ view: "practice", section: "quran-games" });
    expect(resolveNavTarget("nourania", "teacher")).toEqual({ view: "practice", section: "nourania" });
    expect(resolveNavTarget("control-center", "admin")).toEqual({ view: "overview", section: null });
  });

  it("accepte le dièse et les espaces", () => {
    expect(resolveNavTarget("#reminders", "admin")).toEqual({ view: "finance", section: "reminders" });
    expect(resolveNavTarget("  journey  ", "admin")).toEqual({ view: "family", section: "journey" });
  });

  it("refuse une entrée interdite au rôle, sans écran blanc", () => {
    expect(resolveNavTarget("finance", "parent")).toEqual({ view: "overview", section: null });
    expect(resolveNavTarget("reminders", "student")).toEqual({ view: "overview", section: null });
    expect(resolveNavTarget("inexistant", "admin")).toEqual({ view: "overview", section: null });
    expect(resolveNavTarget("", "admin")).toEqual({ view: "overview", section: null });
  });

  it("ouvre une entrée sans section sur sa vue, et une entrée à sections sur la première", () => {
    expect(resolveNavTarget("learning", "student")).toEqual({ view: "learning", section: null });
    expect(resolveNavTarget("practice", "student")).toEqual({ view: "practice", section: "quran-games" });
    expect(resolveNavTarget("family", "parent")).toEqual({ view: "family", section: "circle" });
  });
});
