import { describe, expect, it } from "vitest";
import {
  canDownloadAudio,
  estimateDurationSec,
  INTAKE_MAX_BYTES,
  inspectAudioFile,
  nextIntakeState,
  retentionWindow,
  slug,
  takeAnalysisFileName,
  takeAudioFileName,
  takeExportPayload,
} from "@/lib/studio/recording-intake";

/**
 * V5-6.73 — L'entrée audio du Studio, vérifiée sans micro ni navigateur.
 *
 * Ce que ces tests protègent, dans l'ordre du lot :
 *
 *  1. **Un fichier refusé l'est avant d'être lu** — vide, trop lourd, ou pas de
 *     l'audio. Le plafond est celui de l'API (6 Mo) : l'utilisateur l'apprend
 *     avant l'envoi, pas après.
 *  2. **Un traitement a des états, et `failed` n'est pas un cul-de-sac.**
 *  3. **Un export dit ce qu'il contient** : l'audio n'est joint que s'il l'est
 *     vraiment, et le fichier le déclare.
 *  4. **La voix d'un mineur reste dans la plateforme** — écoute oui, téléchargement
 *     non — sans priver l'enseignant, la direction ou le parent autorisé.
 */

const TAKE = {
  surahName: "Al-Fatihah",
  fromAyah: 1,
  toAyah: 7,
  createdAt: "2026-12-02T09:15:00.000Z",
  transcript: "بسم الله الرحمن الرحيم",
  durationSec: 42,
  engineUsed: "browser-speech",
  mode: "reading",
  audioData: "data:audio/webm;base64,AAAA",
};

describe("l'entrée d'un fichier", () => {
  it("accepte un enregistrement audio courant", () => {
    const check = inspectAudioFile({ name: "recitation.webm", type: "audio/webm", size: 900_000 });
    expect(check).toEqual({ ok: true, mime: "audio/webm", extension: "webm" });
  });

  it("refuse ce qui n'est pas de l'audio", () => {
    const check = inspectAudioFile({ name: "photo.png", type: "image/png", size: 20_000 });
    expect(check).toEqual({ ok: false, reason: "type" });
  });

  it("refuse un fichier vide", () => {
    expect(inspectAudioFile({ name: "vide.mp3", type: "audio/mpeg", size: 0 })).toEqual({ ok: false, reason: "empty" });
  });

  it("refuse au-delà du plafond de l'API, avant toute lecture", () => {
    const check = inspectAudioFile({ name: "long.mp3", type: "audio/mpeg", size: INTAKE_MAX_BYTES + 1 });
    expect(check).toEqual({ ok: false, reason: "size" });
    expect(inspectAudioFile({ name: "juste.mp3", type: "audio/mpeg", size: INTAKE_MAX_BYTES }).ok).toBe(true);
  });

  it("accepte un .m4a quand le navigateur ne renseigne pas le type", () => {
    // Cas réel d'iOS : `file.type` vide pour un fichier partagé.
    const check = inspectAudioFile({ name: "classe.M4A", type: "", size: 400_000 });
    expect(check.ok).toBe(true);
    if (check.ok) expect(check.extension).toBe("m4a");
  });
});

describe("les états du traitement", () => {
  it("suit le chemin nominal fichier → traitement → prêt", () => {
    let state = nextIntakeState("idle", "select");
    expect(state).toBe("file");
    state = nextIntakeState(state, "start");
    expect(state).toBe("processing");
    state = nextIntakeState(state, "finish");
    expect(state).toBe("done");
  });

  it("laisse l'échec se rejouer", () => {
    const failed = nextIntakeState("processing", "fail");
    expect(failed).toBe("failed");
    expect(nextIntakeState(failed, "retry")).toBe("processing");
  });

  it("ignore un événement qui n'a pas de sens plutôt que de mentir", () => {
    expect(nextIntakeState("processing", "select")).toBe("processing");
    expect(nextIntakeState("idle", "finish")).toBe("idle");
    expect(nextIntakeState("file", "fail")).toBe("file");
  });

  it("se réinitialise quand on retire le fichier", () => {
    expect(nextIntakeState("done", "reset")).toBe("idle");
    expect(nextIntakeState("failed", "reset")).toBe("idle");
  });
});

