/**
 * V5-6.73 — L'entrée des enregistrements dans le Studio du Coran.
 *
 * L'audit (AUDIT-GLOBAL-V6, § 6) a relevé un manque précis : le Studio savait
 * **enregistrer au micro** et **analyser**, mais pas recevoir un fichier audio
 * (une récitation enregistrée en classe, sur un téléphone, un MP3 du professeur),
 * pas le réécouter ailleurs que dans l'onglet qui l'a produit, et pas le sortir
 * de la plateforme. Rien de tout cela n'exige un nouvel écran : les boutons
 * vivent dans l'atelier et dans la bibliothèque qui existent déjà.
 *
 * Ce module ne dessine rien et ne touche à aucune base : il porte les règles, pour
 * qu'elles soient vérifiables sans navigateur, sans micro et sans réseau.
 *
 * Quatre règles, et leurs raisons :
 *
 *  1. **Un fichier accepté est un fichier annoncé.** Type audio, taille sous le
 *     plafond de l'API (6 Mo — le plafond existait déjà côté serveur, mais
 *     l'utilisateur ne l'apprenait qu'après l'envoi), et un fichier vide refusé.
 *  2. **Un traitement a des états, et ils sont visibles.** `file → processing →
 *     done | failed`, avec `failed` qui peut se rejouer. Un fichier de 4 Mo lu
 *     dans le navigateur prend un moment : sans état, l'écran paraît figé.
 *  3. **Un export dit ce qu'il contient.** L'analyse et la transcription
 *     s'exportent ; l'audio ne part que si la politique l'autorise. L'en-tête du
 *     fichier le déclare, pour qu'un dossier ouvert six mois plus tard ne laisse
 *     pas croire que l'audio manque par accident.
 *  4. **La voix d'un mineur reste dans la plateforme.** Un élève d'Otrojah peut
 *     écouter son enregistrement et exporter son analyse ; il ne télécharge pas
 *     l'audio. La direction, l'enseignant et le parent autorisé, oui — et
 *     seulement si l'école n'a pas coupé le stockage audio.
 */

/** Plafond de l'API : 8 000 000 caractères de data URL ≈ 6 Mo d'audio. */
export const INTAKE_MAX_BYTES = 6_000_000;
export const INTAKE_MAX_DATA_URL = 8_000_000;

/** Types acceptés par les navigateurs courants (iOS compris). */
export const ACCEPTED_AUDIO_TYPES: readonly string[] = [
  "audio/webm",
  "audio/ogg",
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/wav",
  "audio/x-wav",
  "audio/aac",
  "audio/flac",
];

/** Extension proposée au téléchargement, par type MIME. */
const EXTENSION: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/m4a": "m4a",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/aac": "aac",
  "audio/flac": "flac",
};

export type IntakeState = "idle" | "file" | "processing" | "done" | "failed";
export type IntakeEvent = "select" | "start" | "finish" | "fail" | "reset" | "retry";

/**
 * La machine d'état, volontairement minuscule.
 *
 * Ce qui compte : `failed` n'est **pas** un cul-de-sac (`retry` repart en
 * `processing`), et aucun événement ne fait sortir de `idle` sauf `select`.
 * Un état inattendu est ignoré plutôt que forcé : mieux vaut un écran qui ne
 * bouge pas qu'un écran qui ment sur ce qu'il fait.
 */
export function nextIntakeState(state: IntakeState, event: IntakeEvent): IntakeState {
  switch (event) {
    case "select":
      return state === "processing" ? state : "file";
    case "start":
      return state === "file" || state === "failed" || state === "done" ? "processing" : state;
    case "finish":
      return state === "processing" ? "done" : state;
    case "fail":
      return state === "processing" ? "failed" : state;
    case "retry":
      return state === "failed" ? "processing" : state;
    case "reset":
      return "idle";
    default:
      return state;
  }
}

