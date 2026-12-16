import { describe, expect, it } from "vitest";

import {
  buildCsvImport,
  detecterSeparateur,
  modeleCsv,
  normaliserEntete,
  signatureItem,
  CSV_MAX_OPTIONS,
} from "@/lib/tajweed-csv-import";

/**
 * V5-6.97 — Lecture et validation d'un CSV de questions de Tajwid.
 *
 * Ce module est la seule porte d'entrée des questions écrites à la main : tout ce
 * que l'enseignant saisit passe par lui. Trois familles de tests, dans l'ordre de
 * ce qui peut coûter cher :
 *
 *   1. la LECTURE — un fichier exporté par Excel (point-virgule, BOM, CRLF,
 *      contenu entre guillemets, texte arabe) doit passer sans retouche ;
 *   2. la VALIDATION — une ligne douteuse est refusée avec son numéro de ligne,
 *      jamais devinée. Une bonne réponse décalée d'un rang est une erreur de
 *      pédagogie, pas un détail ;
 *   3. la SIGNATURE — réimporter le même fichier ne crée aucun doublon, et un
 *      item porteur d'un `code` garde son identité même si son texte change.
 */

const entete =
  "question_ar,option1_ar,option2_ar,option3_ar,bonne_reponse,categorie,difficulte,explication_ar";

function fichier(...lignes: string[]): string {
  return [entete, ...lignes].join("\n");
}

/** Même chose, en cinq colonnes : la majorité des cas n'a pas besoin des huit. */
const enteteCourt = "question_ar,option1_ar,option2_ar,bonne_reponse,categorie";

function court(...lignes: string[]): string {
  return [enteteCourt, ...lignes].join("\n");
}

const ligneValide =
  '"كم حركة يمتد فيها المد الطبيعي؟","حركتان","أربع حركات","ست حركات",1,madd,1,"المد الطبيعي حركتان."';

describe("lecture du fichier", () => {
  it("lit une ligne simple et place la bonne réponse", () => {
    const plan = buildCsvImport(fichier(ligneValide));
    expect(plan.erreurs).toEqual([]);
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0].correctIndex).toBe(0);
    expect(plan.items[0].rule).toBe("madd");
    expect(plan.items[0].difficulty).toBe(1);
    expect(plan.items[0].options).toHaveLength(3);
    expect(plan.items[0].prompt.ar).toContain("المد الطبيعي");
  });

  it("reconnaît le point-virgule d'Excel français", () => {
    const texte = "question_ar;option1_ar;option2_ar;bonne_reponse;categorie\nسؤال;أ;ب;2;ghunnah";
    const plan = buildCsvImport(texte);
    expect(plan.separateur).toBe(";");
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0].correctIndex).toBe(1);
  });

  it("reconnaît la tabulation", () => {
    expect(detecterSeparateur("a\tb\tc")).toBe("\t");
    expect(detecterSeparateur("a;b;c")).toBe(";");
    expect(detecterSeparateur("a,b,c")).toBe(",");
  });

  it("accepte une virgule à l'intérieur d'un champ entre guillemets", () => {
    const texte = court('"سؤال, فيه فاصلة","أ","ب",1,ikhfa');
    const plan = buildCsvImport(texte);
    expect(plan.erreurs).toEqual([]);
    expect(plan.items[0].prompt.ar).toBe("سؤال, فيه فاصلة");
  });

  it("accepte un guillemet doublé", () => {
    const texte = court('"سؤال فيه ""علامة""","أ","ب",1,ikhfa');
    const plan = buildCsvImport(texte);
    expect(plan.items[0].prompt.ar).toBe('سؤال فيه "علامة"');
  });

  it("accepte un champ sur plusieurs lignes et garde les numéros de ligne justes", () => {
    const texte = [
      enteteCourt,
      '"سؤال على',
      'سطرين","أ","ب",1,ikhfa',
      '"سؤال ثالث","أ","ب",9,ikhfa', // erreur : 9e proposition inexistante
    ].join("\n");
    const plan = buildCsvImport(texte);
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0].prompt.ar).toContain("سطرين");
    expect(plan.erreurs).toHaveLength(1);
    // La ligne fautive est la quatrième ligne PHYSIQUE du fichier.
    expect(plan.erreurs[0].ligne).toBe(4);
  });

  it("absorbe le BOM et les fins de ligne Windows", () => {
    const texte = "\uFEFF" + fichier(ligneValide).replace(/\n/g, "\r\n");
    const plan = buildCsvImport(texte);
    expect(plan.erreurs).toEqual([]);
    expect(plan.items).toHaveLength(1);
    expect(plan.colonnesIgnorees).toEqual([]);
  });

  it("ignore les lignes vides", () => {
    const texte = fichier(ligneValide, "", "   ", ligneValide.replace("حركتان", "حركتين"));
    const plan = buildCsvImport(texte);
    expect(plan.lignes).toBe(2);
    expect(plan.items).toHaveLength(2);
  });

  it("accepte les en-têtes accentués, en parenthèses et dans un autre ordre", () => {
    const texte = [
      "Catégorie;Bonne réponse;Question (AR);Option 1 AR;Option 2 AR",
      "qalqalah;2;سؤال;أ;ب",
    ].join("\n");
    const plan = buildCsvImport(texte);
    expect(plan.erreurs).toEqual([]);
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0].rule).toBe("qalqalah");
    expect(plan.items[0].correctIndex).toBe(1);
  });

  it("normalise un en-tête sans se tromper de famille", () => {
    expect(normaliserEntete("Bonne réponse")).toBe("bonne_reponse");
    expect(normaliserEntete("Question (AR)")).toBe("question_ar");
    expect(normaliserEntete("  OPTION 2 FR ")).toBe("option_2_fr");
  });
});

