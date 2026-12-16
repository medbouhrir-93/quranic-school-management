/**
 * V5-6.79 — Ce que le fichier **est**, et non ce qu'il prétend être.
 *
 * L'import audio du Studio validait jusqu'ici le type **déclaré** par le
 * navigateur (`file.type`) ou l'extension du nom (`inspectAudioFile`). Un
 * fichier renommé `recitation.mp3` passe donc, et la route `/api/recordings`
 * n'inspectait rien du tout : elle ne vérifiait qu'une longueur de chaîne.
 *
 * Or le contrat demande de « valider le type réel, la taille, la durée et la
 * décodabilité côté serveur ». Ce module regarde les **premiers octets** — la
 * signature du format — et refuse une divergence entre ce qui est annoncé et ce
 * qui est écrit. Il ne décode pas l'audio (cela demande le navigateur ou ffmpeg) ;
 * il établit ce que le conteneur est, ce qui est déjà l'essentiel.
 *
 * Aucune dépendance, aucune entrée-sortie : testable octet par octet.
 */

export type AudioFormat = { mime: string; extension: string; label: string };

/** Les formats acceptés par le Studio, et rien d'autre. */
export const ACCEPTED_AUDIO_FORMATS: readonly AudioFormat[] = [
  { mime: "audio/webm", extension: "webm", label: "WebM / Opus" },
  { mime: "audio/ogg", extension: "ogg", label: "Ogg / Opus" },
  { mime: "audio/mpeg", extension: "mp3", label: "MP3" },
  { mime: "audio/wav", extension: "wav", label: "WAV" },
  { mime: "audio/mp4", extension: "m4a", label: "M4A / AAC" },
  { mime: "audio/flac", extension: "flac", label: "FLAC" },
  { mime: "audio/aac", extension: "aac", label: "AAC (ADTS)" },
];

export function formatFor(mime: string): AudioFormat | null {
  const net = (mime ?? "").toLowerCase().split(";")[0].trim();
  const alias: Record<string, string> = {
    "audio/x-m4a": "audio/mp4",
    "audio/mp3": "audio/mpeg",
    "audio/x-wav": "audio/wav",
    "audio/wave": "audio/wav",
    "audio/mp4a-latm": "audio/aac",
  };
  const cible = alias[net] ?? net;
  return ACCEPTED_AUDIO_FORMATS.find((format) => format.mime === cible) ?? null;
}

function ascii(bytes: Uint8Array, from: number, length: number): string {
  let texte = "";
  for (let index = from; index < from + length && index < bytes.length; index += 1) texte += String.fromCharCode(bytes[index]);
  return texte;
}

/**
 * Reconnaît un format audio à sa signature.
 *
 * Les signatures retenues sont celles qui figurent dans les premières dizaines
 * d'octets de tout fichier réel produit par un téléphone, un navigateur ou un
 * encodeur courant. `null` signifie « ce n'est pas un conteneur audio connu de
 * cette application » — pas « c'est peut-être de l'audio ».
 */
export function sniffAudio(bytes: Uint8Array | null | undefined): AudioFormat | null {
  if (!bytes || bytes.length < 4) return null;

  // WebM / Matroska : EBML 1A 45 DF A3
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return formatFor("audio/webm");
  // Ogg : "OggS"
  if (ascii(bytes, 0, 4) === "OggS") return formatFor("audio/ogg");
  // FLAC : "fLaC"
  if (ascii(bytes, 0, 4) === "fLaC") return formatFor("audio/flac");
  // WAV : "RIFF" … "WAVE"
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WAVE") return formatFor("audio/wav");
  // MP4 / M4A : taille(4) + "ftyp"
  if (ascii(bytes, 4, 4) === "ftyp") return formatFor("audio/mp4");
  // MP3 : étiquette ID3, ou synchronisation de trame FF Ex / FF Fx (le second
  // octet ne doit pas valoir F0–FF, réservé à AAC/ADTS).
  if (ascii(bytes, 0, 3) === "ID3") return formatFor("audio/mpeg");
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0xf6) !== 0xf0) return formatFor("audio/mpeg");
  // AAC ADTS : FF F1 / FF F9
  if (bytes[0] === 0xff && (bytes[1] === 0xf1 || bytes[1] === 0xf9)) return formatFor("audio/aac");
  return null;
}

