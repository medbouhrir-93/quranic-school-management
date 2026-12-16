import { duplicateEmailMessage, looksLikeEmail } from "@/lib/identity";

/** Shared account input validation, independent of either school database. */
export function validateSchoolAccount(name: unknown, email: unknown) {
  const normalizedName = typeof name === "string" ? name.trim() : "";
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!normalizedName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) return null;
  return { name: normalizedName, email: normalizedEmail };
}
export function validateNewPassword(value: unknown) {
  return typeof value === "string" && value.length >= 12 && value.length <= 256;
}

/**
 * V5-6.74 — Le refus d'une adresse déjà prise, en une phrase.
 *
 * La base a un index unique sur `lower(email)` depuis 0025 ; ce que l'utilisateur
 * lit ne doit pas être « duplicate key value violates unique constraint ». La
 * phrase est la même pour les deux écoles : « Une adresse ne peut servir qu'à un
 * compte. »
 */
export function duplicateEmailError(email: string) {
  return { status: 409 as const, body: { error: duplicateEmailMessage(email), reason: "emailTaken" as const } };
}

/** Une adresse utilisable : trim, minuscules, forme vérifiée. */
export function normalizeAccountEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return looksLikeEmail(email) ? email : null;
}
