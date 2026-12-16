import { emailKey } from "@/lib/identity";

/**
 * V5-6.75 — La famille : les règles, sans base de données.
 *
 * Ce fichier ne connaît ni Drizzle ni Next : il décide, il ne requête pas. C'est
 * la partie du lot qu'un test peut épuiser, et celle qu'on relit quand une école
 * demande « pourquoi ces deux familles ont-elles été rapprochées ? ».
 *
 * Trois règles y vivent, et pas une de plus :
 *
 *   1. **une famille a un code** — `FAM-0007`, lisible au téléphone,
 *      unique par école et insensible à la casse ;
 *   2. **un contact est une clé** — téléphone réduit à ses chiffres, adresse
 *      réduite à sa casse : c'est ainsi qu'on reconnaît « la même famille »
 *      sans jamais fusionner deux foyers qui partagent un numéro de quartier ;
 *   3. **un tuteur ne couvre que ce qu'on lui donne** — aucune ligne de
 *      périmètre veut dire « toute la famille », une ligne veut dire « cet
 *      enfant, et lui seul ».
 */

export const GUARDIAN_ROLES = ["father", "mother", "guardian", "other"] as const;
export type GuardianRole = (typeof GUARDIAN_ROLES)[number];

export const FAMILY_STATUSES = ["active", "archived"] as const;
export type FamilyStatus = (typeof FAMILY_STATUSES)[number];

export function isGuardianRole(value: unknown): value is GuardianRole {
  return typeof value === "string" && (GUARDIAN_ROLES as readonly string[]).includes(value);
}

/** Un code de famille : `FAM-0007`. Au-delà de 9999, le numéro s'allonge. */
export function familyCode(sequence: number): string {
  const n = Number.isFinite(sequence) && sequence > 0 ? Math.floor(sequence) : 1;
  return `FAM-${String(n).padStart(4, "0")}`;
}

/** Le dernier mot d'un nom : « Samir Haddad » → « Haddad ». */
export function surnameOf(name: string): string {
  const words = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  return words.length ? words[words.length - 1] : "";
}

/**
 * Le nom d'une famille, proposé — jamais imposé : l'école peut l'écrire
 * autrement dans le champ libre. Deux tuteurs de même nom de famille donnent
 * « Famille Haddad » ; deux noms différents donnent « Famille Haddad – Karim »,
 * pour qu'une famille recomposée ne soit pas réduite à un seul de ses noms.
 */
export function suggestFamilyName(names: readonly string[], fallback = "Famille"): string {
  const surnames: string[] = [];
  for (const name of names) {
    const surname = surnameOf(name);
    if (!surname) continue;
    if (!surnames.some((known) => sameText(known, surname))) surnames.push(surname);
  }
  if (!surnames.length) return fallback;
  if (surnames.length === 1) return `Famille ${surnames[0]}`;
  return `Famille ${surnames.slice(0, 2).join(" – ")}`;
}

function sameText(a: string, b: string): boolean {
  return fold(a) === fold(b);
}

/** Minuscules, accents retirés, espaces réduits : la comparaison des noms. */
export function fold(value: string | null | undefined): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Un téléphone réduit à ses chiffres, et à ses neuf derniers.
 *
 * La dernière partie est ce qui rend deux écritures du même numéro égales :
 * `+1 (514) 555-0142`, `15145550142` et `514-555-0142` se rejoignent. On ne
 * garde que les neuf derniers chiffres parce que l'indicatif pays est la seule
 * partie qui change d'une école à l'autre — jamais le numéro lui-même.
 */
export function phoneKey(raw: string | null | undefined): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  return digits.length > 9 ? digits.slice(-9) : digits;
}

/** Un téléphone utilisable : au moins 8 chiffres, au plus 15 (norme E.164). */
export function normalizePhone(raw: string | null | undefined): { ok: true; phone: string } | { ok: false; reason: "empty" | "tooShort" | "tooLong" } {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return { ok: false, reason: "empty" };
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 8) return { ok: false, reason: "tooShort" };
  if (digits.length > 15) return { ok: false, reason: "tooLong" };
  // On garde la forme que l'école a écrite (les gens se relisent en la voyant),
  // mais on la nettoie de ses espaces superflus.
  return { ok: true, phone: trimmed.replace(/\s+/g, " ") };
}

export type ContactCandidate = {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
};

export type KnownContact = {
  familyId: number;
  familyName: string;
  guardianName?: string | null;
  phone?: string | null;
  email?: string | null;
};

export type DuplicateHit = {
  /** `strong` : même adresse ou même numéro. `weak` : même nom seulement. */
  level: "strong" | "weak";
  reason: "email" | "phone" | "name";
  familyId: number;
  familyName: string;
  matchedWith: string;
};

