import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

/**
 * V5-6.77 — Audit statique des migrations.
 *
 * Trois défauts sont nés de migrations qui « reconnaissaient » un objet par son
 * seul nom, ou qui réécrivaient une règle sans regarder la nature réelle de la
 * table. Ce fichier les interdit désormais par écrit, et nomme la dette
 * historique qu'on ne peut pas corriger (migrations déjà déployées).
 */
const DOSSIER = resolve(process.cwd(), "drizzle");

/** Retire les commentaires SQL : un nom cité dans une explication n'est pas un nom utilisé. */
function sansCommentaires(sql: string): string {
  return sql
    .split("\n")
    .map((ligne) => {
      const index = ligne.indexOf("--");
      return index >= 0 ? ligne.slice(0, index) : ligne;
    })
    .join("\n");
}

function fichier(nom: string): string {
  return readFileSync(resolve(DOSSIER, nom), "utf8");
}

function migrations(): string[] {
  return readdirSync(DOSSIER)
    .filter((f) => /^\d{4}_v5_.*\.sql$/.test(f) && !f.endsWith(".down.sql"))
    .sort();
}

/**
 * Dette historique assumée : migrations DÉJÀ DÉPLOYÉES chez le client. On ne les
 * réécrit pas (leur contenu est la trace de ce qui a été appliqué) ; un correctif
 * éventuel doit être versionné, donc porter un numéro supérieur.
 */
const DETTE_HISTORIQUE: Record<string, string> = {
  "0001_v5_school_management.sql": "déployée 5.0 — créations de tables",
  "0002_v5_audit_conflicts.sql": "déployée 5.1 — colonnes d'audit",
  "0003_v5_teacher_hours.sql": "déployée 5.2 — heures enseignants",
  "0005_v5_studio_assessment.sql": "déployée 5.9 — studio d'évaluation",
  "0006_v5_replacement_legacy_unique.sql": "déployée 5.12 — règle héritée",
  "0007_v5_tajweed_quizzes.sql": "déployée 5.13 — questionnaires",
  "0008_v5_replacement_active_rule.sql": "déployée 5.15 — fenêtres",
  "0016_v5_finance_documents.sql": "déployée 6.38 — documents financiers",
  "0017_v5_aq_attendance_justifications.sql": "déployée 6.44 — justificatifs",
};

const FAMILLE_FINANCE = [
  "0015_v5_finance_entry_status.sql",
  "0018_v5_finance_cancellation.sql",
  "0019_v5_payroll_paid_date.sql",
  "0021_v5_cancellation_guard_strict.sql",
  "0022_v5_cancellation_guard_enforced.sql",
  "0024_v5_cancellation_guard_any_name.sql",
];

describe("audit des migrations — identification des objets", () => {
  it("aucune nouvelle migration ne cherche une contrainte par son seul nom", () => {
    const fautives: string[] = [];
    for (const nom of migrations()) {
      if (DETTE_HISTORIQUE[nom]) continue;
      const sql = sansCommentaires(fichier(nom));
      let index = sql.indexOf("pg_constraint");
      while (index >= 0) {
        const suite = sql.slice(index, index + 400);
        if (!suite.includes("conrelid")) fautives.push(nom);
        index = sql.indexOf("pg_constraint", index + 1);
      }
    }
    expect(fautives, "qualifier par schéma + table + type + nom (conrelid, contype, conname)").toEqual([]);
  });

  it("la dette historique est explicite et bornée aux fichiers déjà déployés", () => {
    // Aucune entrée de la dette ne doit désigner un fichier inexistant, et aucun
    // fichier de la famille finance ne peut y figurer : elle est corrigée.
    for (const nom of Object.keys(DETTE_HISTORIQUE)) {
      expect(migrations(), `${nom} est listé en dette mais absent du dépôt`).toContain(nom);
      expect(FAMILLE_FINANCE).not.toContain(nom);
    }
  });

  it("0019 ne réécrit plus une règle en `paid_at` sur une table qui n'a pas cette colonne", () => {
    const sql = sansCommentaires(fichier("0019_v5_payroll_paid_date.sql"));
    // La colonne doit être choisie par table…
    expect(sql).toContain("information_schema.columns");
    expect(sql).toContain("date_col");
    // …et aucune règle ne doit être écrite en dur avec un nom de colonne fixe.
    expect(sql).not.toMatch(/CHECK \(status <> ''paid'' OR paid_at IS NOT NULL\)'/);
    expect(sql).not.toMatch(/'ALTER TABLE %I ADD CONSTRAINT %I CHECK \(status <> ''paid'' OR paid_at/);
  });

  it("0019 ne réécrit que la forme biconditionnelle, et nomme ce qu'elle conserve", () => {
    const sql = sansCommentaires(fichier("0019_v5_payroll_paid_date.sql"));
    expect(sql).toContain("def_simple ~");
    expect(sql).toMatch(/conserve|conservée|conservées/i);
  });

  it("0024 ne retire une contrainte concurrente que si elle double exactement le garde-fou", () => {
    const sql = sansCommentaires(fichier("0024_v5_cancellation_guard_any_name.sql"));
    expect(sql).toContain("IF def_simple = canonique THEN");
    expect(sql).toContain("conservees");
  });

  it("aucune table obligatoire n'est sautée en silence dans la famille finance", () => {
    const fautives: string[] = [];
    for (const nom of FAMILLE_FINANCE) {
      const lignes = sansCommentaires(fichier(nom)).split("\n");
      lignes.forEach((ligne, index) => {
        if (!/^\s*CONTINUE;\s*$/.test(ligne)) return;
        const contexte = lignes.slice(Math.max(0, index - 6), index).join("\n");
        if (!/RAISE (NOTICE|EXCEPTION|WARNING)/.test(contexte)) fautives.push(`${nom}:${index + 1}`);
      });
    }
    expect(fautives, "un CONTINUE doit être précédé d'un RAISE qui nomme la table").toEqual([]);
  });

  it("la famille finance ne modifie jamais une contrainte d'annulation dans 0019", () => {
    const sql = sansCommentaires(fichier("0019_v5_payroll_paid_date.sql"));
    // Le garde-fou d'annulation appartient à 0018/0021/0022/0024 : 0019 l'exclut.
    expect(sql).toContain("conname NOT LIKE '%cancellation_check'");
  });
});
