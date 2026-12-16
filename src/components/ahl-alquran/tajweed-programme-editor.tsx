"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Check, GraduationCap, Save } from "lucide-react";

import { useI18n } from "@/i18n/provider";
import { gestesAutorises } from "@/lib/tajweed-programme-edit";

/**
 * V5-6.84 — L'onglet Programme devient editable (P1b).
 *
 * Ce que l'ecran fait, et qui manquait : renommer un niveau dans les trois
 * langues, le deplacer d'un cran, l'activer ou l'archiver — sans developpeur et
 * sans redeploiement. Et placer un eleve dans un niveau, avec un motif.
 *
 * Ce que l'ecran ne fait pas : il ne touche a aucune passation. Le niveau
 * « calcule » reste celui des reponses ; le niveau « affecte » est une decision
 * humaine, ecrite a part. Les confondre ferait passer une decision pour une note.
 *
 * Couleurs : uniquement des jetons (`bg-surface`, `text-muted`, `border-line`…).
 * Ce fichier neuf n'a aucun droit a la dette de couleurs en dur — le cliquet du
 * systeme de design ne l'autorise pas, et c'est voulu.
 */

type Niveau = {
  id: number;
  slug: string;
  position: number;
  status: string;
  title: Record<string, string>;
  intent: Record<string, string>;
  variants: string[];
};

type Eleve = { id: number; name: string };

