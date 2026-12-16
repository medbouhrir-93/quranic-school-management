"use client";

import { useCallback, useRef, useState } from "react";
import { AlertTriangle, Check, FileUp, Loader2, Upload, X } from "lucide-react";
import { useI18n } from "@/i18n/provider";

/**
 * V5-6.97 — Import de questions de Tajwid depuis un fichier CSV.
 *
 * L'écran ne valide RIEN : il envoie le texte du fichier tel quel à la route, qui
 * le lit, le contrôle et renvoie un compte rendu. C'est la seule façon d'avoir un
 * contrôle qui vaut aussi pour un appel direct à l'API.
 *
 * Deux temps, et c'est volontaire : « Analyser » (aucune écriture) puis
 * « Importer ». Ce que l'enseignant a vu est exactement ce qui est écrit.
 *
 * Aucune couleur en dur : ce fichier est neuf, il doit rester à zéro (règle 4 du
 * cliquet des couleurs). Les teintes viennent des variables de `globals.css`.
 */

type Probleme = { ligne: number; message: string };
type Apercu = { signature: string; rule: string; question: string; options: string[]; correctIndex: number };

type CompteRendu = {
  dryRun: boolean;
  lignes: number;
  separateur: string;
  valides: number;
  erreurs: Probleme[];
  avertissements: Probleme[];
  colonnesReconnues: string[];
  colonnesIgnorees: string[];
  apercu: Apercu[];
  ajoutees: number;
  misesAJour: number;
  dejaPresentes: number;
  error?: string;
};

async function poster(csv: string, dryRun: boolean): Promise<CompteRendu> {
  const response = await fetch("/api/ahl-alquran/quizzes?", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "import-csv", csv, dryRun }),
  });
  const json = (await response.json().catch(() => ({}))) as CompteRendu;
  if (!response.ok) throw new Error(json.error ?? "Import impossible");
  return json;
}

function lignes(problemes: Probleme[], maximum: number): Probleme[] {
  return problemes.slice(0, maximum);
}

