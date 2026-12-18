import { randomInt } from "crypto";

/**
 * V1 comptes — le mot de passe temporaire que l'admin remet à l'utilisateur.
 *
 * Seize caractères d'un alphabet sans ambiguïté : ni `I` majuscule, ni `l`
 * minuscule, ni `O` majuscule, ni `0`, ni `1` — les cinq glyphes qu'on doit
 * relire deux fois au téléphone. Le `i` minuscule reste : il ne se confond
 * avec rien dans l'alphabet choisi.
 *
 * Tiré par `randomInt` (CSPRNG), jamais `Math.random` : une clé devinable
 * n'est pas une clé.
 */
export const TEMP_PASSWORD_ALPHABET = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const TEMP_PASSWORD_LENGTH = 16;

export function generateTemporaryPassword(length: number = TEMP_PASSWORD_LENGTH): string {
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += TEMP_PASSWORD_ALPHABET[randomInt(TEMP_PASSWORD_ALPHABET.length)];
  }
  return out;
}
