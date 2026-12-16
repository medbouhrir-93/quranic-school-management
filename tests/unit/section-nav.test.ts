import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MAX_HINT_LENGTH,
  MAX_METRIC_LENGTH,
  MAX_SECTION_METRICS,
  MAX_TAB_SECTIONS,
  activeSectionId,
  needsSectionNav,
  nextSectionId,
  sectionCountLabel,
  sectionHint,
  sectionList,
  sectionMetrics,
  mergeMetrics,
} from "@/lib/section-nav";

/**
 * V5-6.48 — navigation par sections.
 *
 * Deux défauts d'usage à la base de ce lot :
 *  - « إدارة المدرسة » alignait onze onglets sur une ligne horizontale : le
 *    dernier (« سجل التدقيق ») était presque inatteignable ;
 *  - « الشؤون المالية » affichait tout à la fois, ce qui devient ingérable dès
 *    que le nombre d'élèves ou de lignes de frais augmente.
 */

const vue = (nom: string) => readFileSync(join(process.cwd(), "src/components/views", nom), "utf8");
const racine = join(process.cwd(), "src/components/views");

/** Le contenu du premier élément `<Tabs … />` d'un fichier (attributs `items` inclus). */
function elementTabs(source: string): string {
  const debut = source.indexOf("<Tabs");
  if (debut === -1) return "";
  const fin = source.indexOf("/>", debut);
  return source.slice(debut, fin === -1 ? source.length : fin);
}

describe("sectionList", () => {
  it("retire les entrées sans identifiant ou sans libellé", () => {
    const propre = sectionList([
      { id: "staff", label: "Enseignants" },
      { id: "   ", label: "Sans identifiant" },
      { id: "audit", label: "  " },
    ]);
    expect(propre.map((item) => item.id)).toEqual(["staff"]);
  });

  it("retire les doublons en gardant le premier", () => {
    const propre = sectionList([
      { id: "tuition", label: "Frais", count: 3 },
      { id: "tuition", label: "Doublon", count: 99 },
    ]);
    expect(propre).toHaveLength(1);
    expect(propre[0].count).toBe(3);
  });

  it("nettoie les espaces autour de l'identifiant et du libellé", () => {
    expect(sectionList([{ id: " audit ", label: " Journal " }])).toEqual([{ id: "audit", label: "Journal" }]);
  });

  it("conserve l'ordre demandé (l'ordre voulu par l'école, pas l'alphabet)", () => {
    const ids = sectionList([{ id: "z", label: "Z" }, { id: "a", label: "A" }]).map((item) => item.id);
    expect(ids).toEqual(["z", "a"]);
  });
});

describe("activeSectionId", () => {
  const sections = [{ id: "staff", label: "A" }, { id: "classes", label: "B" }];

  it("garde la section choisie", () => {
    expect(activeSectionId(sections, "classes")).toBe("classes");
  });

  it("retombe sur la première section si la section mémorisée a disparu", () => {
    expect(activeSectionId(sections, "audit")).toBe("staff");
    expect(activeSectionId(sections, null)).toBe("staff");
  });

  it("ne renvoie rien pour une liste vide", () => {
    expect(activeSectionId([], "staff")).toBe("");
  });
});

describe("needsSectionNav", () => {
  const liste = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, label: `Section ${i}` }));

  it("garde les onglets horizontaux jusqu'au seuil", () => {
    expect(needsSectionNav(liste(MAX_TAB_SECTIONS))).toBe(false);
  });

  it("bascule sur la liste verticale au-delà du seuil", () => {
    expect(needsSectionNav(liste(MAX_TAB_SECTIONS + 1))).toBe(true);
    expect(needsSectionNav(liste(11))).toBe(true);
  });

  it("le seuil laisse tenir six titres sans défilement horizontal", () => {
    expect(MAX_TAB_SECTIONS).toBe(6);
  });
});