/** 48 caractères base64 = 36 octets : assez pour toutes les signatures ci-dessus. */
const ENTETE_BASE64 = 48;

/** Longueur décodée d'une charge base64, sans la décoder entièrement. */
export function base64BytesLength(base64: string): number {
  const propre = (base64 ?? "").replace(/[^A-Za-z0-9+/=]/g, "");
  if (!propre) return 0;
  const remplissage = propre.endsWith("==") ? 2 : propre.endsWith("=") ? 1 : 0;
  return Math.floor((propre.length * 3) / 4) - remplissage;
}

/** Décode juste le début d'une charge base64 — de quoi lire une signature. */
export function decodeBase64Head(base64: string, length = 36): Uint8Array {
  const propre = (base64 ?? "").replace(/[^A-Za-z0-9+/=]/g, "").slice(0, ENTETE_BASE64);
  const binaire = atob(propre);
  const octets = new Uint8Array(Math.min(length, binaire.length));
  for (let index = 0; index < octets.length; index += 1) octets[index] = binaire.charCodeAt(index);
  return octets;
}

export type AudioRejection =
  | "empty"
  | "too_large"
  | "not_audio"
  | "type_mismatch"
  | "bad_data_url";

export type AudioVerdict =
  | { ok: true; format: AudioFormat; bytes: number }
  | { ok: false; code: AudioRejection; detail: string };

/** Plafond du Studio : 6 Mo de données utiles, comme la route de sauvegarde. */
export const AUDIO_MAX_BYTES = 6 * 1024 * 1024;

/**
 * Valide une URL de données `data:audio/…;base64,…`, telle que le navigateur la
 * produit et telle que l'application l'enregistre.
 *
 * Deux refus distincts, et c'est le point du module :
 *  - `not_audio` : les octets ne sont pas un conteneur audio reconnu ;
 *  - `type_mismatch` : le préfixe annonce un format, les octets en disent un autre.
 */
export function validateAudioDataUrl(dataUrl: string | null | undefined, options?: { maxBytes?: number }): AudioVerdict {
  const maxBytes = options?.maxBytes ?? AUDIO_MAX_BYTES;
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) {
    return { ok: false, code: "bad_data_url", detail: "Le fichier n'est pas une URL de données." };
  }
  const virgule = dataUrl.indexOf(",");
  if (virgule < 0) return { ok: false, code: "bad_data_url", detail: "URL de données sans contenu." };
  const entete = dataUrl.slice(5, virgule);
  if (!/;base64$/i.test(entete)) return { ok: false, code: "bad_data_url", detail: "Encodage base64 attendu." };

  const declare = formatFor(entete.replace(/;base64$/i, ""));
  if (!declare) return { ok: false, code: "not_audio", detail: `Type annoncé non accepté : ${entete.replace(/;base64$/i, "")}.` };

  const base64 = dataUrl.slice(virgule + 1);
  const taille = base64BytesLength(base64);
  if (taille <= 0) return { ok: false, code: "empty", detail: "Fichier vide." };
  if (taille > maxBytes) return { ok: false, code: "too_large", detail: `Fichier de ${taille} octets : plafond ${maxBytes}.` };

  const reel = sniffAudio(decodeBase64Head(base64));
  if (!reel) return { ok: false, code: "not_audio", detail: "Signature audio non reconnue." };
  if (reel.mime !== declare.mime) {
    return { ok: false, code: "type_mismatch", detail: `Annoncé ${declare.mime}, contenu ${reel.mime}.` };
  }
  return { ok: true, format: reel, bytes: taille };
}

/** Réponse HTTP à donner à la route pour un refus. */
export function rejectionStatus(code: AudioRejection): number {
  if (code === "too_large") return 413;
  if (code === "not_audio" || code === "type_mismatch") return 415;
  return 400;
}