describe("la durée indicative", () => {
  it("reconnaît qu'un WAV est bien plus lourd qu'un MP3 de même durée", () => {
    const mp3 = estimateDurationSec(1_280_000, "audio/mpeg"); // 128 kbps
    const wav = estimateDurationSec(1_411_000, "audio/wav");
    expect(mp3).toBe(80);
    expect(wav).toBe(8);
    expect(estimateDurationSec(0, "audio/mpeg")).toBe(0);
  });
});

describe("les noms de fichiers exportés", () => {
  it("se trient d'eux-mêmes et restent lisibles", () => {
    expect(takeAudioFileName(TAKE, "webm")).toBe("al-fatihah-1-7-2026-12-02.webm");
    expect(takeAnalysisFileName(TAKE)).toBe("al-fatihah-1-7-2026-12-02.json");
  });

  it("ne dépendent ni des accents ni de la langue de l'écran", () => {
    expect(slug("Récitation (Muraja'a)")).toBe("recitation-muraja-a");
    // Une sourate écrite en arabe n'a pas de translittération ici : le nom de
    // repli est neutre, jamais un nom vide ou un chemin cassé.
    expect(slug("البقرة")).toBe("recitation");
    expect(takeAudioFileName({ ...TAKE, surahName: "البقرة" })).toMatch(/^recitation-1-7-2026-12-02\.webm$/);
  });
});

describe("l'export d'analyse", () => {
  it("déclare que l'audio n'est pas joint, et pourquoi", () => {
    const payload = takeExportPayload(TAKE, { includeAudio: false });
    expect(payload.format).toBe("quranic-studio-take/1");
    expect(payload.passage).toEqual({ surah: "Al-Fatihah", from: 1, to: 7 });
    expect(payload.transcript).toBe(TAKE.transcript);
    expect(payload.audio).toBe("excluded");
    expect(payload.audioNote).toContain("plateforme");
  });

  it("dit « included » seulement si l'audio part vraiment", () => {
    expect(takeExportPayload(TAKE, { includeAudio: true }).audio).toBe("included");
    const sansAudio = takeExportPayload({ ...TAKE, audioData: null }, { includeAudio: true });
    expect(sansAudio.audio).toBe("excluded");
  });
});

describe("qui peut sortir l'audio", () => {
  const base = { isYouth: true, consentGiven: true, recordingAllowed: true, hasAudio: true };

  it("un élève mineur écoute mais ne télécharge pas", () => {
    expect(canDownloadAudio({ ...base, role: "student" })).toEqual({ allowed: false, reason: "minor" });
  });

  it("un élève adulte consentant peut télécharger son enregistrement", () => {
    expect(canDownloadAudio({ ...base, role: "student", isYouth: false, consentGiven: true }).allowed).toBe(true);
    expect(canDownloadAudio({ ...base, role: "student", isYouth: false, consentGiven: false }))
      .toEqual({ allowed: false, reason: "no-consent" });
  });

  it("la direction, l'enseignant et le parent autorisé peuvent", () => {
    for (const role of ["admin", "teacher", "parent"] as const) {
      expect(canDownloadAudio({ ...base, role }).allowed, role).toBe(true);
    }
  });

  it("obéit d'abord au stockage coupé par l'école, puis à l'absence d'audio", () => {
    expect(canDownloadAudio({ ...base, role: "teacher", recordingAllowed: false }))
      .toEqual({ allowed: false, reason: "storage-off" });
    expect(canDownloadAudio({ ...base, role: "teacher", hasAudio: false }))
      .toEqual({ allowed: false, reason: "no-audio" });
  });
});

describe("la fenêtre de conservation", () => {
  it("donne la date et les jours restants", () => {
    const fenetre = retentionWindow("2026-12-01T00:00:00.000Z", 30, new Date("2026-12-11T00:00:00.000Z"));
    expect(fenetre.known).toBe(true);
    expect(fenetre.expiresAt).toBe("2026-12-31T00:00:00.000Z");
    expect(fenetre.daysLeft).toBe(20);
  });

  it("dit aussi quand le délai est passé, au lieu de faire disparaître la ligne", () => {
    const fenetre = retentionWindow("2026-01-01T00:00:00.000Z", 7, new Date("2026-12-01T00:00:00.000Z"));
    expect(fenetre.daysLeft).toBeLessThan(0);
  });

  it("ne prétend rien quand la date est illisible", () => {
    expect(retentionWindow("pas une date", 30).known).toBe(false);
  });
});
