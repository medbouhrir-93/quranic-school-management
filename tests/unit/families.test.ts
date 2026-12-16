import { describe, expect, it } from "vitest";
import {
  FAMILY_COLUMNS,
  detectDuplicate,
  duplicateMessage,
  familyCode,
  familyOrder,
  familySummary,
  fold,
  guardianCovers,
  guardianScope,
  importSummary,
  isGuardianRole,
  normalizePhone,
  phoneKey,
  planFamilyImport,
  suggestFamilyName,
  surnameOf,
  uncoveredStudents,
  type KnownContact,
} from "@/lib/families";

/**
 * V5-6.75 — Les règles de la famille, sans base de données.
 *
 * Quatre choses à prouver, et rien de plus :
 *
 *  1. **le rapprochement ne se trompe pas de sens** : l'adresse et le téléphone
 *     rapprochent, un nom seul ne rapproche jamais ;
 *  2. **un numéro est un numéro** : `+1 (514) 555-0142`, `514-555-0142` et
 *     `15145550142` désignent la même personne ;
 *  3. **un tuteur ne voit que ce qu'on lui donne** — un périmètre vide veut dire
 *     toute la famille, pas aucun enfant ;
 *  4. **l'import dit la vérité avant d'écrire**, y compris le refus d'une ligne.
 */

const connus: KnownContact[] = [
  { familyId: 1, familyName: "Famille Haddad", guardianName: "Samir Haddad", phone: "+1 514 555 0142", email: "samir@exemple.ca" },
  { familyId: 2, familyName: "Famille Karim", guardianName: "Laila Karim", phone: "+1 514 555 0199", email: "laila@exemple.ca" },
];

describe("une famille a un code", () => {
  it("écrit FAM-0007, et s'allonge plutôt que de mentir", () => {
    expect(familyCode(7)).toBe("FAM-0007");
    expect(familyCode(12345)).toBe("FAM-12345");
    expect(familyCode(0)).toBe("FAM-0001");
  });

  it("nomme une famille d'après le nom de ses tuteurs", () => {
    expect(surnameOf("Samir Haddad")).toBe("Haddad");
    expect(suggestFamilyName(["Samir Haddad", "Amina Haddad"])).toBe("Famille Haddad");
    expect(suggestFamilyName(["Samir Haddad", "Laila Karim"])).toBe("Famille Haddad – Karim");
    expect(suggestFamilyName([])).toBe("Famille");
  });

  it("ignore accents et casse quand il compare des noms", () => {
    expect(fold("  Amélie   HADDAD ")).toBe("amelie haddad");
    expect(suggestFamilyName(["Samir haddad", "Amina HADDAD"])).toBe("Famille haddad");
  });
});

describe("un numéro de téléphone est une clé", () => {
  it("reconnaît le même numéro écrit de trois façons", () => {
    expect(phoneKey("+1 (514) 555-0142")).toBe("5550142  ".replace(/\s/g, "").slice(0, 0) + phoneKey("5145550142"));
    expect(phoneKey("+1 (514) 555-0142")).toBe(phoneKey("514-555-0142"));
    expect(phoneKey("15145550142")).toBe(phoneKey("514 555 0142"));
  });

  it("refuse un numéro qui n'en est pas un", () => {
    expect(normalizePhone("")).toEqual({ ok: false, reason: "empty" });
    expect(normalizePhone("12345")).toEqual({ ok: false, reason: "tooShort" });
    expect(normalizePhone("+1 514 555 0142").ok).toBe(true);
  });
});

describe("le rapprochement des doublons", () => {
  it("rapproche par adresse, quelle que soit la casse", () => {
    const hit = detectDuplicate({ name: "Autre nom", email: "SAMIR@Exemple.CA" }, connus);
    expect(hit?.reason).toBe("email");
    expect(hit?.level).toBe("strong");
    expect(hit?.familyId).toBe(1);
  });

  it("rapproche par téléphone quand l'adresse diffère", () => {
    const hit = detectDuplicate({ name: "Amina Haddad", phone: "1 514 555 0142" }, connus);
    expect(hit?.reason).toBe("phone");
    expect(hit?.level).toBe("strong");
  });

  it("signale un nom identique sans jamais le déclarer doublon", () => {
    const hit = detectDuplicate({ name: "Laila Karim" }, connus);
    expect(hit?.reason).toBe("name");
    expect(hit?.level).toBe("weak");
  });

  it("ne rapproche rien quand tout diffère", () => {
    expect(detectDuplicate({ name: "Yusuf Diop", phone: "+1 438 555 0000", email: "yusuf@exemple.ca" }, connus)).toBeNull();
  });

  it("dit quoi faire, pas ce qui a échoué", () => {
    const fort = detectDuplicate({ email: "samir@exemple.ca" }, connus);
    expect(duplicateMessage(fort!)).toContain("Rattachez le tuteur");
    const faible = detectDuplicate({ name: "Laila Karim" }, connus);
    expect(duplicateMessage(faible!)).toContain("Vérifiez");
  });
});

