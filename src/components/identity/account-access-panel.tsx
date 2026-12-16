"use client";

import { useEffect, useMemo, useState } from "react";
import { BadgeCheck, IdCard, KeyRound, LoaderCircle, ShieldCheck, ShieldOff, UserCheck, UserX } from "lucide-react";
import { authFetch } from "@/lib/client-session";
import { aqFetch } from "@/lib/ahl-alquran/client";
import { useI18n } from "@/i18n/provider";
import { cn } from "@/lib/utils";
import type { AccountRow } from "@/lib/identity-store";

/**
 * V5-6.74 — « Comptes et accès » : l'état d'un compte, et sa carte.
 *
 * Ce panneau vit **dans la section des rôles** qui existe déjà, des deux côtés.
 * Il ne crée ni onglet, ni écran, ni entrée de navigation : la question « qui
 * peut entrer ? » se posait au même endroit que « qui a le droit de quoi ? », et
 * elle y reste.
 *
 * Trois gestes, et rien de plus :
 *
 *   · **Suspendre** — ferme les portes ouvertes immédiatement (les sessions sont
 *     supprimées, pas seulement l'état changé) ; l'historique reste ;
 *   · **Réactiver** — rouvre la possibilité d'entrer, sans rouvrir d'ancienne
 *     session : la personne se reconnecte ;
 *   · **Révoquer les sessions** — « déconnecter partout », sans toucher à l'état.
 *
 * La **carte d'accès** est une carte à imprimer (nom, rôle, école, numéro, année)
 * posée dans l'élément `.print-area` : elle sort proprement par l'impression du
 * navigateur. Pas de QR, pas de code-barres : l'audit les a écartés faute de
 * matériel et de politique d'impression.
 */

type School = "otrojah" | "ahl-alquran";

