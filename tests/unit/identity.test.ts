import { describe, expect, it } from "vitest";
import {
  ACCOUNT_STATUSES,
  duplicateEmailMessage,
  emailKey,
  isAccountStatus,
  looksLikeEmail,
  sessionStillValid,
  signInVerdict,
  STATUS_MEANING,
} from "@/lib/identity";

/**
 * V5-6.74 — L'identité d'un compte, éprouvée sans base.
 *
 * Trois règles d'accès, et chacune a une conséquence concrète :
 *
 *  1. **L'état décide de l'entrée.** Un compte suspendu ne reçoit pas
 *     « identifiants invalides » : il reçoit la vérité, sinon l'utilisateur
 *     essaie vingt fois un mot de passe correct.
 *  2. **Une session se révoque.** La comparaison de version est stricte : un
 *     cookie d'une autre version ne vaut rien, dans les deux sens.
 *  3. **Une adresse est une clé.** `Marie@ecole.ca` et `marie@ecole.ca` sont le
 *     même compte, et le message parle d'adresse, pas de contrainte SQL.
 */

describe("l'état d'un compte", () => {
  it("n'a que trois valeurs, et les reconnaît", () => {
    expect(ACCOUNT_STATUSES).toEqual(["invited", "active", "suspended"]);
    for (const statut of ACCOUNT_STATUSES) expect(isAccountStatus(statut)).toBe(true);
    expect(isAccountStatus("inactive")).toBe(false);
    expect(isAccountStatus(null)).toBe(false);
  });

  it("laisse entrer un compte actif, et refuse les autres en le disant", () => {
    expect(signInVerdict("active")).toEqual({ ok: true });
    expect(signInVerdict("suspended")).toEqual({ ok: false, code: "suspended" });
    expect(signInVerdict("invited")).toEqual({ ok: false, code: "invited" });
  });

  it("refuse un état qu'il ne comprend pas plutôt que de l'interpréter", () => {
    // `inactive` vient d'Ahl Al-Quran avant ce lot : ce n'est pas « actif ».
    expect(signInVerdict("inactive")).toEqual({ ok: false, code: "unknown-status" });
    expect(signInVerdict(null)).toEqual({ ok: false, code: "unknown-status" });
    expect(signInVerdict("ACTIVE")).toEqual({ ok: false, code: "unknown-status" });
  });

  it("explique chaque état en une ligne, pour l'écran qui le propose", () => {
    for (const statut of ACCOUNT_STATUSES) {
      expect(STATUS_MEANING[statut].length).toBeGreaterThan(10);
    }
    expect(STATUS_MEANING.suspended).toContain("history stays");
  });
});

describe("la révocation de session", () => {
  it("accepte un cookie de la version courante", () => {
    expect(sessionStillValid(0, 0)).toBe(true);
    expect(sessionStillValid(3, 3)).toBe(true);
  });

  it("refuse un cookie plus ancien — c'est la révocation", () => {
    expect(sessionStillValid(2, 3)).toBe(false);
  });

  it("refuse aussi un cookie plus récent qu'une base restaurée", () => {
    // Après un retour arrière de sauvegarde, un cookie « du futur » ne vaut rien.
    expect(sessionStillValid(4, 3)).toBe(false);
  });

  it("traite l'absence de version comme zéro, pas comme un laissez-passer", () => {
    expect(sessionStillValid(null, 0)).toBe(true);
    expect(sessionStillValid(null, 1)).toBe(false);
    expect(sessionStillValid(undefined, undefined)).toBe(true);
  });
});

describe("l'adresse comme clé", () => {
  it("ignore la casse et les espaces, rien d'autre", () => {
    expect(emailKey("  Marie@Ecole.CA ")).toBe("marie@ecole.ca");
    expect(emailKey(null)).toBe("");
    // Le point et l'alias restent distincts : les confondre inventerait des collisions.
    expect(emailKey("marie.dubois@ecole.ca")).not.toBe(emailKey("mariedubois@ecole.ca"));
  });

  it("reconnaît une adresse plausible, et refuse le reste", () => {
    expect(looksLikeEmail("marie@ecole.ca")).toBe(true);
    expect(looksLikeEmail("marie@ecole")).toBe(false);
    expect(looksLikeEmail("marie ecole.ca")).toBe(false);
    expect(looksLikeEmail("")).toBe(false);
  });

  it("dit le doublon en français, pas en SQL", () => {
    const message = duplicateEmailMessage("Marie@Ecole.CA");
    expect(message).toContain("marie@ecole.ca");
    expect(message).not.toMatch(/constraint|duplicate key|unique/i);
  });
});