describe("fichiers refusés d'emblée", () => {
  it("refuse un fichier vide", () => {
    expect(buildCsvImport("").erreurs[0].message).toContain("vide");
    expect(buildCsvImport("   \n\n").erreurs[0].message).toContain("vide");
  });

  it("refuse un guillemet non fermé", () => {
    const plan = buildCsvImport(fichier('"سؤال غير مغلق,"أ","ب",1,ikhfa'));
    expect(plan.items).toHaveLength(0);
    expect(plan.erreurs[0].message).toContain("guillemet");
  });

  it("refuse l'absence de colonne de question", () => {
    const plan = buildCsvImport("option1_ar,option2_ar,bonne_reponse\nأ,ب,1");
    expect(plan.erreurs[0].message).toContain("question");
  });

  it("refuse l'absence de proposition", () => {
    const plan = buildCsvImport("question_ar,bonne_reponse\nسؤال,1");
    expect(plan.erreurs[0].message).toContain("proposition");
  });

  it("refuse l'absence de colonne bonne_reponse", () => {
    const plan = buildCsvImport("question_ar,option1_ar,option2_ar\nسؤال,أ,ب");
    expect(plan.erreurs[0].message).toContain("bonne_reponse");
  });

  it("refuse un en-tête sans ligne de données", () => {
    const plan = buildCsvImport(entete);
    expect(plan.items).toHaveLength(0);
    expect(plan.erreurs[0].message).toContain("aucune ligne");
  });
});

