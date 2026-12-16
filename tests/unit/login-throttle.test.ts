import { beforeEach, describe, expect, it } from "vitest";
import {
  evaluate,
  LOCK_MS,
  MAX_ATTEMPTS,
  noteFailure,
  noteSuccess,
  peek,
  registerFailure,
  registerSuccess,
  resetThrottle,
  throttleKey,
  WINDOW_MS,
} from "@/lib/auth/login-throttle";

/**
 * V5-6.74 — La limitation des tentatives, avant et pendant.
 *
 * L'audit notait « aucune limitation de débit sur la connexion ». Ce fichier
 * vérifie que la porte est fermée — et qu'elle ne se referme pas sur quelqu'un
 * qui s'est trompé une fois.
 */

const T0 = 1_800_000_000_000; // instant fictif, pour ne pas dépendre de l'horloge

describe("la règle, sans magasin", () => {
  it("laisse passer les cinq premières tentatives", () => {
    let entry = null as ReturnType<typeof registerFailure> | null;
    for (let i = 1; i <= MAX_ATTEMPTS; i += 1) {
      entry = registerFailure(entry, T0 + i);
      if (i < MAX_ATTEMPTS) expect(evaluate(entry, T0 + i).allowed).toBe(true);
    }
    const verdict = evaluate(entry, T0 + MAX_ATTEMPTS);
    expect(verdict.allowed).toBe(false);
    if (!verdict.allowed) expect(verdict.retryAfterSec).toBeGreaterThan(0);
  });

  it("laisse la pause expirer d'elle-même", () => {
    // Quatre échecs déjà comptés : le cinquième pose le verrou.
    const verrouille = registerFailure({ attempts: 4, firstAt: T0, lockedUntil: null }, T0);
    expect(evaluate(verrouille, T0 + 1_000).allowed).toBe(false);
    expect(evaluate(verrouille, T0 + LOCK_MS + 1).allowed).toBe(true);
  });

  it("oublie les échecs sortis de la fenêtre de dix minutes", () => {
    const ancien = { attempts: 4, firstAt: T0, lockedUntil: null };
    const verdict = evaluate(ancien, T0 + WINDOW_MS + 1);
    expect(verdict.allowed).toBe(true);
    if (verdict.allowed) expect(verdict.remaining).toBe(MAX_ATTEMPTS);
  });

  it("compte les tentatives restantes pour le dire à l'écran", () => {
    const verdict = evaluate({ attempts: 3, firstAt: T0, lockedUntil: null }, T0 + 1_000);
    expect(verdict.allowed).toBe(true);
    if (verdict.allowed) expect(verdict.remaining).toBe(MAX_ATTEMPTS - 3);
  });

  it("une réussite efface tout", () => {
    expect(registerSuccess()).toBeNull();
    expect(evaluate(null, T0).allowed).toBe(true);
  });
});

describe("le magasin du processus", () => {
  beforeEach(() => resetThrottle());

  it("verrouille une adresse, pas les autres", () => {
    for (let i = 0; i < MAX_ATTEMPTS; i += 1) noteFailure("marie@ecole.ca", T0);
    expect(peek("marie@ecole.ca", T0).allowed).toBe(false);
    // Un autre élève derrière le même réseau n'est pas puni.
    expect(peek("youssef@ecole.ca", T0).allowed).toBe(true);
  });

  it("compare les adresses sans la casse", () => {
    for (let i = 0; i < MAX_ATTEMPTS; i += 1) noteFailure("Marie@Ecole.CA", T0);
    expect(peek("marie@ecole.ca", T0).allowed).toBe(false);
    expect(throttleKey("  MARIE@ecole.ca ")).toBe("marie@ecole.ca");
  });

  it("se libère après une connexion réussie", () => {
    for (let i = 0; i < 3; i += 1) noteFailure("marie@ecole.ca", T0);
    noteSuccess("marie@ecole.ca");
    const verdict = peek("marie@ecole.ca", T0);
    expect(verdict.allowed).toBe(true);
    if (verdict.allowed) expect(verdict.remaining).toBe(MAX_ATTEMPTS);
  });

  it("ignore une adresse vide plutôt que de verrouiller tout le monde", () => {
    const verdict = noteFailure("", T0);
    expect(verdict.allowed).toBe(true);
  });
});