/**
 * Le rapprochement, du plus sûr au plus prudent.
 *
 * L'ADRESSE d'abord : elle est unique par compte, donc deux familles qui la
 * partagent se sont trompées quelque part.
 * Le TÉLÉPHONE ensuite : c'est la clé réelle dans une école, celle qu'on donne
 * au téléphone et qui ne change pas d'une année sur l'autre.
 * Le NOM seul ne suffit JAMAIS à déclarer un doublon — deux Haddad existent, et
 * deux familles sans lien partagent souvent un patronyme. On le signale comme
 * `weak`, et l'école décide.
 */
export function detectDuplicate(candidate: ContactCandidate, known: readonly KnownContact[]): DuplicateHit | null {
  const email = emailKey(candidate.email ?? "");
  const phone = phoneKey(candidate.phone ?? "");
  const name = fold(candidate.name ?? "");

  for (const other of known) {
    if (email && emailKey(other.email ?? "") === email) {
      return { level: "strong", reason: "email", familyId: other.familyId, familyName: other.familyName, matchedWith: other.guardianName ?? other.familyName };
    }
  }
  for (const other of known) {
    if (phone && phoneKey(other.phone ?? "") === phone) {
      return { level: "strong", reason: "phone", familyId: other.familyId, familyName: other.familyName, matchedWith: other.guardianName ?? other.familyName };
    }
  }
  for (const other of known) {
    const otherName = fold(other.guardianName ?? "");
    if (name && otherName && name === otherName) {
      return { level: "weak", reason: "name", familyId: other.familyId, familyName: other.familyName, matchedWith: other.guardianName ?? other.familyName };
    }
  }
  return null;
}

/** La phrase rendue à la direction : elle dit quoi faire, pas ce qui a échoué. */
export function duplicateMessage(hit: DuplicateHit): string {
  if (hit.level === "weak") {
    return `Un tuteur du même nom existe déjà dans ${hit.familyName} (${hit.matchedWith}). Vérifiez avant de créer une seconde famille.`;
  }
  const quoi = hit.reason === "email" ? "cette adresse" : "ce numéro de téléphone";
  return `${quoi.charAt(0).toUpperCase()}${quoi.slice(1)} est déjà celui de ${hit.familyName} (${hit.matchedWith}). Rattachez le tuteur à cette famille plutôt que d'en créer une autre.`;
}

export type GuardianLink = {
  guardianId: number;
  /** Enfants explicitement confiés à ce tuteur ; vide = toute la famille. */
  studentIds: readonly number[];
};

/**
 * Ce que couvre un tuteur. Aucun périmètre écrit = toute la famille ; un
 * périmètre écrit = exactement celui-là, et rien d'autre. Une grand-mère qui ne
 * récupère qu'un enfant ne lit pas le carnet des autres.
 */
export function guardianCovers(link: GuardianLink, studentId: number): boolean {
  return link.studentIds.length === 0 || link.studentIds.includes(studentId);
}

/** Les enfants qu'un tuteur voit, dans l'ordre de la famille. */
export function guardianScope(link: GuardianLink, familyStudentIds: readonly number[]): number[] {
  return familyStudentIds.filter((id) => guardianCovers(link, id));
}

/** Les enfants d'une famille qu'AUCUN tuteur ne couvre : la question à poser. */
export function uncoveredStudents(links: readonly GuardianLink[], familyStudentIds: readonly number[]): number[] {
  return familyStudentIds.filter((studentId) => !links.some((link) => guardianCovers(link, studentId)));
}

export type FamilySummaryInput = {
  name: string;
  code: string;
  guardians: readonly { name: string; phone?: string | null; email?: string | null; role: string; isPrimary?: boolean }[];
  studentIds: readonly number[];
};

export type FamilySummary = {
  children: number;
  guardians: number;
  primaryGuardian: string | null;
  /** Vrai quand aucun tuteur n'a ni téléphone ni adresse : la famille est injoignable. */
  unreachable: boolean;
  /** Ce qu'il manque pour que la famille serve à quelque chose. */
  gaps: ("guardian" | "contact" | "child")[];
};

export function familySummary(input: FamilySummaryInput): FamilySummary {
  const guardians = input.guardians.length;
  const primary = input.guardians.find((guardian) => guardian.isPrimary) ?? input.guardians[0];
  const reachable = input.guardians.some((guardian) => phoneKey(guardian.phone) !== "" || emailKey(guardian.email ?? "") !== "");
  const gaps: FamilySummary["gaps"] = [];
  if (!guardians) gaps.push("guardian");
  if (guardians && !reachable) gaps.push("contact");
  if (!input.studentIds.length) gaps.push("child");
  return {
    children: input.studentIds.length,
    guardians,
    primaryGuardian: primary?.name ?? null,
    unreachable: guardians > 0 && !reachable,
    gaps,
  };
}