export type IntakeRejection = "empty" | "type" | "size";

export type IntakeCheck =
  | { ok: true; mime: string; extension: string }
  | { ok: false; reason: IntakeRejection };

/**
 * Le contrôle fait avant toute lecture de fichier : inutile de charger 40 Mo en
 * mémoire pour les refuser ensuite.
 *
 * Le type est lu en priorité sur `file.type` ; s'il est vide (certains systèmes
 * ne renseignent pas le MIME), l'extension du nom sert de repli — sinon un `.m4a`
 * correct serait refusé par un navigateur silencieux.
 */
export function inspectAudioFile(file: { name?: string | null; type?: string | null; size?: number | null }): IntakeCheck {
  const size = Number(file.size ?? 0);
  if (!Number.isFinite(size) || size <= 0) return { ok: false, reason: "empty" };
  if (size > INTAKE_MAX_BYTES) return { ok: false, reason: "size" };

  const declared = (file.type ?? "").toLowerCase().split(";")[0].trim();
  const byName = (file.name ?? "").toLowerCase().match(/\.(webm|ogg|mp3|m4a|wav|aac|flac)$/)?.[1] ?? "";
  const fromName: Record<string, string> = {
    webm: "audio/webm", ogg: "audio/ogg", mp3: "audio/mpeg", m4a: "audio/mp4",
    wav: "audio/wav", aac: "audio/aac", flac: "audio/flac",
  };

  if (declared && ACCEPTED_AUDIO_TYPES.includes(declared)) {
    return { ok: true, mime: declared, extension: EXTENSION[declared] ?? "webm" };
  }
  if (!declared && byName && fromName[byName]) {
    const mime = fromName[byName];
    return { ok: true, mime, extension: EXTENSION[mime] ?? byName };
  }
  return { ok: false, reason: "type" };
}

/**
 * Durée approchée avant que les métadonnées du fichier soient lues.
 *
 * Ce n'est pas une mesure, c'est une **borne** : la vraie durée arrive dès que le
 * navigateur a décodé l'en-tête. Servir une valeur indicative vaut mieux qu'un
 * zéro qui laisserait croire à un fichier cassé ; l'écran l'écrit « ≈ ».
 */
const BITS_PER_SECOND: Record<string, number> = {
  "audio/webm": 96_000,
  "audio/ogg": 112_000,
  "audio/mpeg": 128_000,
  "audio/mp3": 128_000,
  "audio/mp4": 128_000,
  "audio/x-m4a": 128_000,
  "audio/wav": 1_411_000,
  "audio/aac": 128_000,
  "audio/flac": 700_000,
};

export function estimateDurationSec(bytes: number, mime: string): number {
  const bits = BITS_PER_SECOND[mime] ?? 128_000;
  if (!Number.isFinite(bytes) || bytes <= 0) return 0;
  return Math.max(0, Math.round((bytes * 8) / bits));
}

/** Un nom de fichier lisible, sans accents ni espaces, pour les exports. */
export function slug(value: string): string {
  const cleaned = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "recitation";
}

export type ExportableTake = {
  surahName: string;
  fromAyah: number;
  toAyah: number;
  createdAt: string;
  audioData?: string | null;
  transcript?: string | null;
  durationSec?: number | null;
  engineUsed?: string | null;
  mode?: string | null;
};

/**
 * `recitation-al-fatihah-1-7-2026-12-02.webm` — la date en fin de nom, pour que
 * deux enregistrements du même passage se trient d'eux-mêmes dans un dossier.
 */
export function takeAudioFileName(take: ExportableTake, extension = "webm"): string {
  const jour = (take.createdAt ?? "").slice(0, 10) || "sans-date";
  return `${slug(take.surahName)}-${take.fromAyah}-${take.toAyah}-${jour}.${extension}`;
}

