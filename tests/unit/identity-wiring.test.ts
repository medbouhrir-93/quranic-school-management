import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { tr } from "@/i18n";
import { groupById } from "@/lib/navigation";

/**
 * V5-6.74 — Le branchement, et les deux promesses de la vague.
 *
 *  · **Aucune nouvelle navigation.** L'état d'un compte et sa carte d'accès
 *    vivent dans la section des rôles qui existait déjà, des deux côtés.
 *  · **Aucun texte brut.** Les libellés du panneau existent en trois langues :
 *    une clé anglaise au milieu d'un écran arabe est le défaut le plus visible.
 *
 * Et la décision laissée ouverte par le 6.72 : le journal d'audit se lit avec le
 * droit `audit.view`, dans l'écran comme dans l'API.
 */

const racine = process.cwd();
const lire = (relatif: string) => readFileSync(join(racine, relatif), "utf8");

describe("le panneau des comptes", () => {
  const panneau = lire("src/components/identity/account-access-panel.tsx");

  it("est monté dans la section des rôles des deux écoles, pas ailleurs", () => {
    expect(lire("src/components/views/school-admin.tsx")).toContain('<AccountAccessPanel school="otrojah" />');
    expect(lire("src/components/ahl-alquran/aq-dashboard.tsx")).toContain('<AccountAccessPanel school="ahl-alquran" />');
    // Et il n'est monté nulle part dans une entrée de navigation.
    expect(lire("src/lib/navigation.ts")).not.toContain("account-access");
  });

  it("ne propose que trois gestes d'accès, et la carte", () => {
    for (const geste of ['"suspend"', '"activate"', '"revoke-sessions"', "AccessCard"]) {
      expect(panneau, geste).toContain(geste);
    }
    // Aucun geste destructeur : on ne supprime pas un compte, on le ferme.
    expect(panneau).not.toContain("delete");
  });

  it("dit que la carte n'ouvre rien", () => {
    expect(panneau).toContain("it identifies, it does not open");
    expect(panneau).not.toContain("QRCode");
    expect(panneau).not.toContain("qr-code");
  });

  it("affiche l'état d'entrée et les sessions ouvertes", () => {
    for (const champ of ["lastLoginAt", "activeSessions", "status", "suspendedAt"]) {
      expect(panneau, champ).toContain(champ);
    }
  });

  it("s'imprime par la zone d'impression déjà prévue", () => {
    expect(panneau).toContain("print-area");
    expect(lire("src/app/globals.css")).toContain(".print-area");
  });
});

describe("le journal d'audit se lit avec le droit", () => {
  it("la route et l'écran demandent le même droit", () => {
    expect(lire("src/app/api/audit/route.ts")).toContain('holdsPermission(user, school, "audit.view")');
    expect(lire("src/components/views/school-admin.tsx")).toContain('admin={allows("audit.view")}');
  });
});

describe("la navigation n'a pas bougé", () => {
  it("toujours huit entrées, aucune « comptes » ni « identité »", () => {
    const attendus = ["overview", "learning", "quran", "practice", "school", "family", "finance", "calendar"];
    for (const id of attendus) expect(groupById(id), id).not.toBeNull();
    for (const intrus of ["accounts", "identity", "users", "access"]) {
      expect(groupById(intrus), intrus).toBeNull();
    }
  });
});

describe("les libellés du panneau existent en trois langues", () => {
  const cles = [
    "Accounts and access", "Who can sign in, and until when", "Suspended", "Account",
    "State", "Last sign-in", "Sessions", "Reactivate", "Suspend", "Revoke sessions",
    "Access card", "Print", "Account number", "School year", "Card issued",
    "The change could not be applied.", "No account matches this filter.",
  ];

  it("aucune clé anglaise ne peut apparaître dans un écran arabe", () => {
    for (const cle of cles) {
      // L'anglais est la clé : c'est sa nature, pas un oubli.
      expect(tr("en", cle)).toBe(cle);
      for (const langue of ["fr", "ar"] as const) {
        const texte = tr(langue, cle);
        expect(texte, `${cle} (${langue})`).not.toBe(cle);
        expect(texte.trim().length, `${cle} (${langue})`).toBeGreaterThan(0);
      }
    }
  });

  it("l'arabe est de l'arabe, le français du français", () => {
    expect(tr("ar", "Suspended")).toMatch(/[\u0600-\u06FF]/);
    expect(tr("fr", "Suspended")).toBe("Suspendu");
  });
});