/** Le tri de la liste : les familles incomplètes d'abord, puis par nom. */
export function familyOrder(a: { name: string; summary: { gaps: string[] } }, b: { name: string; summary: { gaps: string[] } }): number {
  const manque = b.summary.gaps.length - a.summary.gaps.length;
  if (manque !== 0) return manque;
  return a.name.localeCompare(b.name, "fr");
}

// ── Import CSV des familles ──────────────────────────────────────────────────

export const FAMILY_COLUMNS = ["family", "guardian", "role", "phone", "email", "children"] as const;
export type FamilyColumn = (typeof FAMILY_COLUMNS)[number];

export type FamilyRow = Partial<Record<FamilyColumn, string>> & { line: number };

export type FamilyImportEntry =
  | { line: number; status: "new"; familyName: string; guardianName: string; role: GuardianRole; phone: string | null; email: string | null; children: string[] }
  | { line: number; status: "duplicate"; familyName: string; reason: DuplicateHit; guardianName: string }
  | { line: number; status: "rejected"; familyName: string; reason: "noGuardian" | "badRole" | "badPhone" | "noName" };

export type FamilyImportPlan = {
  entries: FamilyImportEntry[];
  counts: { new: number; duplicate: number; rejected: number };
  /** Les familles déjà connues, réutilisées quand un tuteur s'y rattache. */
  reusable: number;
};

/**
 * Lit un fichier de familles : une ligne = un tuteur, `children` = les numéros
 * d'admission séparés par `;`.
 *
 * Rien n'est créé ici : le plan dit ce qui SERA créé, et ce qui ne le sera pas.
 * Une école relit ses vingt lignes avant d'appuyer, comme pour la rentrée.
 */
export function planFamilyImport(rows: readonly FamilyRow[], known: readonly KnownContact[]): FamilyImportPlan {
  const entries: FamilyImportEntry[] = [];
  const counts = { new: 0, duplicate: 0, rejected: 0 };
  let reusable = 0;
  const vus = new Set<string>();

  for (const row of rows) {
    const guardianName = (row.guardian ?? "").trim();
    const familyName = (row.family ?? "").trim() || (guardianName ? suggestFamilyName([guardianName]) : "");
    const roleRaw = (row.role ?? "").trim().toLowerCase();
    const role: GuardianRole = roleRaw === "" ? "guardian" : isGuardianRole(roleRaw) ? roleRaw : "guardian";
    const children = (row.children ?? "")
      .split(/[;,]/)
      .map((value) => value.trim())
      .filter(Boolean);

    if (!guardianName) {
      entries.push({ line: row.line, status: "rejected", familyName, reason: "noGuardian" });
      counts.rejected += 1;
      continue;
    }
    if (!familyName) {
      entries.push({ line: row.line, status: "rejected", familyName: "", reason: "noName" });
      counts.rejected += 1;
      continue;
    }
    if (roleRaw !== "" && !isGuardianRole(roleRaw)) {
      entries.push({ line: row.line, status: "rejected", familyName, reason: "badRole" });
      counts.rejected += 1;
      continue;
    }
    const phone = (row.phone ?? "").trim();
    if (phone) {
      const verdict = normalizePhone(phone);
      if (!verdict.ok && verdict.reason !== "empty") {
        entries.push({ line: row.line, status: "rejected", familyName, reason: "badPhone" });
        counts.rejected += 1;
        continue;
      }
    }

    const email = (row.email ?? "").trim();
    const hit = detectDuplicate({ name: guardianName, phone, email }, known);
    if (hit && hit.level === "strong") {
      entries.push({ line: row.line, status: "duplicate", familyName: hit.familyName, reason: hit, guardianName });
      counts.duplicate += 1;
      if (!vus.has(`f${hit.familyId}`)) {
        vus.add(`f${hit.familyId}`);
        reusable += 1;
      }
      continue;
    }

    entries.push({
      line: row.line,
      status: "new",
      familyName,
      guardianName,
      role,
      phone: phone || null,
      email: email || null,
      children,
    });
    counts.new += 1;
  }

  return { entries, counts, reusable };
}

/** La phrase du bilan d'import — celle qu'on lit à voix haute en réunion. */
export function importSummary(plan: FamilyImportPlan): string {
  const parts = [`${plan.counts.new} famille(s) à créer`];
  if (plan.counts.duplicate) parts.push(`${plan.counts.duplicate} ligne(s) à rattacher à une famille existante`);
  if (plan.counts.rejected) parts.push(`${plan.counts.rejected} ligne(s) refusée(s)`);
  return `${parts.join(", ")}.`;
}

/** L'en-tête attendu par l'import, pour le modèle téléchargeable. */
export const FAMILY_TEMPLATE_ROWS: string[][] = [
  [...FAMILY_COLUMNS],
  ["Famille Haddad", "Samir Haddad", "father", "+1 514 555 0142", "samir@exemple.ca", "A1042;A1043"],
  ["Famille Karim", "Laila Karim", "mother", "+1 514 555 0199", "laila@exemple.ca", "A1044"],
];
