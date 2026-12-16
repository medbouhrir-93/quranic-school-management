import { describe, expect, it } from "vitest";

import {
  AUDIO_MAX_BYTES,
  base64BytesLength,
  formatFor,
  rejectionStatus,
  sniffAudio,
  validateAudioDataUrl,
} from "@/lib/studio/audio-signature";

/**
 * V5-6.79 — le type réel d'un fichier audio.
 *
 * On construit des en-têtes synthétiques : ils ne contiennent pas d'audio, mais
 * ils portent exactement les octets qu'un vrai fichier pose en tête. C'est ce que
 * la route doit lire pour refuser un PDF renommé « sourate.mp3 ».
 */
function octets(...valeurs: number[]): Uint8Array {
  return new Uint8Array(valeurs);
}
function texte(valeur: string): Uint8Array {
  return new Uint8Array([...valeur].map((caractere) => caractere.charCodeAt(0)));
}
function dataUrl(mime: string, bytes: Uint8Array, bourrage = 0): string {
  const complet = new Uint8Array(bytes.length + bourrage);
  complet.set(bytes, 0);
  return `data:${mime};base64,${Buffer.from(complet).toString("base64")}`;
}

const WEBM = octets(0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81);
const OGG = texte("OggS\0\u0002\0\0");
const WAV = new Uint8Array([...texte("RIFF"), 0x24, 0x00, 0x00, 0x00, ...texte("WAVE")]);
const M4A = new Uint8Array([0x00, 0x00, 0x00, 0x20, ...texte("ftypM4A "), 0x00, 0x00, 0x00, 0x00]);
const MP3_ID3 = new Uint8Array([...texte("ID3"), 0x03, 0x00, 0x00, 0x00]);
const MP3_FRAME = octets(0xff, 0xfb, 0x90, 0x64);
const AAC_ADTS = octets(0xff, 0xf1, 0x50, 0x80);
const FLAC = new Uint8Array([...texte("fLaC"), 0x00, 0x00, 0x00, 0x22]);
const PDF = texte("%PDF-1.7");
const ZIP = octets(0x50, 0x4b, 0x03, 0x04, 0x14, 0x00);

describe("la signature", () => {
  it("reconnaît les sept formats acceptés", () => {
    expect(sniffAudio(WEBM)?.mime).toBe("audio/webm");
    expect(sniffAudio(OGG)?.mime).toBe("audio/ogg");
    expect(sniffAudio(WAV)?.mime).toBe("audio/wav");
    expect(sniffAudio(M4A)?.mime).toBe("audio/mp4");
    expect(sniffAudio(MP3_ID3)?.mime).toBe("audio/mpeg");
    expect(sniffAudio(MP3_FRAME)?.mime).toBe("audio/mpeg");
    expect(sniffAudio(AAC_ADTS)?.mime).toBe("audio/aac");
    expect(sniffAudio(FLAC)?.mime).toBe("audio/flac");
  });

  it("ne prend pas un PDF ou un ZIP pour de l'audio", () => {
    expect(sniffAudio(PDF)).toBeNull();
    expect(sniffAudio(ZIP)).toBeNull();
    expect(sniffAudio(octets(0, 0, 0, 0))).toBeNull();
    expect(sniffAudio(new Uint8Array(0))).toBeNull();
  });

  it("ramène les alias de type au format canonique", () => {
    expect(formatFor("audio/x-m4a")?.mime).toBe("audio/mp4");
    expect(formatFor("audio/mp3")?.mime).toBe("audio/mpeg");
    expect(formatFor("audio/webm;codecs=opus")?.mime).toBe("audio/webm");
    expect(formatFor("application/pdf")).toBeNull();
  });
});

describe("la longueur d'une charge base64", () => {
  it("compte les octets décodés, sans décoder", () => {
    expect(base64BytesLength("")).toBe(0);
    expect(base64BytesLength("AAAA")).toBe(3);
    expect(base64BytesLength("AAA=")).toBe(2);
    expect(base64BytesLength("AA==")).toBe(1);
  });
});

describe("la validation d'une URL de données", () => {
  it("accepte un vrai en-tête de chaque format", () => {
    expect(validateAudioDataUrl(dataUrl("audio/webm", WEBM)).ok).toBe(true);
    expect(validateAudioDataUrl(dataUrl("audio/mpeg", MP3_ID3)).ok).toBe(true);
    expect(validateAudioDataUrl(dataUrl("audio/wav", WAV)).ok).toBe(true);
    expect(validateAudioDataUrl(dataUrl("audio/mp4", M4A)).ok).toBe(true);
  });

  it("refuse un PDF renommé en MP3", () => {
    const verdict = validateAudioDataUrl(dataUrl("audio/mpeg", PDF));
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) expect(verdict.code).toBe("not_audio");
  });

  it("refuse un format annoncé qui ne correspond pas au contenu", () => {
    const verdict = validateAudioDataUrl(dataUrl("audio/mpeg", WEBM));
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) {
      expect(verdict.code).toBe("type_mismatch");
      expect(verdict.detail).toContain("audio/webm");
    }
  });

  it("refuse un type non audio annoncé", () => {
    const verdict = validateAudioDataUrl(dataUrl("application/pdf", PDF));
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) expect(verdict.code).toBe("not_audio");
  });

  it("refuse une charge vide ou mal formée", () => {
    expect(validateAudioDataUrl(null).ok).toBe(false);
    expect(validateAudioDataUrl("https://exemple.test/x.mp3").ok).toBe(false);
    expect(validateAudioDataUrl("data:audio/mpeg;base64,").ok).toBe(false);
    expect(validateAudioDataUrl("data:audio/mpeg,AAAA").ok).toBe(false);
  });

  it("applique le plafond de taille", () => {
    const moyen = validateAudioDataUrl(dataUrl("audio/webm", WEBM, 2048));
    expect(moyen.ok).toBe(true);
    const trop = validateAudioDataUrl(dataUrl("audio/webm", WEBM), { maxBytes: 4 });
    expect(trop.ok).toBe(false);
    if (!trop.ok) expect(trop.code).toBe("too_large");
    expect(AUDIO_MAX_BYTES).toBe(6291456);
  });

  it("donne le code HTTP qui convient à chaque refus", () => {
    expect(rejectionStatus("too_large")).toBe(413);
    expect(rejectionStatus("not_audio")).toBe(415);
    expect(rejectionStatus("type_mismatch")).toBe(415);
    expect(rejectionStatus("empty")).toBe(400);
  });
});
