import { describe, expect, it } from "vitest";

import { CURRICULUM, RULE_LABELS, levelOfRule, ruleKeys } from "@/lib/tajweed-curriculum";
import {
  CATEGORIES,
  MAITRISE_DEFAUT,
  NIVEAUX,
  NIVEAU_REGLES,
  PREREQUIS,
  REGLES,
  RIWAYAH_ECHELLE,
} from "@/lib/tajweed-curriculum-seed";

/**
 * V5-6.83 — Ce que le semis du programme ne doit jamais casser.
 *
 * Le passage du referentiel statique a la base est invisible pour un eleve : sa
 * progression est calculee a partir de ses reponses, rattachees a une regle par
 * son identifiant. Tant que ces identifiants existent et pointent vers le meme
 * niveau, aucun acquis ne bouge. Ce fichier verifie exactement cela, plus les
 * invariants qui rendraient le semis dangereux s'ils tombaient.
 */

describe("semis du programme de Tajwid — identifiants du moteur", () => {
  it("conserve les dix regles du moteur, sans en ajouter ni en perdre", () => {
    const moteur = [...ruleKeys()].sort();
    const seme = REGLES.map((r) => r.variant).sort();
    expect(seme).toEqual(moteur);
  });

  it("rattache chaque regle au meme niveau que le referentiel statique", () => {
    for (const regle of REGLES) {
      const statique = levelOfRule(regle.variant);
      const seme = Object.entries(NIVEAU_REGLES).find(([, variants]) => variants.includes(regle.variant));
      expect(seme, `regle non rattachee : ${regle.variant}`).toBeDefined();
      const position = NIVEAUX.find((n) => n.slug === seme![0])!.position;
      expect(position, `niveau deplace pour ${regle.variant}`).toBe(statique);
    }
  });

  it("ne place aucune regle dans deux niveaux", () => {
    const vues = new Set<string>();
    for (const variants of Object.values(NIVEAU_REGLES)) {
      for (const variant of variants) {
        expect(vues.has(variant), `regle en double : ${variant}`).toBe(false);
        vues.add(variant);
      }
    }
  });

  it("le niveau d'Itqan est seme vide", () => {
    expect(NIVEAU_REGLES.itqan).toEqual([]);
  });
});

describe("semis du programme de Tajwid — niveaux", () => {
  it("cinq niveaux, positions 1 a 5, sans trou", () => {
    expect(NIVEAUX).toHaveLength(5);
    expect(NIVEAUX.map((n) => n.position)).toEqual([1, 2, 3, 4, 5]);
  });

  it("les quatre premiers reprennent exactement les regles du referentiel statique", () => {
    for (const niveau of CURRICULUM) {
      const seme = NIVEAUX.find((n) => n.position === niveau.level)!;
      expect(NIVEAU_REGLES[seme.slug]).toEqual(niveau.rules);
    }
  });

  it("chaque niveau porte un titre et une intention dans les trois langues", () => {
    for (const niveau of NIVEAUX) {
      for (const langue of ["fr", "en", "ar"] as const) {
        expect(niveau.title[langue]?.length ?? 0, `${niveau.slug}.title.${langue}`).toBeGreaterThan(0);
        expect(niveau.intent[langue]?.length ?? 0, `${niveau.slug}.intent.${langue}`).toBeGreaterThan(0);
      }
    }
  });

  it("l'arabe n'est jamais une copie du francais", () => {
    for (const niveau of NIVEAUX) {
      expect(niveau.title.ar).not.toBe(niveau.title.fr);
    }
    for (const categorie of CATEGORIES) {
      expect(categorie.title.ar).not.toBe(categorie.title.fr);
    }
    for (const regle of REGLES) {
      expect(regle.title.ar).not.toBe(regle.title.fr);
    }
  });
});