describe("sectionHint — la ligne de contexte", () => {
  it("nettoie les espaces et les retours à la ligne", () => {
    expect(sectionHint({ hint: "  Factures, reçus\n et statut  " })).toBe("Factures, reçus et statut");
  });

  it("ne renvoie rien quand il n'y a rien à dire", () => {
    expect(sectionHint({ hint: undefined })).toBeNull();
    expect(sectionHint({ hint: "   " })).toBeNull();
  });

  it("plafonne la longueur : une ligne, pas un paragraphe", () => {
    const long = "a".repeat(MAX_HINT_LENGTH + 40);
    const rendu = sectionHint({ hint: long });
    expect(rendu).not.toBeNull();
    expect(rendu!.length).toBeLessThanOrEqual(MAX_HINT_LENGTH);
    expect(rendu!.endsWith("…")).toBe(true);
  });
});

describe("sectionMetrics — les deux lignes de chiffres", () => {
  it("nettoie, retire les lignes vides et plafonne à deux", () => {
    const rendu = sectionMetrics({ metrics: ["  5 enseignants  ", "", "6 groupes", "3 salles"] });
    expect(rendu).toEqual(["5 enseignants", "6 groupes"]);
    expect(MAX_SECTION_METRICS).toBe(2);
  });

  it("ne renvoie rien quand la section n'a pas de chiffres", () => {
    expect(sectionMetrics({ metrics: undefined })).toEqual([]);
    expect(sectionMetrics({ metrics: [] })).toEqual([]);
  });

  it("plafonne chaque ligne", () => {
    const long = "x".repeat(MAX_METRIC_LENGTH + 20);
    const [ligne] = sectionMetrics({ metrics: [long] });
    expect(ligne.length).toBeLessThanOrEqual(MAX_METRIC_LENGTH);
  });

  it("aucune date de dernière mise à jour : une date qui vieillit n'aide personne", () => {
    const source = readFileSync(join(process.cwd(), "src/components/views/school-admin.tsx"), "utf8");
    expect(source).not.toMatch(/lastUpdated|updatedAt|آخر تحديث/);
  });
});

describe("mergeMetrics — ce que le panneau publie passe devant", () => {
  it("garde les chiffres réels quand le panneau les a fournis", () => {
    expect(mergeMetrics(["3 active replacements", "12 on record"], ["5 teachers", "6 groups"])).toEqual([
      "3 active replacements",
      "12 on record",
    ]);
  });

  it("complète avec le repli quand une ligne manque", () => {
    expect(mergeMetrics(["3 active replacements", null], ["5 teachers", "6 groups"])).toEqual([
      "3 active replacements",
      "5 teachers",
    ]);
  });

  it("retombe entièrement sur le repli tant que le panneau n'a rien publié", () => {
    expect(mergeMetrics([undefined, ""], ["5 teachers", "6 groups"])).toEqual(["5 teachers", "6 groups"]);
  });

  it("ne dépasse jamais deux lignes", () => {
    expect(mergeMetrics(["a", "b", "c"], ["d", "e"])).toHaveLength(2);
  });
});

describe("nextSectionId", () => {
  const sections = [{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "c", label: "C" }];

  it("descend et remonte", () => {
    expect(nextSectionId(sections, "a", 1)).toBe("b");
    expect(nextSectionId(sections, "b", -1)).toBe("a");
  });

  it("boucle aux extrémités", () => {
    expect(nextSectionId(sections, "c", 1)).toBe("a");
    expect(nextSectionId(sections, "a", -1)).toBe("c");
  });

  it("part de la première section si la section courante est inconnue", () => {
    expect(nextSectionId(sections, "zzz", 1)).toBe("a");
  });
});

describe("sectionCountLabel", () => {
  it("affiche un entier positif", () => {
    expect(sectionCountLabel(5)).toBe("5");
    expect(sectionCountLabel(0)).toBe("0");
  });

  it("n'affiche rien quand il n'y a rien à compter", () => {
    expect(sectionCountLabel(undefined)).toBeNull();
    expect(sectionCountLabel(Number.NaN)).toBeNull();
    expect(sectionCountLabel(-2)).toBeNull();
  });
});