describe("validation d'une ligne", () => {
  it("refuse une question vide", () => {
    const plan = buildCsvImport(fichier('"","أ","ب",1,ikhfa'));
    expect(plan.items).toHaveLength(0);
    expect(plan.erreurs[0]).toEqual({ ligne: 2, message: "question vide" });
  });

  it("refuse une seule proposition", () => {
    const texte = "question_ar,option1_ar,option2_ar,bonne_reponse\nسؤال,أ,,1";
    const plan = buildCsvImport(texte);
    expect(plan.items).toHaveLength(0);
    expect(plan.erreurs[0].message).toContain("au moins deux");
  });

  it("refuse un trou au milieu des propositions", () => {
    const texte = "question_ar,option1_ar,option2_ar,option3_ar,bonne_reponse\nسؤال,أ,,ج,1";
    const plan = buildCsvImport(texte);
    expect(plan.items).toHaveLength(0);
    expect(plan.erreurs[0].message).toContain("milieu");
  });

  it("refuse une bonne réponse hors des propositions", () => {
    const plan = buildCsvImport(court('"سؤال","أ","ب",5,ikhfa'));
    expect(plan.items).toHaveLength(0);
    expect(plan.erreurs[0].message).toContain("proposition(s)");
  });

  it("accepte le TEXTE d'une proposition comme bonne réponse", () => {
    const plan = buildCsvImport(court('"سؤال","أ","ب",ب,ikhfa'));
    expect(plan.erreurs).toEqual([]);
    expect(plan.items[0].correctIndex).toBe(1);
  });

  it("refuse une bonne réponse qui n'est ni un numéro ni une proposition", () => {
    const plan = buildCsvImport(court('"سؤال","أ","ب",ج,ikhfa'));
    expect(plan.erreurs[0].message).toContain("ne correspond");
  });

  it("refuse deux propositions identiques", () => {
    const plan = buildCsvImport(court('"سؤال","أ","أ",1,ikhfa'));
    expect(plan.erreurs[0].message).toContain("répétée");
  });

  it("refuse une ligne en double dans le même fichier", () => {
    const plan = buildCsvImport(fichier(ligneValide, ligneValide));
    expect(plan.items).toHaveLength(1);
    expect(plan.erreurs[0].message).toContain("double");
  });

  it("accepte jusqu'à six propositions, refuse la septième", () => {
    expect(CSV_MAX_OPTIONS).toBe(6);
    const colonnes = Array.from({ length: 7 }, (_, i) => `option${i + 1}_ar`);
    const texte = [
      ["question_ar", ...colonnes, "bonne_reponse"].join(","),
      ["سؤال", "أ", "ب", "ج", "د", "ه", "و", "ز", "1"].join(","),
    ].join("\n");
    const plan = buildCsvImport(texte);
    // La 7e proposition n'a pas de colonne reconnue : la ligne reste valide à 6.
    expect(plan.items[0].options).toHaveLength(6);
  });
});

describe("langues", () => {
  it("recopie l'arabe en fr et en quand les traductions manquent, et le dit", () => {
    const plan = buildCsvImport(fichier(ligneValide));
    const item = plan.items[0];
    expect(item.prompt.fr).toBe(item.prompt.ar);
    expect(item.prompt.en).toBe(item.prompt.ar);
    expect(plan.avertissements.some((a) => a.message.includes("recopié"))).toBe(true);
  });

  it("garde les traductions quand elles sont fournies", () => {
    const texte = [
      "question_ar,question_fr,question_en,option1_ar,option2_ar,option1_fr,option2_fr,bonne_reponse",
      "سؤال,Question,Question EN,أ,ب,A,B,1",
    ].join("\n");
    const plan = buildCsvImport(texte);
    const item = plan.items[0];
    expect(item.prompt).toEqual({ ar: "سؤال", fr: "Question", en: "Question EN" });
    expect(item.options[0]).toEqual({ ar: "أ", fr: "A", en: "أ" });
  });

  it("ne signale aucun repli quand les trois langues sont là", () => {
    const texte = [
      "question_ar,question_fr,question_en,option1_ar,option2_ar,option1_fr,option2_fr,option1_en,option2_en,bonne_reponse,explication_ar,explication_fr,explication_en",
      "سؤال,Q,QE,أ,ب,A,B,AE,BE,1,شرح,Expl,Expl EN",
    ].join("\n");
    const plan = buildCsvImport(texte);
    expect(plan.avertissements).toEqual([]);
  });
});