describe("semis du programme de Tajwid — categories", () => {
  it("les quinze categories proposees par le client sont presentes", () => {
    expect(CATEGORIES).toHaveLength(15);
    expect(new Set(CATEGORIES.map((c) => c.slug)).size).toBe(15);
  });

  it("chaque regle pointe vers une categorie existante et active", () => {
    const parSlug = new Map(CATEGORIES.map((c) => [c.slug, c]));
    for (const regle of REGLES) {
      const categorie = parSlug.get(regle.categorie);
      expect(categorie, `categorie inconnue pour ${regle.variant}`).toBeDefined();
      expect(categorie!.status, `categorie inactive pour ${regle.variant}`).toBe("active");
    }
  });

  it("une categorie vide ne sort pas active : on ne promet pas un contenu inexistant", () => {
    for (const categorie of CATEGORIES) {
      const porteDesRegles = REGLES.some((r) => r.categorie === categorie.slug);
      if (!porteDesRegles) expect(categorie.status, categorie.slug).toBe("draft");
    }
  });

  it("les categories actives sont exactement celles qui portent des regles", () => {
    const actives = CATEGORIES.filter((c) => c.status === "active").map((c) => c.slug).sort();
    const avecRegles = [...new Set(REGLES.map((r) => r.categorie))].sort();
    expect(actives).toEqual(avecRegles);
  });
});

describe("semis du programme de Tajwid — prerequis", () => {
  it("ne reference que des regles connues", () => {
    const connues = new Set(REGLES.map((r) => r.variant));
    for (const [regle, avant] of PREREQUIS) {
      expect(connues.has(regle), `regle inconnue : ${regle}`).toBe(true);
      expect(connues.has(avant), `prerequis inconnu : ${avant}`).toBe(true);
    }
  });

  it("aucune regle n'est son propre prerequis", () => {
    for (const [regle, avant] of PREREQUIS) expect(regle).not.toBe(avant);
  });

  it("aucun cycle : on peut toujours trouver un ordre d'apprentissage", () => {
    const avant = new Map<string, string[]>();
    for (const [regle, prerequis] of PREREQUIS) {
      avant.set(regle, [...(avant.get(regle) ?? []), prerequis]);
    }
    const vus = new Set<string>();
    const enCours = new Set<string>();
    const visiter = (regle: string): void => {
      if (vus.has(regle)) return;
      expect(enCours.has(regle), `cycle autour de ${regle}`).toBe(false);
      enCours.add(regle);
      for (const p of avant.get(regle) ?? []) visiter(p);
      enCours.delete(regle);
      vus.add(regle);
    };
    for (const regle of avant.keys()) visiter(regle);
  });
});

describe("semis du programme de Tajwid — Riwayah et maitrise", () => {
  it("la Riwayah de l'ecole est Hafs, mais aucun contenu seme ne la porte", () => {
    expect(RIWAYAH_ECHELLE).toBe("hafs");
    // Un contenu propre a une tradition ne doit exister qu'apres validation
    // enseignante : rien de seme ne doit donc etre marque.
    for (const categorie of CATEGORIES) expect(categorie).not.toHaveProperty("riwayah");
    for (const regle of REGLES) expect(regle).not.toHaveProperty("riwayah");
  });

  it("la politique de maitrise semee est celle qui etait codee en dur", () => {
    expect(MAITRISE_DEFAUT).toEqual({ minAnswers: 5, rate: 80 });
  });

  it("les libelles semes ne contredisent pas le moteur sur sughra et kubra", () => {
    // Le moteur range sughra/kubra dans la famille qalqalah (FAMILY de
    // tajweed-quiz.ts) ; RULE_LABELS les intitule encore « Ghunnah ». Le semis
    // suit le moteur. Ce test fige le desaccord pour qu'il ne passe pas inapercu.
    const semes = new Map(REGLES.map((r) => [r.variant, r]));
    expect(semes.get("sughra")!.categorie).toBe("qalqalah");
    expect(semes.get("kubra")!.categorie).toBe("qalqalah");
    const ecart = RULE_LABELS.sughra.ar;
    expect(ecart, "le libelle statique a change : relire le desaccord").toBe("الغنة الصغرى");
  });
});
