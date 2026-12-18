"use client";

import { useEffect, useMemo, useState } from "react";
import { BadgeCheck, Check, Copy, IdCard, KeyRound, LoaderCircle, ShieldCheck, ShieldOff, UserCheck, UserPlus, UserX } from "lucide-react";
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

/** Le catalogue allégé que la route des comptes renvoie au formulaire de création. */
type RoleChoice = {
  roleKey: string;
  displayName?: string | null;
  status?: string;
  isTemplate?: boolean;
};

export function AccountAccessPanel({ school }: { school: School }) {
  const { t, locale } = useI18n();
  const fetcher = school === "ahl-alquran" ? aqFetch : authFetch;
  const [accounts, setAccounts] = useState<AccountRow[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [cardFor, setCardFor] = useState<AccountRow | null>(null);
  const [filtre, setFiltre] = useState<"all" | "active" | "suspended">("all");
  // V1 comptes — le formulaire « Nouveau compte », et la clé temporaire qui ne
  // s'affiche qu'une fois : la carte d'accès, elle, ne porte jamais de secret.
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", phone: "", language: "en", roleKey: "" });
  const [roleChoices, setRoleChoices] = useState<RoleChoice[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [emailHint, setEmailHint] = useState<string | null>(null);
  const [temp, setTemp] = useState<{ name: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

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
        if (Array.isArray(payload.roles)) {
          setRoleChoices(
            (payload.roles as RoleChoice[]).filter((r) => !r.isTemplate && r.status !== "archived"),
          );
        }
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

  /** Les erreurs de l'API, dites dans la langue de l'écran. */
  function apiError(payload: { error?: string; reason?: string }): string {
    if (payload.reason === "emailTaken") return t("This email address is already used.");
    if (payload.reason === "escalation") return t("You cannot grant rights you do not hold.");
    return payload.error || t("The change could not be applied.");
  }

  /** L'adresse est-elle libre ? La question se pose en quittant le champ, pas après l'erreur SQL. */
  async function checkEmail() {
    const email = form.email.trim().toLowerCase();
    if (!email) return;
    try {
      const response = await fetcher("/api/admin/identity", {
        method: "POST",
        body: JSON.stringify({ school, action: "check-email", email }),
      });
      const payload = await response.json().catch(() => ({}));
      setEmailHint(payload.taken ? t("This email address is already used.") : null);
    } catch {
      setEmailHint(null);
    }
  }

  /** La création : le mot de passe temporaire ne revient qu'ici, une seule fois. */
  async function creer() {
    if (!form.name.trim() || !form.email.trim() || !form.roleKey) {
      setMessage({
        text: !form.roleKey ? t("Select a role.") : t("A name and a valid email address are required."),
        tone: "err",
      });
      return;
    }
    setCreating(true);
    setMessage(null);
    try {
      const response = await fetcher("/api/admin/identity", {
        method: "POST",
        body: JSON.stringify({
          school, action: "create",
          name: form.name.trim(), email: form.email.trim(),
          phone: form.phone.trim() || null, language: form.language, role: form.roleKey,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiError(payload));
      if (Array.isArray(payload.accounts)) setAccounts(payload.accounts as AccountRow[]);
      setTemp({ name: form.name.trim(), password: String(payload.tempPassword ?? "") });
      setCopied(false);
      setFormOpen(false);
      setForm({ name: "", email: "", phone: "", language: "en", roleKey: "" });
      setEmailHint(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : t("The change could not be applied."), tone: "err" });
    } finally {
      setCreating(false);
    }
  }

  async function copierTemp() {
    if (!temp) return;
    try {
      await navigator.clipboard.writeText(temp.password);
      setCopied(true);
    } catch {
      /* presse-papiers refusé : le texte reste sélectionnable à la main */
    }
  }

  return (
    <div className="mt-6 rounded-2xl border border-[var(--line)] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--accent)]">{t("Accounts and access")}</p>
          <h3 className="mt-1 font-display text-lg text-forest-950">{t("Who can sign in, and until when")}</h3>
          <p className="mt-1 max-w-xl text-xs leading-5 text-[var(--ink-muted)]">
            {t("A closed account keeps its history: students, grades, recordings and entries stay in the school.")}
          </p>
          <button
            type="button"
            onClick={() => setFormOpen((open) => !open)}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-forest-900 px-3 py-2 text-[11px] font-semibold text-white hover:opacity-90"
          >
            <UserPlus size={12} /> {t("New account")}
          </button>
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
                filtre === option ? "bg-forest-900 text-white" : "text-[var(--ink-muted)] hover:bg-[var(--surface-2)]",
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
            message.tone === "ok" ? "bg-[var(--success)]/8 text-[var(--success)]" : "bg-[var(--danger)]/8 text-[var(--danger)]",
          )}
        >
          {message.text}
        </p>
      )}

      {temp && (
        <div className="mt-4 rounded-xl border border-[var(--line-strong)] bg-[var(--success)]/5 p-4">
          <p className="text-[11px] font-semibold text-[var(--success)]">
            {t("Account created for {name}.", { name: temp.name })}
          </p>
          <p className="mt-1 text-[10px] leading-4 text-[var(--ink)]">
            {t("This password is shown once. Give it to the person securely; they will be asked to change it at first sign-in.")}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <code
              dir="ltr"
              className="select-all rounded-lg border border-[var(--line)] bg-white px-3 py-2 font-mono text-sm tracking-[.12em] text-forest-950"
            >
              {temp.password}
            </code>
            <button
              type="button"
              onClick={() => void copierTemp()}
              className="inline-flex items-center gap-1 rounded-lg bg-forest-900 px-2.5 py-1.5 text-[10px] font-semibold text-white"
            >
              {copied ? <Check size={11} /> : <Copy size={11} />} {copied ? t("Copied") : t("Copy")}
            </button>
            <button
              type="button"
              onClick={() => setTemp(null)}
              className="rounded-lg border border-[var(--line)] px-2.5 py-1.5 text-[10px] font-semibold text-[var(--ink)]"
            >
              {t("Close")}
            </button>
          </div>
        </div>
      )}

      {formOpen && (
        <div className="mt-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <p className="text-[11px] font-semibold text-[var(--ink-muted)]">{t("Create an account")}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block text-[10px] font-semibold text-[var(--ink-muted)]">
              {t("Full name")}
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-2.5 py-2 text-xs font-normal text-forest-950"
              />
            </label>
            <label className="block text-[10px] font-semibold text-[var(--ink-muted)]">
              {t("Email address")}
              <input
                type="email"
                dir="ltr"
                value={form.email}
                onChange={(e) => { setForm({ ...form, email: e.target.value }); setEmailHint(null); }}
                onBlur={() => void checkEmail()}
                className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-2.5 py-2 text-xs font-normal text-forest-950"
              />
              {emailHint && <span className="mt-1 block font-normal text-[var(--danger)]">{emailHint}</span>}
            </label>
            <label className="block text-[10px] font-semibold text-[var(--ink-muted)]">
              {t("Phone")}
              <input
                dir="ltr"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-2.5 py-2 text-xs font-normal text-forest-950"
              />
            </label>
            <label className="block text-[10px] font-semibold text-[var(--ink-muted)]">
              {t("Language")}
              <select
                value={form.language}
                onChange={(e) => setForm({ ...form, language: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-2.5 py-2 text-xs font-normal text-forest-950"
              >
                <option value="fr">Français</option>
                <option value="en">English</option>
                <option value="ar">العربية</option>
              </select>
            </label>
            <label className="block text-[10px] font-semibold text-[var(--ink-muted)] sm:col-span-2">
              {t("Role")}
              <select
                value={form.roleKey}
                onChange={(e) => setForm({ ...form, roleKey: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-2.5 py-2 text-xs font-normal text-forest-950"
              >
                <option value="">{t("Choose…")}</option>
                {(roleChoices ?? []).map((r) => (
                  <option key={r.roleKey} value={r.roleKey}>
                    {r.displayName || t(`role.${r.roleKey}` as never)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={creating}
              onClick={() => void creer()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-forest-900 px-3 py-2 text-[11px] font-semibold text-white disabled:opacity-45"
            >
              {creating ? <LoaderCircle size={12} className="animate-spin" /> : <UserPlus size={12} />}
              {t("Create the account")}
            </button>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-[var(--line)] px-3 py-2 text-[11px] font-semibold text-[var(--ink)]"
            >
              {t("Cancel")}
            </button>
          </div>
        </div>
      )}

      {accounts === null ? (
        <p className="mt-4 flex items-center gap-2 text-xs text-[var(--ink-muted)]">
          <LoaderCircle size={14} className="animate-spin" /> {t("Loading")}
        </p>
      ) : visibles.length === 0 ? (
        <p className="mt-4 text-xs text-[var(--ink-muted)]">{t("No account matches this filter.")}</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-start text-xs">
            <thead>
              <tr className="border-b border-[var(--line)] text-[10px] uppercase tracking-wide text-[var(--ink-faint)]">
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
                  <tr key={compte.id} className="border-b border-[var(--line)] last:border-0">
                    <td className="py-2.5">
                      <p className="font-semibold text-forest-950">{compte.name}</p>
                      <p className="text-[10px] text-[var(--ink-faint)]">
                        {compte.email} · {compte.jobTitle ?? t(`role.${compte.role}` as never)}
                      </p>
                    </td>
                    <td className="py-2.5">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase",
                          suspendu ? "bg-[var(--danger)]/8 text-[var(--danger)]" : "bg-[var(--success)]/8 text-[var(--success)]",
                        )}
                      >
                        {suspendu ? <UserX size={11} /> : <UserCheck size={11} />}
                        {suspendu ? t("Suspended") : t("Active")}
                      </span>
                      {compte.suspendedAt && (
                        <p className="mt-1 text-[9px] text-[var(--ink-faint)]">
                          {t("since")} {new Intl.DateTimeFormat(locale, { dateStyle: "short" }).format(new Date(compte.suspendedAt))}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 text-[11px] text-[var(--ink-muted)]">
                      {compte.lastLoginAt
                        ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(compte.lastLoginAt))
                        : t("never")}
                    </td>
                    <td className="py-2.5 text-[11px] text-[var(--ink-muted)]">{compte.activeSessions}</td>
                    <td className="py-2.5">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={busy === compte.id}
                          onClick={() => void act(compte.id, suspendu ? "activate" : "suspend")}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[10px] font-semibold disabled:opacity-45",
                            suspendu ? "bg-[var(--success)]/8 text-[var(--success)] hover:bg-[var(--success)]/12" : "bg-[var(--danger)]/8 text-[var(--danger)] hover:bg-[var(--danger)]/12",
                          )}
                        >
                          {suspendu ? <ShieldCheck size={11} /> : <ShieldOff size={11} />}
                          {suspendu ? t("Reactivate") : t("Suspend")}
                        </button>
                        <button
                          type="button"
                          disabled={busy === compte.id}
                          onClick={() => void act(compte.id, "revoke-sessions")}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] px-2.5 py-1.5 text-[10px] font-semibold text-[var(--ink)] hover:bg-[var(--surface-2)] disabled:opacity-45"
                        >
                          <KeyRound size={11} /> {t("Revoke sessions")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCardFor(compte)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] px-2.5 py-1.5 text-[10px] font-semibold text-[var(--ink)] hover:bg-[var(--surface-2)]"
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
            <p className="text-[11px] font-semibold text-[var(--ink-muted)]">{t("Print the card, then close this preview.")}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => window.print()} className="rounded-lg bg-forest-900 px-3 py-1.5 text-[11px] font-semibold text-white">
                {t("Print")}
              </button>
              <button type="button" onClick={() => setCardFor(null)} className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-[11px] font-semibold text-[var(--ink)]">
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
    <div className="print-area mx-auto w-full max-w-sm rounded-2xl border border-[var(--line-strong)] bg-gradient-to-br from-[var(--paper)] to-[var(--surface-3)] p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[var(--accent)]">
            {school === "otrojah" ? "أترجة · Otrojah" : "أهل القرآن · Ahl Al-Quran"}
          </p>
          <p className="mt-1 font-display text-lg text-forest-950">{account.name}</p>
          <p className="text-[11px] text-[var(--ink-muted)]">{account.jobTitle ?? t(`role.${account.role}` as never)}</p>
        </div>
        <BadgeCheck size={26} className="text-[var(--success)]" aria-hidden />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-[var(--line)] pt-3 text-[10px]">
        <div>
          <dt className="text-[var(--ink-faint)]">{t("Account number")}</dt>
          <dd className="font-semibold text-forest-950" dir="ltr">#{String(account.id).padStart(5, "0")}</dd>
        </div>
        <div>
          <dt className="text-[var(--ink-faint)]">{t("School year")}</dt>
          <dd className="font-semibold text-forest-950">{annee}–{annee + 1}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-[var(--ink-faint)]">{t("Card issued")}</dt>
          <dd className="text-[var(--ink)]">{new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date())}</dd>
        </div>
      </dl>
      <p className="mt-3 border-t border-[var(--line)] pt-2 text-[9px] leading-4 text-[var(--ink-faint)]">
        {t("This card carries no password and no code: it identifies, it does not open.")}
      </p>
    </div>
  );
}