describe("catégories", () => {
  it("accepte une catégorie nouvelle en le signalant", () => {
    const plan = buildCsvImport(court('"سؤال","أ","ب",1,sifat'));
    expect(plan.items[0].rule).toBe("sifat");
    expect(plan.avertissements.some((a) => a.message.includes("nouvelle"))).toBe(true);
  });

  it("ramène une catégorie écrite avec espaces et majuscules à un identifiant", () => {
    const plan = buildCsvImport(court('"سؤال","أ","ب",1,"Madd Naturel"'));
    expect(plan.items[0].rule).toBe("madd-naturel");
    expect(plan.avertissements.some((a) => a.message.includes("enregistrée comme"))).toBe(true);
  });

  it("refuse une catégorie en caractères arabes plutôt que d'inventer une romanisation", () => {
    const plan = buildCsvImport(court('"سؤال","أ","ب",1,مد'));
    expect(plan.items).toHaveLength(0);
    expect(plan.erreurs[0].message).toContain("identifiant latin");
  });

  it("met tajweed par défaut quand la colonne catégorie est absente", () => {
    const texte = "question_ar,option1_ar,option2_ar,bonne_reponse\nسؤال,أ,ب,1";
    const plan = buildCsvImport(texte);
    expect(plan.items[0].rule).toBe("tajweed");
  });

  it("ramène une difficulté hors bornes dans 1-3 en le signalant", () => {
    const texte = "question_ar,option1_ar,option2_ar,bonne_reponse,categorie,difficulte\nسؤال,أ,ب,1,ikhfa,7";
    const plan = buildCsvImport(texte);
    expect(plan.items[0].difficulty).toBe(3);
    expect(plan.avertissements.some((a) => a.message.includes("difficulté"))).toBe(true);
  });

  it("refuse une difficulté qui n'est pas un nombre", () => {
    const texte = 'question_ar,option1_ar,option2_ar,bonne_reponse,categorie,difficulte\nسؤال,أ,ب,1,ikhfa,"facile"';
    const plan = buildCsvImport(texte);
    expect(plan.items).toHaveLength(0);
    expect(plan.erreurs[0].message).toContain("difficulté");
  });
});

describe("signature", () => {
  const options = [
    { ar: "أ", fr: "أ", en: "أ" },
    { ar: "ب", fr: "ب", en: "ب" },
  ];

  it("donne la même signature au même contenu", () => {
    const a = signatureItem({ prompt: { ar: "سؤال", fr: "سؤال", en: "سؤال" }, options });
    const b = signatureItem({ prompt: { ar: "سؤال", fr: "سؤال", en: "سؤال" }, options });
    expect(a).toBe(b);
    expect(a.startsWith("csv:")).toBe(true);
  });

  it("donne des signatures différentes à deux questions différentes", () => {
    const a = signatureItem({ prompt: { ar: "سؤال", fr: "سؤال", en: "سؤال" }, options });
    const b = signatureItem({ prompt: { ar: "سؤال آخر", fr: "سؤال آخر", en: "سؤال آخر" }, options });
    expect(a).not.toBe(b);
  });

  it("fait foi du code quand il est fourni, même si le texte change", () => {
    const a = signatureItem({ code: "EX-1", prompt: { ar: "سؤال", fr: "سؤال", en: "سؤال" }, options });
    const b = signatureItem({ code: "ex 1", prompt: { ar: "نص آخر", fr: "نص آخر", en: "نص آخر" }, options });
    expect(a).toBe("csv:code:ex_1");
    expect(a).toBe(b);
  });

  it("signale deux lignes au même code comme un doublon", () => {
    const texte = [
      "code,question_ar,option1_ar,option2_ar,bonne_reponse,categorie",
      'ex-9,"سؤال","أ","ب",1,ikhfa',
      'EX-9,"سؤال آخر","ج","د",2,ikhfa',
    ].join("\n");
    const plan = buildCsvImport(texte);
    // Le code est normalisé : « ex-9 » et « EX-9 » désignent le même item, donc
    // la deuxième ligne est refusée au lieu d'écraser la première.
    expect(plan.items).toHaveLength(1);
    expect(plan.erreurs[0].message).toContain("double");
  });
});

describe("modèle téléchargeable", () => {
  it("se relit sans erreur et donne une question complète", () => {
    const plan = buildCsvImport(modeleCsv());
    expect(plan.erreurs).toEqual([]);
    expect(plan.items).toHaveLength(1);
    const item = plan.items[0];
    expect(item.options).toHaveLength(4);
    expect(item.correctIndex).toBe(0);
    expect(item.rule).toBe("madd");
    expect(item.prompt.fr).not.toBe(item.prompt.ar);
    expect(item.prompt.en).not.toBe(item.prompt.ar);
  });

  it("commence par un BOM, pour qu'Excel lise l'arabe", () => {
    expect(modeleCsv().startsWith("\uFEFF")).toBe(true);
  });
});
