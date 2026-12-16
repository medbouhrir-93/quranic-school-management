import { describe, expect, it } from "vitest";

import { changedFrom, isAttendanceStatus, markAll, resetEntries, summarize, summaryLabel } from "@/lib/attendance-bulk";

/**
 * V5-6.79 — actions en masse du registre de présence.
 *
 * Ce qui est vérifié ici est ce qui peut faire mal : effacer une remarque,
 * modifier un élève hors périmètre, ou compter un « non saisi » comme une absence.
 */
const ELEVES = [1, 2, 3];

describe("marquer tout le monde", () => {
  it("applique le statut à tous les élèves demandés", () => {
    const registre = markAll(ELEVES, {}, "present");
    expect(registre[1].status).toBe("present");
    expect(registre[2].status).toBe("present");
    expect(registre[3].status).toBe("present");
  });

  it("ne touche qu'aux identifiants fournis", () => {
    const registre = markAll([1, 2], {}, "absent");
    expect(registre[3]).toBeUndefined();
  });

  it("n'efface jamais une remarque déjà écrite", () => {
    const avant = { 1: { status: "absent", notes: "malade, justificatif attendu" }, 2: { status: "present", notes: "" } };
    const apres = markAll(ELEVES, avant, "present");
    expect(apres[1]).toEqual({ status: "present", notes: "malade, justificatif attendu" });
    expect(apres[2].notes).toBe("");
  });

  it("ne modifie pas l'objet reçu", () => {
    const avant = { 1: { status: "absent", notes: "" } };
    markAll(ELEVES, avant, "present");
    expect(avant[1].status).toBe("absent");
  });
});

describe("revenir à l'état enregistré", () => {
  it("recopie les valeurs d'origine fournies", () => {
    const defaults = { 1: { status: "late", notes: "bus" }, 2: { status: "present", notes: "" } };
    const modifie = markAll(ELEVES, defaults, "absent");
    const remis = resetEntries(ELEVES, defaults);
    expect(remis[1]).toEqual({ status: "late", notes: "bus" });
    expect(remis[1].status).not.toBe(modifie[1].status);
  });

  it("rend une ligne vide plutôt qu'un statut inventé quand il n'y a pas d'origine", () => {
    const remis = resetEntries([9], {});
    expect(remis[9]).toEqual({ status: "", notes: "" });
  });
});

describe("compter", () => {
  it("sépare les quatre statuts et le non-saisi", () => {
    const registre = {
      1: { status: "present", notes: "" },
      2: { status: "late", notes: "" },
      3: { status: "absent", notes: "" },
      4: { status: "excused", notes: "" },
      5: { status: "", notes: "" },
    };
    const resume = summarize([1, 2, 3, 4, 5, 6], registre);
    expect(resume).toEqual({ present: 1, late: 1, absent: 1, excused: 1, unrecorded: 2, recorded: 4, total: 6 });
  });

  it("ne compte jamais un non-saisi comme une absence", () => {
    const resume = summarize([1, 2], {});
    expect(resume.absent).toBe(0);
    expect(resume.unrecorded).toBe(2);
  });

  it("dit clairement ce qui n'est pas saisi", () => {
    const texte = summaryLabel(summarize([1, 2, 3], { 1: { status: "present", notes: "" } }));
    expect(texte).toContain("1 present");
    expect(texte).toContain("2 not recorded");
    // Le zéro est écrit explicitement : « 0 absent » n'est pas la même chose
    // qu'une absence de mention, et les deux ne se confondent avec « non saisi ».
    expect(texte).toContain("0 absent");
  });
});

describe("les changements en attente", () => {
  it("liste seulement les lignes réellement modifiées", () => {
    const defaults = { 1: { status: "present", notes: "" }, 2: { status: "present", notes: "" }, 3: { status: "present", notes: "" } };
    const registre = { ...defaults, 2: { status: "absent", notes: "" }, 3: { status: "present", notes: "retard de bus" } };
    expect(changedFrom(ELEVES, registre, defaults)).toEqual([2, 3]);
  });

  it("ne signale rien quand rien n'a bougé", () => {
    const defaults = { 1: { status: "present", notes: "x" }, 2: { status: "absent", notes: "" }, 3: { status: "excused", notes: "" } };
    expect(changedFrom(ELEVES, { ...defaults }, defaults)).toEqual([]);
  });
});

describe("les statuts acceptés", () => {
  it("reconnaît exactement les quatre statuts de la route", () => {
    expect(isAttendanceStatus("present")).toBe(true);
    expect(isAttendanceStatus("late")).toBe(true);
    expect(isAttendanceStatus("left_early")).toBe(false);
    expect(isAttendanceStatus("")).toBe(false);
    expect(isAttendanceStatus(undefined)).toBe(false);
  });
});
