import { describe, expect, it } from "vitest";
import { messages, pick, tr } from "@/i18n";
import { aqStrings } from "@/i18n/dict/aq";
import { studioStrings } from "@/i18n/dict/studio";

/**
 * V5-6.77 — Contrôle automatique de la traduction.
 *
 * Ces tests ne disent pas si une phrase est *belle* : ils disent qu'aucune clé
 * ne peut se retrouver brute à l'écran, qu'aucune valeur n'est vide, et que
 * chaque variable `{…}` survit dans les trois langues. C'est exactement ce qui
 * manquait : les dictionnaires étaient justes, mais rien ne vérifiait qu'ils
 * couvraient les clés réellement appelées.
 */

const LOCALES = ["en", "fr", "ar"] as const;
const IDENTIFIANT = /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9]+)+$/;

function variables(texte: string): string[] {
  return [...texte.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

describe("dictionnaire commun", () => {
  const cles = Object.keys(messages.en);

  it("aucune clé n'est vide dans les trois langues", () => {
    const vides: string[] = [];
    for (const cle of cles) {
      for (const langue of LOCALES) {
        const valeur = messages[langue][cle];
        if (typeof valeur !== "string" || valeur.trim() === "") vides.push(`${cle} (${langue})`);
      }
    }
    expect(vides).toEqual([]);
  });

  it("aucune clé en pointillés ne s'affiche telle quelle en anglais", () => {
    const brutes = cles.filter((cle) => IDENTIFIANT.test(cle) && messages.en[cle] === cle);
    expect(brutes).toEqual([]);
  });

  it("les variables d'interpolation sont les mêmes dans les trois langues", () => {
    const ecarts: string[] = [];
    for (const cle of cles) {
      const attendues = variables(messages.en[cle]);
      for (const langue of ["fr", "ar"] as const) {
        const presentes = variables(messages[langue][cle] ?? "");
        if (presentes.join(",") !== attendues.join(",")) {
          ecarts.push(`${cle} (${langue}) : ${presentes.join(",")} ≠ ${attendues.join(",")}`);
        }
      }
    }
    expect(ecarts).toEqual([]);
  });

  it("les clés déjà en français ne régressent pas en anglais", () => {
    // Une clé qui contient une phrase française ne doit pas être affichée telle
    // quelle à un lecteur anglophone.
    const suspects = cles.filter(
      (cle) =>
        /\s/.test(cle) &&
        /[àâçéèêëîïôûùüÿœ]/.test(cle) &&
        messages.en[cle] === cle,
    );
    expect(suspects).toEqual([]);
  });
});

describe("dictionnaires d'école", () => {
  const dictionnaires: Array<[string, Record<string, [string, string, string]>]> = [
    ["Ahl Al-Quran", aqStrings],
    ["Studio", studioStrings],
  ];

  for (const [nom, dictionnaire] of dictionnaires) {
    it(`${nom} : aucun triplet incomplet`, () => {
      const problemes: string[] = [];
      for (const [cle, triplet] of Object.entries(dictionnaire)) {
        if (triplet.length !== 3) problemes.push(`${cle} : triplet de ${triplet.length}`);
        triplet.forEach((texte, index) => {
          if (typeof texte !== "string" || texte.trim() === "") problemes.push(`${cle} : langue ${index}`);
        });
      }
      expect(problemes).toEqual([]);
    });

    it(`${nom} : les variables survivent en arabe et en français`, () => {
      const ecarts: string[] = [];
      for (const [cle, [ar, fr, en]] of Object.entries(dictionnaire)) {
        const attendues = variables(en);
        for (const [langue, texte] of [["fr", fr], ["ar", ar]] as const) {
          for (const nom2 of attendues) {
            if (!variables(texte).includes(nom2)) ecarts.push(`${cle} (${langue}) perd {${nom2}}`);
          }
        }
      }
      expect(ecarts).toEqual([]);
    });
  }
});

describe("moteur de traduction", () => {
  it("retombe sur la clé quand elle est inconnue, sans casser l'interpolation", () => {
    expect(tr("fr", "clé totalement inconnue", { nom: "Yassine" })).toBe("clé totalement inconnue");
  });

  it("interpole les variables dans la langue demandée", () => {
    for (const langue of LOCALES) {
      expect(tr(langue, "{n} pending", { n: 3 })).toBe(messages[langue]["{n} pending"].replace("{n}", "3"));
    }
  });

  it("garde les chiffres latins en arabe", () => {
    expect(tr("ar", "{n} pending", { n: 12 })).toContain("12");
  });

  it("pick choisit la variante de la langue, avec repli anglais", () => {
    expect(pick("ar", "Present", "Présent", "حاضر")).toBe("حاضر");
    expect(pick("fr", "Present", "Présent", "حاضر")).toBe("Présent");
    expect(pick("en", "Present", "Présent", "حاضر")).toBe("Present");
    expect(pick("ar", "Present", null, null)).toBe("Present");
  });
});
