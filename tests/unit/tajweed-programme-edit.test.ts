import { describe, expect, it } from "vitest";

import {
  LANGUES,
  echangerPositions,
  fusionnerTitre,
  gestesAutorises,
  niveauRecommande,
  statutValide,
  titreValide,
  type NiveauEditable,
} from "@/lib/tajweed-programme-edit";

/**
 * V5-6.84 — Ce que l'edition du programme ne doit jamais abimer.
 *
 * Trois degats possibles, chacun decrit par un cas :
 *
 *   1. **perdre une langue** : un enseignant corrige l'anglais, l'arabe disparait,
 *      et l'ecran devient muet pour la moitie des eleves ;
 *   2. **creer un trou d'ordre** : deux clics sur « descendre » recopient la meme
 *      position, et deux niveaux se retrouvent au meme rang ;
 *   3. **recommander un niveau sans preuve** : un eleve dont aucune regle n'a ete
 *      testee ne doit pas se voir proposer un niveau comme s'il avait ete evalue.
 */

const niveaux: NiveauEditable[] = [
  { id: 10, slug: "fondations", position: 1, status: "active", title: { fr: "A", en: "A", ar: "أ" }, intent: {}, variants: ["tabeei"] },
  { id: 20, slug: "rencontres", position: 2, status: "active", title: { fr: "B", en: "B", ar: "ب" }, intent: {}, variants: ["ikhfa"] },
  { id: 30, slug: "allongements", position: 3, status: "active", title: { fr: "C", en: "C", ar: "ج" }, intent: {}, variants: [] },
];

describe("fusionnerTitre", () => {
  it("garde les langues non envoyees", () => {
    const resultat = fusionnerTitre({ fr: "Fondations", en: "Foundation", ar: "التمهيدي" }, { en: "Foundations" });
    expect(resultat.ok).toBe(true);
    if (!resultat.ok) return;
    expect(resultat.titre.en).toBe("Foundations");
    expect(resultat.titre.ar).toBe("التمهيدي");
    expect(resultat.titre.fr).toBe("Fondations");
  });

  it("refuse un titre vide plutot que de le laisser passer", () => {
    const resultat = fusionnerTitre({ fr: "A", en: "B", ar: "ج" }, { ar: "   " });
    expect(resultat.ok).toBe(false);
  });

  it("refuse un correctif qui laisserait une langue manquante", () => {
    const resultat = fusionnerTitre({ fr: "A" }, { en: "B" });
    expect(resultat.ok).toBe(false);
    if (resultat.ok) return;
    expect(resultat.erreur).toContain("ar");
  });

  it("accepte les trois langues completes et rogne les espaces", () => {
    const resultat = fusionnerTitre({}, { fr: " A ", en: " B ", ar: " ج " });
    expect(resultat.ok).toBe(true);
    if (!resultat.ok) return;
    expect(resultat.titre).toEqual({ fr: "A", en: "B", ar: "ج" });
  });

  it("refuse un titre demesurement long", () => {
    expect(titreValide("x".repeat(121))).toBe(false);
    expect(titreValide("x".repeat(120))).toBe(true);
  });

  it("les trois langues sont celles de l'application", () => {
    expect([...LANGUES]).toEqual(["fr", "en", "ar"]);
  });
});

describe("echangerPositions", () => {
  it("monte un niveau : echange avec le precedent", () => {
    expect(echangerPositions(niveaux, 20, -1)).toEqual({ courant: 2, voisin: 1 });
  });

  it("descend un niveau : echange avec le suivant", () => {
    expect(echangerPositions(niveaux, 20, 1)).toEqual({ courant: 2, voisin: 3 });
  });

  it("ne bouge pas le premier vers le haut", () => {
    expect(echangerPositions(niveaux, 10, -1)).toBeNull();
  });

  it("ne bouge pas le dernier vers le bas", () => {
    expect(echangerPositions(niveaux, 30, 1)).toBeNull();
  });

  it("ignore un niveau inconnu", () => {
    expect(echangerPositions(niveaux, 999, 1)).toBeNull();
  });

  it("travaille sur l'ordre reel, pas sur l'ordre du tableau recu", () => {
    const desordonne = [niveaux[2], niveaux[0], niveaux[1]];
    expect(echangerPositions(desordonne, 30, -1)).toEqual({ courant: 3, voisin: 2 });
  });

  it("deux echanges successifs ramenent a l'etat initial", () => {
    const premier = echangerPositions(niveaux, 20, 1);
    expect(premier).toEqual({ courant: 2, voisin: 3 });
    const apresEchange = niveaux.map((n) =>
      n.id === 20 ? { ...n, position: 3 } : n.id === 30 ? { ...n, position: 2 } : n,
    );
    expect(echangerPositions(apresEchange, 20, 1)).toBeNull();
  });
});

describe("statutValide", () => {
  it("accepte les trois statuts de la contrainte SQL", () => {
    for (const statut of ["draft", "active", "archived"]) expect(statutValide(statut)).toBe(true);
  });

  it("refuse tout le reste", () => {
    for (const statut of ["publie", "ACTIVE", "", null, 3]) expect(statutValide(statut)).toBe(false);
  });
});

describe("gestesAutorises", () => {
  it("la direction edite, place et archive", () => {
    expect(gestesAutorises("admin")).toEqual({ editerProgramme: true, placerEleve: true, archiverNiveau: true });
  });

  it("un enseignant place, mais n'edite pas le programme de l'ecole", () => {
    expect(gestesAutorises("teacher")).toEqual({ editerProgramme: false, placerEleve: true, archiverNiveau: false });
  });

  it("un eleve ne fait rien de tout cela", () => {
    expect(gestesAutorises("student")).toEqual({ editerProgramme: false, placerEleve: false, archiverNiveau: false });
  });

  it("un role inconnu n'a aucun droit", () => {
    expect(gestesAutorises("parent")).toEqual({ editerProgramme: false, placerEleve: false, archiverNiveau: false });
  });
});

describe("niveauRecommande", () => {
  const programme = [
    { id: 1, position: 1, variants: ["tabeei", "mushaddadah"] },
    { id: 2, position: 2, variants: ["ikhfa"] },
    { id: 3, position: 3, variants: [] },
  ];

  it("propose le premier niveau non acquis dont les regles sont testees", () => {
    const etat = { tabeei: "mastered", mushaddadah: "mastered", ikhfa: "learning" } as const;
    expect(niveauRecommande(programme, etat)).toEqual({ levelId: 2, motif: "toutes-regles-testees" });
  });

  it("n'invente pas de recommandation sans preuve", () => {
    const etat = { tabeei: "mastered", mushaddadah: "mastered" } as const;
    expect(niveauRecommande(programme, etat)).toEqual({ levelId: 2, motif: "aucune-preuve" });
  });

  it("ignore un niveau vide : il ne prouve rien", () => {
    const etat = { tabeei: "mastered", mushaddadah: "mastered", ikhfa: "mastered" } as const;
    expect(niveauRecommande(programme, etat)).toBeNull();
  });

  it("rend null quand tout est acquis", () => {
    const etat = { tabeei: "mastered", mushaddadah: "mastered", ikhfa: "mastered", kubra: "mastered" } as const;
    expect(niveauRecommande(programme, etat)).toBeNull();
  });
});