describe("adoption dans les écrans", () => {
  // V5-6.63 — Onze sections sont devenues huit : le registre du jour et les
  // statistiques du mois, le pointage et la feuille d'heures, les classes et leur
  // emploi du temps étaient trois paires qui montraient la même chose. Chaque
  // paire est désormais **une** section à deux onglets. Le test garde la règle
  // nouvelle : huit sections, donc toujours la liste verticale, et les onglets
  // internes ne remplacent jamais la liste.
  // V5-6.66 — neuvième section : « Rôles et permissions », réservée à la
  // direction. V5-6.68 — onzième et douzième… non : les sections « Élèves » et
  // « Outils pédagogiques » entrent après le personnel, ce qui porte la liste à
  // onze. Elles sont conditionnelles (une clé de droit chacune) mais restent des
  // sections de la même liste verticale, jamais une barre horizontale.
  it("إدارة المدرسة : onze sections passent en liste verticale", () => {
    const source = vue("school-admin.tsx");
    expect(source).toContain("import { SectionNav }");
    const ids = [...source.matchAll(/\bid: "([a-z-]+)", label:/g)].map((m) => m[1]).slice(0, 11);
    expect(ids).toEqual([
      "staff",
      "students",
      "teaching",
      "classes",
      "attendance",
      "teachers",
      "replacements",
      "academic-year",
      "monthly-report",
      "audit",
      "roles",
    ]);
    expect(needsSectionNav(ids.map((id) => ({ id, label: id })))).toBe(true);
    // Les trois paires fusionnées portent deux onglets chacune, pas une barre
    // horizontale de huit entrées.
    expect([...source.matchAll(/<Tabs /g)]).toHaveLength(3);
  });

  it("إدارة المدرسة : un seul panneau est rendu à la fois", () => {
    const source = vue("school-admin.tsx");
    const panneaux = new Set([...source.matchAll(/\{tab === "([a-z-]+)" &&/g)].map((m) => m[1]));
    expect([...panneaux].sort()).toEqual(["academic-year", "attendance", "audit", "classes", "monthly-report", "replacements", "roles", "staff", "students", "teachers", "teaching"]);
    // Aucune section orpheline : chacune a son panneau.
    const sections = [...source.matchAll(/\bid: "([a-z-]+)", label:/g)].map((m) => m[1]).slice(0, 11);
    for (const id of sections) expect(panneaux.has(id)).toBe(true);
  });

  it("إدارة المدرسة : onze sections, une ligne de contexte et deux chiffres chacune", () => {
    const source = vue("school-admin.tsx");
    expect([...source.matchAll(/hint: t\("([^"]+)"\)/g)]).toHaveLength(11);
    // Huit sections affichent directement deux chiffres (dont les rôles et les
    // deux sections reprises de la carte) ; les trois sections « panneau » en
    // publient deux et gardent deux lignes de repli (6.52).
    expect([...source.matchAll(/metrics: \[/g)]).toHaveLength(8);
    expect([...source.matchAll(/metrics: mergeMetrics\(/g)]).toHaveLength(3);
    for (const bloc of source.matchAll(/metrics: \[([^\]]*)\]/g)) {
      const lignes = bloc[1].split("t(\"{").length - 1;
      expect(lignes).toBe(2);
    }
    for (const bloc of source.split("metrics: mergeMetrics(").slice(1)) {
      const section = bloc.slice(0, bloc.indexOf("\n      ),"));
      expect(section.split('t("{').length - 1).toBe(4);
    }
  });

});

describe("invariants de navigation", () => {
  it("aucun écran ne garde plus de six entrées dans une barre horizontale", () => {
    const coupables: string[] = [];
    for (const fichier of readdirSync(racine).filter((nom) => nom.endsWith(".tsx"))) {
      const source = readFileSync(join(racine, fichier), "utf8");
      if (!source.includes("<Tabs")) continue;
      const entrees = elementTabs(source).match(/\{ *id: *"/g) ?? [];
      if (entrees.length > MAX_TAB_SECTIONS) coupables.push(`${fichier} (${entrees.length})`);
    }
    expect(coupables).toEqual([]);
  });

  it("la liste verticale défile et se parcourt au clavier", () => {
    const source = readFileSync(join(process.cwd(), "src/components/ui/section-nav.tsx"), "utf8");
    expect(source).toContain("overflow-y-auto");
    expect(source).toContain('aria-orientation="vertical"');
    expect(source).toContain('role="tab"');
    expect(source).toContain("aria-selected");
    expect(source).toContain("ArrowDown");
    expect(source).toContain("ArrowUp");
    expect(source).not.toContain("overflow-x-auto");
  });
});