export function TajweedProgrammeEditor({ students, role }: { students: Eleve[]; role: string }) {
  const { t, locale } = useI18n();
  const [niveaux, setNiveaux] = useState<Niveau[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [edition, setEdition] = useState<number | null>(null);
  const [brouillon, setBrouillon] = useState<Record<string, string>>({});
  const [eleveId, setEleveId] = useState<number | null>(students[0]?.id ?? null);
  const [niveauChoisi, setNiveauChoisi] = useState<number | null>(null);
  const [motif, setMotif] = useState("");

  // Les gestes viennent de la regle, pas d'un second calcul ecrit ici : deux
  // copies d'une permission finissent toujours par diverger. Le serveur
  // recalcule la meme chose de son cote ; l'affichage ne fait que la suivre.
  const gestes = gestesAutorises(role);
  const estAdmin = gestes.editerProgramme;
  const peutPlacer = gestes.placerEleve;

  const charger = useCallback(async () => {
    const reponse = await fetch("/api/ahl-alquran/curriculum", { cache: "no-store" });
    const data = (await reponse.json()) as { programme?: Niveau[] | null };
    setNiveaux(Array.isArray(data.programme) ? data.programme : []);
  }, []);

  useEffect(() => {
    let annule = false;
    void (async () => {
      try {
        const reponse = await fetch("/api/ahl-alquran/curriculum", { cache: "no-store" });
        const data = (await reponse.json()) as { programme?: Niveau[] | null };
        if (annule) return;
        setNiveaux(Array.isArray(data.programme) ? data.programme : []);
      } catch {
        if (!annule) setErreur(t("Unable to load the programme."));
      }
    })();
    return () => {
      annule = true;
    };
  }, [t]);

  async function agir(corps: Record<string, unknown>) {
    setBusy(true);
    setErreur(null);
    setMessage(null);
    try {
      const reponse = await fetch("/api/ahl-alquran/curriculum", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(corps),
      });
      const data = (await reponse.json()) as { error?: string };
      if (!reponse.ok) {
        setErreur(data.error ?? `HTTP ${reponse.status}`);
        return;
      }
      setMessage(t("Saved."));
      await charger();
    } catch (error) {
      setErreur((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function ouvrirEdition(niveau: Niveau) {
    setEdition(niveau.id);
    setBrouillon({ fr: niveau.title.fr ?? "", en: niveau.title.en ?? "", ar: niveau.title.ar ?? "" });
    setMessage(null);
    setErreur(null);
  }

  const ordonnes = [...niveaux].sort((a, b) => a.position - b.position);

  return (
    <section className="mt-5 rounded-3xl bg-surface p-6 shadow-sm ring-1 ring-line">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl text-ink-strong">{t("Editable programme")}</h2>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">
            {t("Changes apply to the school. Nothing here touches past answers or mastery: the calculated level stays the one shown by the answers.")}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-3 px-3 py-1 text-[11px] font-bold text-ink-strong">
          <GraduationCap size={13} /> {ordonnes.length} {t("levels")}
        </span>
      </div>

      {erreur && <p className="mt-4 rounded-2xl bg-danger/10 px-4 py-2.5 text-sm text-danger">{erreur}</p>}
      {message && <p className="mt-4 rounded-2xl bg-surface-3 px-4 py-2.5 text-sm font-semibold text-ink-strong">{message}</p>}

      <ul className="mt-4 grid gap-2">
        {ordonnes.map((niveau, index) => (
          <li key={niveau.id} className="rounded-2xl border border-line bg-surface-2 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-ink-strong px-2.5 py-0.5 text-[11px] font-bold text-surface">{niveau.position}</span>
              <span className="font-semibold text-ink-strong">{niveau.title[locale] ?? niveau.slug}</span>
              <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[10px] font-bold text-muted">{t(niveau.status)}</span>
              <span className="text-xs text-muted">
                {niveau.variants.length} {t("rules")}
              </span>
              {estAdmin && (
                <span className="ms-auto flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy || index === 0}
                    onClick={() => void agir({ action: "level-move", levelId: niveau.id, sens: -1 })}
                    aria-label={t("Move up")}
                    className="grid h-8 w-8 place-items-center rounded-xl bg-surface ring-1 ring-line disabled:opacity-40"
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    disabled={busy || index === ordonnes.length - 1}
                    onClick={() => void agir({ action: "level-move", levelId: niveau.id, sens: 1 })}
                    aria-label={t("Move down")}
                    className="grid h-8 w-8 place-items-center rounded-xl bg-surface ring-1 ring-line disabled:opacity-40"
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => ouvrirEdition(niveau)}
                    className="rounded-xl bg-ink-strong px-3 py-1.5 text-[11px] font-bold text-surface"
                  >
                    {t("Edit")}
                  </button>
                </span>
              )}
            </div>

            {estAdmin && edition === niveau.id && (
              <div className="mt-3 grid gap-2 rounded-xl bg-surface p-3 ring-1 ring-line">
                {(["fr", "en", "ar"] as const).map((langue) => (
                  <label key={langue} className="block text-[11px] font-bold uppercase tracking-wide text-accent">
                    {langue === "fr" ? t("French title") : langue === "en" ? t("English title") : t("Arabic title")}
                    <input
                      value={brouillon[langue] ?? ""}
                      onChange={(event) => setBrouillon((actuel) => ({ ...actuel, [langue]: event.target.value }))}
                      dir={langue === "ar" ? "rtl" : "ltr"}
                      className="mt-1 w-full rounded-lg border-2 border-line bg-surface px-3 py-1.5 text-sm font-normal normal-case tracking-normal text-ink"
                    />
                  </label>
                ))}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void agir({ action: "level-update", levelId: niveau.id, title: brouillon })}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-ink-strong px-3 py-2 text-xs font-bold text-surface disabled:opacity-50"
                  >
                    <Save size={13} /> {t("Save")}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void agir({ action: "level-update", levelId: niveau.id, status: niveau.status === "active" ? "archived" : "active" })}
                    className="rounded-xl bg-accent-soft px-3 py-2 text-xs font-bold text-ink-strong disabled:opacity-50"
                  >
                    {niveau.status === "active" ? t("Archive") : t("Activate")}
                  </button>
                  <button type="button" onClick={() => setEdition(null)} className="text-xs font-semibold text-muted">
                    {t("Close")}
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>

      {peutPlacer && students.length > 0 && (
        <div className="mt-5 rounded-2xl bg-surface-2 p-4">
          <h3 className="font-display text-base text-ink-strong">{t("Assign a level")}</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {t("The assigned level is a decision, recorded with its reason. It never overwrites the calculated level.")}
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <label className="block text-[11px] font-bold uppercase tracking-wide text-accent">
              {t("Student")}
              <select
                value={eleveId ?? ""}
                onChange={(event) => setEleveId(Number(event.target.value) || null)}
                className="mt-1 w-full rounded-lg border-2 border-line bg-surface px-2 py-1.5 text-sm font-normal normal-case tracking-normal text-ink"
              >
                {students.map((eleve) => (
                  <option key={eleve.id} value={eleve.id}>
                    {eleve.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[11px] font-bold uppercase tracking-wide text-accent">
              {t("Level")}
              <select
                value={niveauChoisi ?? ""}
                onChange={(event) => setNiveauChoisi(Number(event.target.value) || null)}
                className="mt-1 w-full rounded-lg border-2 border-line bg-surface px-2 py-1.5 text-sm font-normal normal-case tracking-normal text-ink"
              >
                <option value="">—</option>
                {ordonnes
                  .filter((n) => n.status === "active")
                  .map((niveau) => (
                    <option key={niveau.id} value={niveau.id}>
                      {niveau.title[locale] ?? niveau.slug}
                    </option>
                  ))}
              </select>
            </label>
            <label className="block text-[11px] font-bold uppercase tracking-wide text-accent">
              {t("Reason (optional)")}
              <input
                value={motif}
                onChange={(event) => setMotif(event.target.value)}
                className="mt-1 w-full rounded-lg border-2 border-line bg-surface px-2 py-1.5 text-sm font-normal normal-case tracking-normal text-ink"
              />
            </label>
          </div>
          <button
            type="button"
            disabled={busy || !eleveId || !niveauChoisi}
            onClick={() => void agir({ action: "place-student", studentId: eleveId, levelId: niveauChoisi, reason: motif })}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-ink-strong px-4 py-2 text-xs font-bold text-surface disabled:opacity-50"
          >
            <Check size={13} /> {t("Assign")}
          </button>
        </div>
      )}
    </section>
  );
}
