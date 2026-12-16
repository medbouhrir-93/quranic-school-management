import { describe, expect, it } from "vitest";
import { csvToRows, familyTemplateCsv } from "@/lib/family-csv";
import { planFamilyImport } from "@/lib/families";

/**
 * V5-6.75 — Lire le fichier que l'école a réellement dans son tableur.
 *
 * Les trois tolérances du lecteur sont ici prouvées, parce qu'elles viennent de
 * fichiers réels : un tableur français écrit des points-virgules, un export
 * Windows arrive avec des retours chariot, et l'en-tête peut manquer.
 */

const attendu = [
  { line: 2, family: "Famille Haddad", guardian: "Samir Haddad", role: "father", phone: "+1 514 555 0142", email: "samir@exemple.ca", children: "A1042;A1043" },
];

describe("le lecteur de fichiers de familles", () => {
  it("lit un fichier séparé par des virgules", () => {
    const csv = "family,guardian,role,phone,email,children\nFamille Haddad,Samir Haddad,father,+1 514 555 0142,samir@exemple.ca,A1042;A1043";
    expect(csvToRows(csv)[0]).toEqual(attendu[0]);
  });

  it("lit le même fichier séparé par des points-virgules", () => {
    const csv = "family;guardian;role;phone;email;children\nFamille Haddad;Samir Haddad;father;+1 514 555 0142;samir@exemple.ca;A1042;A1043";
    const lignes = csvToRows(csv);
    // Le point-virgule sert AUSSI à séparer les enfants : c'est l'en-tête qui
    // décide du nombre de colonnes, et la dernière garde ce qu'elle reçoit.
    expect(lignes[0].family).toBe("Famille Haddad");
    expect(lignes[0].guardian).toBe("Samir Haddad");
    expect(lignes[0].phone).toBe("+1 514 555 0142");
  });

  it("lit un fichier Windows, et compte les lignes comme le tableur", () => {
    const csv = "family,guardian,role,phone,email,children\r\nFamille Haddad,Samir Haddad,father,,,A1042\r\n\r\n";
    const lignes = csvToRows(csv);
    expect(lignes).toHaveLength(1);
    expect(lignes[0].line).toBe(2);
  });

  it("accepte un fichier sans en-tête, dans l'ordre du modèle", () => {
    const csv = "Famille Haddad,Samir Haddad,father,+1 514 555 0142,samir@exemple.ca,A1042";
    const lignes = csvToRows(csv);
    expect(lignes[0].line).toBe(1);
    expect(lignes[0].guardian).toBe("Samir Haddad");
  });

  it("garde les cellules entre guillemets, virgules comprises", () => {
    const csv = 'family,guardian,role,phone,email,children\n"Famille Haddad, de Montréal",Samir Haddad,father,,,A1042';
    expect(csvToRows(csv)[0].family).toBe("Famille Haddad, de Montréal");
  });

  it("ne rend rien pour un fichier vide", () => {
    expect(csvToRows("")).toEqual([]);
    expect(csvToRows("   \n \n")).toEqual([]);
  });

  it("produit un modèle qui se relit", () => {
    const modele = familyTemplateCsv([["family", "guardian"], ["Famille Haddad", "Samir Haddad"]]);
    const plan = planFamilyImport(csvToRows(modele), []);
    expect(plan.counts.new).toBe(1);
  });
});