export function AccountAccessPanel({ school }: { school: School }) {
  const { t, locale } = useI18n();
  const fetcher = school === "ahl-alquran" ? aqFetch : authFetch;
  const [accounts, setAccounts] = useState<AccountRow[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [cardFor, setCardFor] = useState<AccountRow | null>(null);
  const [filtre, setFiltre] = useState<"all" | "active" | "suspended">("all");

  /**
   * Le chargement suit le motif du panneau des rôles : une fonction asynchrone
   * appelée dans l'effet, qui vérifie qu'elle est toujours d'actualité avant
   * d'écrire — pas de `setState` synchrone dans l'effet.
   */
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetcher(`/api/admin/identity?school=${school}`);
        const payload = await response.json().catch(() => ({}));
        if (!active) return;
        setAccounts(response.ok && Array.isArray(payload.accounts) ? (payload.accounts as AccountRow[]) : []);
      } catch {
        if (active) setAccounts([]);
      }
    })();
    return () => { active = false; };
  }, [fetcher, school]);

  const visibles = useMemo(
    () => (accounts ?? []).filter((compte) => filtre === "all" || compte.status === filtre),
    [accounts, filtre],
  );

  async function act(userId: number, action: "suspend" | "activate" | "revoke-sessions") {
    setBusy(userId);
    setMessage(null);
    try {
      const response = await fetcher("/api/admin/identity", {
        method: "POST",
        body: JSON.stringify({ school, action, userId }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || t("The change could not be applied."));
      if (Array.isArray(payload.accounts)) setAccounts(payload.accounts as AccountRow[]);
      setMessage({
        text: action === "suspend"
          ? t("Access closed. {count} open session(s) ended.", { count: payload.closedSessions ?? 0 })
          : action === "activate"
            ? t("The account can sign in again.")
            : t("{count} session(s) revoked.", { count: payload.closedSessions ?? 0 }),
        tone: "ok",
      });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : t("The change could not be applied."), tone: "err" });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-6 rounded-2xl border border-[var(--line)] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[.14em] text-[#b3955d]">{t("Accounts and access")}</p>
          <h3 className="mt-1 font-display text-lg text-forest-950">{t("Who can sign in, and until when")}</h3>
          <p className="mt-1 max-w-xl text-xs leading-5 text-[#7b887e]">
            {t("A closed account keeps its history: students, grades, recordings and entries stay in the school.")}
          </p>
        </div>
        <div className="inline-flex overflow-hidden rounded-xl border border-[var(--line)] p-0.5">
          {(["all", "active", "suspended"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setFiltre(option)}
              aria-pressed={filtre === option}
              className={cn(
                "rounded-lg px-3 py-1.5 text-[11px] font-semibold",
                filtre === option ? "bg-forest-900 text-white" : "text-[#6b7a70] hover:bg-[#f4f7f1]",
              )}
            >
              {t(option === "all" ? "All" : option === "active" ? "Active" : "Suspended")}
            </button>
          ))}
        </div>
      </div>

      {message && (
        <p
          role="status"
          className={cn(
            "mt-4 rounded-xl px-3 py-2 text-xs",
            message.tone === "ok" ? "bg-[#eaf4ec] text-[#1d5e3c]" : "bg-[#fdf0ec] text-[#9c4d38]",
          )}
        >
          {message.text}
        </p>
      )}

      {accounts === null ? (
        <p className="mt-4 flex items-center gap-2 text-xs text-[#7b887e]">
          <LoaderCircle size={14} className="animate-spin" /> {t("Loading")}
        </p>
      ) : visibles.length === 0 ? (
        <p className="mt-4 text-xs text-[#7b887e]">{t("No account matches this filter.")}</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-start text-xs">
            <thead>
              <tr className="border-b border-[var(--line)] text-[10px] uppercase tracking-wide text-[#8a968c]">
                <th className="py-2 text-start font-semibold">{t("Account")}</th>
                <th className="py-2 text-start font-semibold">{t("State")}</th>
                <th className="py-2 text-start font-semibold">{t("Last sign-in")}</th>
                <th className="py-2 text-start font-semibold">{t("Sessions")}</th>
                <th className="py-2 text-end font-semibold">{t("Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((compte) => {
                const suspendu = compte.status === "suspended" || compte.status === "inactive";
                return (
                  <tr key={compte.id} className="border-b border-[#f0f3ec] last:border-0">
                    <td className="py-2.5">
                      <p className="font-semibold text-forest-950">{compte.name}</p>
                      <p className="text-[10px] text-[#8a968c]">
                        {compte.email} · {compte.jobTitle ?? t(`role.${compte.role}` as never)}
                      </p>
                    </td>
                    <td className="py-2.5">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase",
                          suspendu ? "bg-[#fdf0ec] text-[#9c4d38]" : "bg-[#eaf4ec] text-[#1d5e3c]",
                        )}
                      >
                        {suspendu ? <UserX size={11} /> : <UserCheck size={11} />}
                        {suspendu ? t("Suspended") : t("Active")}
                      </span>
                      {compte.suspendedAt && (
                        <p className="mt-1 text-[9px] text-[#a08b84]">
                          {t("since")} {new Intl.DateTimeFormat(locale, { dateStyle: "short" }).format(new Date(compte.suspendedAt))}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 text-[11px] text-[#6b7a70]">
                      {compte.lastLoginAt
                        ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(compte.lastLoginAt))
                        : t("never")}
                    </td>
                    <td className="py-2.5 text-[11px] text-[#6b7a70]">{compte.activeSessions}</td>
                    <td className="py-2.5">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={busy === compte.id}
                          onClick={() => void act(compte.id, suspendu ? "activate" : "suspend")}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[10px] font-semibold disabled:opacity-45",
                            suspendu ? "bg-[#eaf4ec] text-[#1d5e3c] hover:bg-[#dceade]" : "bg-[#fdf0ec] text-[#9c4d38] hover:bg-[#fbe3dc]",
                          )}
                        >
                          {suspendu ? <ShieldCheck size={11} /> : <ShieldOff size={11} />}
                          {suspendu ? t("Reactivate") : t("Suspend")}
                        </button>
                        <button
                          type="button"
                          disabled={busy === compte.id}
                          onClick={() => void act(compte.id, "revoke-sessions")}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] px-2.5 py-1.5 text-[10px] font-semibold text-[#41574a] hover:bg-[#f4f7f1] disabled:opacity-45"
                        >
                          <KeyRound size={11} /> {t("Revoke sessions")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCardFor(compte)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] px-2.5 py-1.5 text-[10px] font-semibold text-[#41574a] hover:bg-[#f4f7f1]"
                        >
                          <IdCard size={11} /> {t("Access card")}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {cardFor && (
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-[#6b7a70]">{t("Print the card, then close this preview.")}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => window.print()} className="rounded-lg bg-forest-900 px-3 py-1.5 text-[11px] font-semibold text-white">
                {t("Print")}
              </button>
              <button type="button" onClick={() => setCardFor(null)} className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-[11px] font-semibold text-[#41574a]">
                {t("Close")}
              </button>
            </div>
          </div>
          <AccessCard account={cardFor} school={school} />
        </div>
      )}
    </div>
  );
}

/**
 * La carte elle-même. Elle n'affiche que ce qui est déjà écrit dans la section
 * des rôles : nom, rôle, école, numéro de compte, année. Aucun secret, aucun
 * mot de passe, aucun QR — une carte qui traîne ne doit rien révéler d'utile.
 */
function AccessCard({ account, school }: { account: AccountRow; school: School }) {
  const { t, locale } = useI18n();
  const annee = new Date().getFullYear();
  return (
    <div className="print-area mx-auto w-full max-w-sm rounded-2xl border border-[#c3d3c0] bg-gradient-to-br from-[#fbfaf6] to-[#eef2ea] p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#b3955d]">
            {school === "otrojah" ? "أترجة · Otrojah" : "أهل القرآن · Ahl Al-Quran"}
          </p>
          <p className="mt-1 font-display text-lg text-forest-950">{account.name}</p>
          <p className="text-[11px] text-[#6b7a70]">{account.jobTitle ?? t(`role.${account.role}` as never)}</p>
        </div>
        <BadgeCheck size={26} className="text-[#2f6c50]" aria-hidden />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-[#dfe7db] pt-3 text-[10px]">
        <div>
          <dt className="text-[#8a968c]">{t("Account number")}</dt>
          <dd className="font-semibold text-forest-950" dir="ltr">#{String(account.id).padStart(5, "0")}</dd>
        </div>
        <div>
          <dt className="text-[#8a968c]">{t("School year")}</dt>
          <dd className="font-semibold text-forest-950">{annee}–{annee + 1}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-[#8a968c]">{t("Card issued")}</dt>
          <dd className="text-[#41574a]">{new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date())}</dd>
        </div>
      </dl>
      <p className="mt-3 border-t border-[#dfe7db] pt-2 text-[9px] leading-4 text-[#8a968c]">
        {t("This card carries no password and no code: it identifies, it does not open.")}
      </p>
    </div>
  );
}