describe("ce qu'un tuteur couvre", () => {
  it("couvre toute la famille quand aucun périmètre n'est écrit", () => {
    const lien = { guardianId: 1, studentIds: [] };
    expect(guardianCovers(lien, 42)).toBe(true);
    expect(guardianScope(lien, [10, 11, 12])).toEqual([10, 11, 12]);
  });

  it("ne couvre que ses enfants quand un périmètre est écrit", () => {
    const lien = { guardianId: 2, studentIds: [11] };
    expect(guardianCovers(lien, 10)).toBe(false);
    expect(guardianCovers(lien, 11)).toBe(true);
    expect(guardianScope(lien, [10, 11, 12])).toEqual([11]);
  });

  it("nomme les enfants que personne ne couvre", () => {
    expect(uncoveredStudents([{ guardianId: 1, studentIds: [10] }], [10, 11])).toEqual([11]);
    expect(uncoveredStudents([{ guardianId: 1, studentIds: [] }], [10, 11])).toEqual([]);
  });
});

describe("le bilan d'une famille", () => {
  it("dit qu'une famille sans contact est injoignable", () => {
    const resume = familySummary({
      name: "Famille Haddad", code: "FAM-0001",
      guardians: [{ name: "Samir Haddad", role: "father", isPrimary: true }],
      studentIds: [1, 2],
    });
    expect(resume.children).toBe(2);
    expect(resume.unreachable).toBe(true);
    expect(resume.gaps).toContain("contact");
  });

  it("ne signale rien quand tout est là", () => {
    const resume = familySummary({
      name: "Famille Haddad", code: "FAM-0001",
      guardians: [{ name: "Samir Haddad", role: "father", phone: "+1 514 555 0142", isPrimary: true }],
      studentIds: [1],
    });
    expect(resume.gaps).toEqual([]);
    expect(resume.primaryGuardian).toBe("Samir Haddad");
  });

  it("met les familles incomplètes en tête de liste", () => {
    const ordre = [
      { name: "Zaynab", summary: { gaps: [] } },
      { name: "Haddad", summary: { gaps: ["contact"] } },
      { name: "Karim", summary: { gaps: [] } },
    ].sort(familyOrder);
    expect(ordre[0].name).toBe("Haddad");
  });
});

describe("l'import des familles", () => {
  const lignes = [
    { line: 2, family: "Famille Haddad", guardian: "Samir Haddad", role: "father", phone: "+1 514 555 0142", email: "", children: "A1042;A1043" },
    { line: 3, family: "Famille Sow", guardian: "Awa Sow", role: "mother", phone: "+1 438 555 0022", email: "awa@exemple.ca", children: "A2001" },
    { line: 4, family: "", guardian: "", role: "", phone: "", email: "", children: "" },
    { line: 5, family: "Famille Ndour", guardian: "Cheikh Ndour", role: "oncle", phone: "", email: "", children: "A3001" },
    { line: 6, family: "Famille Test", guardian: "Quelqu'un", role: "guardian", phone: "123", email: "", children: "" },
    { line: 7, family: "Famille Ba", guardian: "Mamadou Ba", role: "father", phone: "+1 514 555 0777", email: "", children: "A4001;A4002" },
  ];

  it("compte ce qui sera créé, rattaché, refusé", () => {
    const plan = planFamilyImport(lignes, connus);
    expect(plan.counts.new).toBe(2);         // Sow et Ba
    expect(plan.counts.duplicate).toBe(1);  // Haddad : le téléphone de Samir existe déjà
    expect(plan.counts.rejected).toBe(3);   // ligne sans tuteur, rôle inconnu, téléphone trop court
  });

  it("rattache un contact déjà connu au lieu de créer une seconde famille", () => {
    const plan = planFamilyImport(lignes, connus);
    const rattachement = plan.entries.find((entree) => entree.status === "duplicate");
    expect(rattachement && rattachement.status === "duplicate" && rattachement.familyName).toBe("Famille Haddad");
    expect(plan.reusable).toBe(1);
  });

  it("garde le numéro d'admission de chaque enfant", () => {
    const plan = planFamilyImport(lignes, connus);
    const ba = plan.entries.find((entree) => entree.status === "new" && entree.familyName === "Famille Ba");
    expect(ba && ba.status === "new" && ba.children).toEqual(["A4001", "A4002"]);
  });

  it("résume le plan en une phrase lisible", () => {
    const phrase = importSummary(planFamilyImport(lignes, connus));
    expect(phrase).toContain("à créer");
    expect(phrase).toContain("refusée");
  });

  it("nomme ses colonnes, dans l'ordre du modèle", () => {
    expect(FAMILY_COLUMNS).toEqual(["family", "guardian", "role", "phone", "email", "children"]);
  });

  it("n'accepte que les quatre liens de parenté connus", () => {
    expect(isGuardianRole("mother")).toBe(true);
    expect(isGuardianRole("oncle")).toBe(false);
  });
});