export function TajweedCsvImport({ onImported }: { onImported: () => void }) {
  const { t } = useI18n();
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState<string | null>(null);
  const [csv, setCsv] = useState<string>("");
  const [rapport, setRapport] = useState<CompteRendu | null>(null);
  const [busy, setBusy] = useState<"analyse" | "import" | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState<string | null>(null);
  const champFichier = useRef<HTMLInputElement>(null);

  const choisir = useCallback(async (fichier: File | undefined) => {
    setErreur(null);
    setFait(null);
    setRapport(null);
    setCsv("");
    setNom(null);
    if (!fichier) return;
    if (fichier.size === 0) {
      setErreur(t("This file is empty."));
      return;
    }
    try {
      const texte = await fichier.text();
      setCsv(texte);
      setNom(fichier.name);
    } catch {
      setErreur(t("This file could not be read."));
    }
  }, [t]);

  const analyser = useCallback(async () => {
    if (!csv) return;
    setBusy("analyse");
    setErreur(null);
    setFait(null);
    try {
      setRapport(await poster(csv, true));
    } catch (err) {
      setErreur(err instanceof Error ? err.message : "Erreur");
    } finally {
      setBusy(null);
    }
  }, [csv]);

  const importer = useCallback(async () => {
    if (!csv) return;
    setBusy("import");
    setErreur(null);
    try {
      const resultat = await poster(csv, false);
      setRapport(resultat);
      setFait(
        t("Import done: {added} added, {updated} updated, {skipped} already present.", {
          added: resultat.ajoutees,
          updated: resultat.misesAJour,
          skipped: resultat.dejaPresentes,
        }),
      );
      setCsv("");
      setNom(null);
      if (champFichier.current) champFichier.current.value = "";
      onImported();
    } catch (err) {
      setErreur(err instanceof Error ? err.message : "Erreur");
    } finally {
      setBusy(null);
    }
  }, [csv, onImported, t]);

  const pretAImporter = Boolean(rapport && rapport.valides > 0 && csv && busy === null);

  return (
    <section className="mb-4 rounded-3xl bg-[var(--surface)] p-4 ring-1 ring-[var(--line)] sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setOuvert((valeur) => !valeur)}
          aria-expanded={ouvert}
          className="inline-flex items-center gap-2 rounded-full bg-[var(--tone-plum-soft)] px-3.5 py-1.5 text-xs font-bold text-[var(--tone-plum)] hover:brightness-95"
        >
          <FileUp size={14} />
          {ouvert ? t("Hide the CSV import") : t("Import questions from a CSV file")}
        </button>
        <a
          href="/api/ahl-alquran/quizzes?view=csv-modele"
          className="text-xs font-semibold text-[var(--ink-muted)] underline decoration-dotted underline-offset-4 hover:text-[var(--ink)]"
        >
          {t("Download the template")}
        </a>
      </div>

      {ouvert && (
        <div className="mt-4 space-y-4">
          <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
            {t(
              "Columns: question_ar, option1_ar, option2_ar, bonne_reponse, categorie. Add _fr and _en versions when you have them.",
            )}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={champFichier}
              id="csv-tajweed"
              type="file"
              accept=".csv,text/csv,text/plain"
              onChange={(event) => void choisir(event.currentTarget.files?.[0])}
              className="block w-full max-w-sm cursor-pointer rounded-xl bg-[var(--surface)] p-2 text-xs text-[var(--ink)] ring-1 ring-[var(--line)] file:me-3 file:rounded-lg file:border-0 file:bg-[var(--tone-plum-soft)] file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-[var(--tone-plum)]"
            />
            <button
              type="button"
              disabled={!csv || busy !== null}
              onClick={() => void analyser()}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--ink)] px-4 py-2 text-xs font-bold text-[var(--surface)] disabled:opacity-40"
            >
              {busy === "analyse" ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
              {t("Analyse")}
            </button>
            {nom && <span className="text-xs font-semibold text-[var(--ink-muted)]">{nom}</span>}
          </div>

          {erreur && (
            <p className="flex items-start gap-2 rounded-2xl bg-[var(--tone-clay-soft)] px-3 py-2 text-xs font-semibold text-[var(--danger)]">
              <X size={14} className="mt-0.5 shrink-0" />
              {erreur}
            </p>
          )}
          {fait && (
            <p className="flex items-start gap-2 rounded-2xl bg-[var(--tone-green-soft)] px-3 py-2 text-xs font-semibold text-[var(--success)]">
              <Check size={14} className="mt-0.5 shrink-0" />
              {fait}
            </p>
          )}

          {rapport && (
            <div className="space-y-3">
              <p className="text-xs font-semibold text-[var(--ink)]">
                {t("{rows} row(s) read, {valid} valid, {errors} rejected.", {
                  rows: rapport.lignes,
                  valid: rapport.valides,
                  errors: rapport.erreurs.length,
                })}
              </p>

              {rapport.colonnesIgnorees.length > 0 && (
                <p className="flex items-start gap-2 text-xs text-[var(--ink-muted)]">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0 text-[var(--warning)]" />
                  {t("Ignored columns: {list}", { list: rapport.colonnesIgnorees.join(", ") })}
                </p>
              )}

              {rapport.avertissements.length > 0 && (
                <ul className="space-y-1 rounded-2xl bg-[var(--tone-gold-soft)] px-3 py-2 text-xs text-[var(--warning)]">
                  {lignes(rapport.avertissements, 6).map((avertissement, index) => (
                    <li key={`a-${index}`}>
                      {avertissement.ligne > 0 ? `${t("line")} ${avertissement.ligne} : ` : ""}
                      {avertissement.message}
                    </li>
                  ))}
                  {rapport.avertissements.length > 6 && (
                    <li>{t("… and {count} more", { count: rapport.avertissements.length - 6 })}</li>
                  )}
                </ul>
              )}

              {rapport.erreurs.length > 0 && (
                <ul className="space-y-1 rounded-2xl bg-[var(--tone-clay-soft)] px-3 py-2 text-xs text-[var(--danger)]">
                  {lignes(rapport.erreurs, 8).map((probleme, index) => (
                    <li key={`e-${index}`}>
                      {probleme.ligne > 0 ? `${t("line")} ${probleme.ligne} : ` : ""}
                      {probleme.message}
                    </li>
                  ))}
                  {rapport.erreurs.length > 8 && (
                    <li>{t("… and {count} more", { count: rapport.erreurs.length - 8 })}</li>
                  )}
                </ul>
              )}

              {rapport.apercu.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="text-[10px] uppercase tracking-wide text-[var(--ink-faint)]">
                      <tr>
                        <th className="py-1 text-start font-bold">{t("Category")}</th>
                        <th className="py-1 text-start font-bold">{t("Question")}</th>
                        <th className="py-1 text-start font-bold">{t("Answer")}</th>
                      </tr>
                    </thead>
                    <tbody className="text-[var(--ink)]">
                      {rapport.apercu.map((item, index) => (
                        <tr key={`p-${index}`} className="border-t border-[var(--line)]">
                          <td className="py-1.5 pe-3 font-mono text-[10px] text-[var(--tone-plum)]">{item.rule}</td>
                          <td dir="rtl" className="py-1.5 pe-3 text-start">
                            {item.question}
                          </td>
                          <td className="py-1.5 text-[var(--ink-muted)]">{item.options[item.correctIndex] ?? ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {rapport.valides > rapport.apercu.length && (
                    <p className="mt-1 text-[10px] text-[var(--ink-faint)]">
                      {t("Preview: the first {shown} of {valid} question(s).", {
                        shown: rapport.apercu.length,
                        valid: rapport.valides,
                      })}
                    </p>
                  )}
                </div>
              )}

              {rapport.dryRun && (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={!pretAImporter}
                    onClick={() => void importer()}
                    className="inline-flex items-center gap-2 rounded-full bg-[var(--tone-plum)] px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
                  >
                    {busy === "import" ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                    {t("Import {count} question(s)", { count: rapport.valides })}
                  </button>
                  <span className="text-xs text-[var(--ink-muted)]">
                    {t("Imported questions arrive as drafts: you still approve them.")}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