export function takeAnalysisFileName(take: ExportableTake): string {
  const jour = (take.createdAt ?? "").slice(0, 10) || "sans-date";
  return `${slug(take.surahName)}-${take.fromAyah}-${take.toAyah}-${jour}.json`;
}

/**
 * Ce que contient un export d'analyse — et ce qu'il ne contient pas.
 *
 * `audio` vaut `"included"` seulement si l'audio est réellement joint ; dans tous
 * les autres cas `"excluded"`, avec la raison. Un fichier qui se tait sur ce
 * point est un fichier qu'on croira incomplet.
 */
export function takeExportPayload(take: ExportableTake, options: { includeAudio: boolean }) {
  return {
    format: "quranic-studio-take/1",
    exportedAt: new Date().toISOString(),
    passage: { surah: take.surahName, from: take.fromAyah, to: take.toAyah },
    createdAt: take.createdAt,
    mode: take.mode ?? "reading",
    engine: take.engineUsed ?? "unknown",
    durationSec: Number(take.durationSec ?? 0),
    transcript: take.transcript ?? "",
    audio: options.includeAudio && take.audioData ? "included" : "excluded",
    audioNote: options.includeAudio && take.audioData
      ? undefined
      : "Le fichier audio n'est pas joint : il reste dans la plateforme, sous la politique de conservation de l'école.",
    // Le payload complet (analyse) est ajouté par l'appelant, qui connaît son type.
  };
}

export type AudioExportPolicyInput = {
  role: "admin" | "teacher" | "parent" | "student";
  /** Otrojah accueille des mineurs ; Ahl Al-Quran des adultes. */
  isYouth: boolean;
  consentGiven: boolean;
  recordingAllowed: boolean;
  hasAudio: boolean;
};

export type AudioExportDecision = { allowed: boolean; reason?: "minor" | "no-consent" | "storage-off" | "no-audio" };

/**
 * Qui peut sortir un fichier audio de la plateforme.
 *
 *   · pas d'audio ⇒ rien à télécharger (`no-audio`) ;
 *   · stockage coupé par l'école ⇒ rien ne sort (`storage-off`) ;
 *   · un **élève mineur** écoute, mais ne télécharge pas : sa voix ne quitte pas
 *     la plateforme (`minor`) — c'est la protection demandée au point 4 du lot ;
 *   · un élève **adulte** doit avoir donné son consentement (`no-consent`) ;
 *   · direction, enseignant et parent autorisé : oui.
 */
export function canDownloadAudio(input: AudioExportPolicyInput): AudioExportDecision {
  if (!input.hasAudio) return { allowed: false, reason: "no-audio" };
  if (!input.recordingAllowed) return { allowed: false, reason: "storage-off" };
  if (input.role === "student") {
    if (input.isYouth) return { allowed: false, reason: "minor" };
    if (!input.consentGiven) return { allowed: false, reason: "no-consent" };
  }
  return { allowed: true };
}

/**
 * La fenêtre de conservation, telle que l'école l'a réglée.
 *
 * L'information existait en base (`expiresAt`, `retentionDays`) mais n'était
 * affichée nulle part : ni l'élève ni le parent ne pouvaient savoir combien de
 * temps la voix resterait là. `daysLeft` peut être négatif — une école qui a
 * allongé la durée verra d'anciens enregistrements déjà échus, et c'est à
 * l'écran de le dire, pas à lui de les faire disparaître.
 */
export function retentionWindow(createdAt: string, retentionDays: number, now: Date = new Date()) {
  const start = new Date(createdAt);
  const days = Number.isFinite(retentionDays) && retentionDays > 0 ? retentionDays : 0;
  if (Number.isNaN(start.getTime())) return { known: false as const, expiresAt: null, daysLeft: 0 };
  const expires = new Date(start.getTime() + days * 86_400_000);
  const daysLeft = Math.ceil((expires.getTime() - now.getTime()) / 86_400_000);
  return { known: true as const, expiresAt: expires.toISOString(), daysLeft };
}
