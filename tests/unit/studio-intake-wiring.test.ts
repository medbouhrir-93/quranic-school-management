import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { st } from "@/lib/tajweedformer/i18n";
import { groupById, sectionsForRole } from "@/lib/navigation";

/**
 * V5-6.73 — Le branchement, et la contrainte qui n'a pas bougé.
 *
 * La règle de cette vague est double : **le Studio gagne des gestes** (importer,
 * télécharger, exporter, voir l'état d'un fichier) et **la navigation n'en gagne
 * aucun**. Ce test tient les deux bouts :
 *
 *  · les quatre gestes sont réellement rendus par l'atelier existant — pas
 *    seulement exportés par la bibliothèque de fonctions ;
 *  · la carte de navigation compte toujours huit entrées, et aucune entrée
 *    « Studio » n'a été ajoutée : le studio reste une section, pas une porte ;
 *  · les libellés existent dans les trois langues — un texte arabe manquant
 *    ferait basculer la clé brute à l'écran, ce qui est le défaut le plus visible
 *    en RTL.
 */

const racine = process.cwd();
const lire = (relatif: string) => readFileSync(join(racine, relatif), "utf8");
const studio = lire("src/components/studio/recitation-studio.tsx");

describe("les gestes du Studio, dans l'atelier existant", () => {
  it("importe un fichier audio par un vrai choix de fichier", () => {
    expect(studio).toContain('type="file"');
    expect(studio).toContain("importAudioFile");
    expect(studio).toContain("inspectAudioFile");
    expect(studio).toContain("accept=\"audio/*");
  });

  it("télécharge l'audio et exporte l'analyse depuis la même barre", () => {
    expect(studio).toContain("downloadAudio");
    expect(studio).toContain("exportAnalysis");
    expect(studio).toContain("takeAudioFileName");
    expect(studio).toContain("takeAnalysisFileName");
  });

  it("affiche les états de la file, pas seulement un sablier", () => {
    expect(studio).toContain("IntakeBadge");
    // Les quatre états sont dessinés (la clé est construite : `intake.state.${state}`).
    expect(studio).toContain("intake.state.");
    for (const etat of ["file:", "processing:", "done:", "failed:"]) {
      expect(studio, etat).toContain(etat);
    }
    expect(studio).toContain("nextIntakeState");
  });

  it("dit combien de temps la voix est conservée", () => {
    expect(studio).toContain("retentionWindow");
    expect(studio).toContain("lib.retention");
  });

  it("protège la voix d'un mineur : écoute oui, téléchargement non", () => {
    expect(studio).toContain("isMinorLearner");
    expect(studio).toContain("canDownloadAudio");
    // Le consentement d'un mineur n'est pas coché d'avance.
    expect(studio).toContain('useState(!(role === "student" && isYouth))');
  });
});

describe("la navigation n'a pas bougé", () => {
  it("huit entrées pour la direction, et aucune entrée « studio »", () => {
    const admin = ["overview", "learning", "quran", "practice", "school", "family", "finance", "calendar"];
    for (const id of admin) expect(groupById(id), id).not.toBeNull();
    expect(groupById("studio")).toBeNull();
    // Le Studio reste l'écran « Coran » lui-même : une entrée, pas deux, et
    // aucune sous-section ajoutée par ce lot.
    const quran = groupById("quran")!;
    expect(quran.labelKey).toBe("nav.studio");
    expect(quran.sections ?? []).toHaveLength(0);
    expect(sectionsForRole(quran, "student")).toHaveLength(0);
  });
});

describe("les libellés existent dans les trois langues", () => {
  const cles = [
    "intake.title", "intake.import", "intake.remove", "intake.tooBig",
    "intake.badType", "intake.empty", "intake.failed", "intake.ready",
    "intake.state.file", "intake.state.processing", "intake.state.done", "intake.state.failed",
    "lib.download", "lib.export", "lib.exported", "lib.retention",
    "lib.daysLeft", "lib.expired", "lib.blocked", "lib.minorNoDownload",
  ];
  it("aucune clé brute ne peut apparaître à l'écran", () => {
    for (const cle of cles) {
      for (const langue of ["ar", "fr", "en"] as const) {
        const texte = st(langue, cle);
        expect(texte, `${cle} (${langue})`).not.toBe(cle);
        expect(texte.trim().length, `${cle} (${langue})`).toBeGreaterThan(0);
      }
    }
  });

  it("l'arabe reste de l'arabe, le français du français", () => {
    expect(st("ar", "lib.download")).toMatch(/[\u0600-\u06FF]/);
    expect(st("fr", "lib.download")).toBe("Télécharger l'audio");
    expect(st("en", "lib.download")).toBe("Download audio");
  });
});
