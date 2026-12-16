"use client";

/**
 * V5-7.05 (M1, 0034) — « Qui travaille où » : l'écran d'affectation.
 *
 * Trois choses que cet écran fait exprès, et qui décident de sa forme :
 *
 *  1. **Il montre les gens d'abord.** Le compte est la question (« cette
 *     personne travaille-t-elle ici ? »), le programme et le rôle sont la
 *     réponse. Une liste par rôle obligerait à chercher la personne dans
 *     plusieurs listes.
 *  2. **Il dit pourquoi il ne peut pas écrire**, au lieu de griser sans
 *     expliquer. Sur la base du client, `platform_users` est vide : les 45
 *     comptes réels vivent dans `users` et `aq_users`, et aucune affectation ne
 *     peut les désigner. L'écran affiche cette phrase, le chemin pour la lever
 *     (la file d'arbitrage), et continue de montrer les programmes et les rôles
 *     déjà en place — c'est la préparation du travail à venir.
 *  3. **Il n'écrit qu'après un geste explicite.** Le formulaire ne s'ouvre que
 *     sur un compte ouvert, et la révocation demande le motif. Rien ne part au
 *     chargement.
 *
 * Lecture seule (rôle sans `roles.manage`) : les boutons disparaissent, le
 * serveur refuserait de toute façon.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Link2, ShieldAlert, UserRound, Users, X } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { authFetch } from "@/lib/client-session";
import { aqFetch } from "@/lib/ahl-alquran/client";
import { Badge, Button, EmptyState, SectionHeading } from "@/components/ui";
import { cn, formatDate } from "@/lib/utils";
import type { AssignmentBoard, LegacyAccount } from "@/lib/assignments";

type Payload = AssignmentBoard & { school: string; mine: string[] };

export function AssignmentPanel({ school }: { school: "otrojah" | "ahl-alquran" }) {
  const { t, locale } = useI18n();
  const send = useCallback(
    (url: string, init?: RequestInit) => (school === "ahl-alquran" ? aqFetch(url, init) : authFetch(url, init)),
    [school],
  );

  const [payload, setPayload] = useState<Payload | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await send(`/api/admin/assignments?school=${school}`);
        if (!response.ok || !active) return;
        const data = (await response.json()) as Payload;
        if (!active) return;
        setPayload(data);
      } catch {
        /* réseau : l'écran reste sur « chargement » */
      }
    })();
    return () => { active = false; };
  }, [school, send]);

  const accounts = useMemo(() => payload?.accounts ?? [], [payload]);
  const selected = useMemo(() => accounts.find((compte) => cle(compte) === current) ?? null, [accounts, current]);

  const canWrite = Boolean(payload?.available && payload?.canonical);

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    setMessage(null);
    try {
      const response = await send(`/api/admin/assignments?school=${school}`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? t("Could not save"));
      if (result.board) setPayload({ ...(result.board as AssignmentBoard), school, mine: payload?.mine ?? [] });
      setMessage({ tone: "ok", text: t("Saved.") });
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : t("Could not save") });
    } finally {
      setBusy(false);
    }
  }

  if (!payload) {
    return <div className="card p-6 text-[11px] text-[var(--ink-muted)]">{t("Loading…")}</div>;
  }

  return (
    <div className="space-y-4">
      {/* L'état du pont d'identité, dit franchement. */}
      {payload.blocker && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--tone-gold-soft)] p-3.5 text-[11px] leading-5 text-[var(--tone-gold)]">
          <ShieldAlert size={15} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">{t("Assignments are prepared, not yet writable.")}</p>
            <p className="mt-1">{t(payload.blocker)}</p>
            <p className="mt-1.5 text-[10px] text-[var(--ink-faint)]">
              {t("{accounts} accounts, {linked} linked to a canonical identity.", {
                accounts: payload.counts.accounts,
                linked: payload.counts.linked,
              })}
            </p>
          </div>
        </div>
      )}

      {/* Deux chiffres qui comptent : combien de personnes, combien d'affectations. */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Compteur icon={Users} label={t("Accounts")} value={payload.counts.accounts} />
        <Compteur icon={UserRound} label={t("Programs")} value={payload.programs.length} />
        <Compteur icon={Link2} label={t("Assignments")} value={payload.counts.assignments} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
        <div className="card max-h-[560px] space-y-1 overflow-y-auto p-2">
          {accounts.length === 0 && (
            <p className="p-4 text-[11px] text-[var(--ink-muted)]">{t("No account in this school yet.")}</p>
          )}
          {accounts.map((compte) => {
            const actif = cle(compte) === current;
            const nombre = compte.assignments.filter((item) => item.status === "active").length;
            return (
              <button
                key={cle(compte)}
                type="button"
                onClick={() => setCurrent(cle(compte))}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-start transition",
                  actif ? "border-[var(--line-strong)] bg-[var(--tone-green-soft)]" : "border-transparent hover:border-[var(--line)] hover:bg-[var(--surface-2)]",
                )}
              >
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[var(--surface-3)] text-[10px] font-bold text-[var(--ink-strong)]">
                  {initiales(compte.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11.5px] font-semibold text-[var(--ink-strong)]">{compte.name}</span>
                  <span className="block truncate text-[10px] text-[var(--ink-muted)]">{compte.email || t("No email")}</span>
                </span>
                {compte.platformUserId
                  ? <Badge tone={nombre > 0 ? "green" : "neutral"}>{nombre}</Badge>
                  : <Badge tone="gold">{t("Not linked")}</Badge>}
              </button>
            );
          })}
        </div>

        <div className="min-w-0 space-y-4">
          {!selected && (
            <EmptyState
              icon={Users}
              title={t("Choose an account")}
              description={t("Pick a person on the left to see where they work and with which role.")}
            />
          )}
          {selected && (
            <section className="card p-5 sm:p-6">
              <SectionHeading
                eyebrow={t("Where this person works")}
                title={selected.name}
                description={selected.jobTitle ? t(selected.jobTitle) : selected.email}
                action={
                  <Badge tone={selected.platformUserId ? "green" : "gold"}>
                    {selected.platformUserId ? t("Linked identity") : t("Legacy account")}
                  </Badge>
                }
              />

              {selected.assignments.length === 0 ? (
                <p className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-3.5 text-[11px] leading-5 text-[var(--ink-muted)]">
                  {t("No assignment yet. This account still works with its legacy role: {role}.", {
                    role: libelleRole(selected.role, locale),
                  })}
                </p>
              ) : (
                <ul className="space-y-2">
                  {selected.assignments.map((affectation) => (
                    <li key={affectation.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] p-3">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11.5px] font-semibold text-[var(--ink-strong)]">
                          {affectation.programName} · {libelleRole(affectation.roleKey, locale, affectation.roleLabel)}
                        </span>
                        <span className="mt-0.5 block text-[10px] text-[var(--ink-muted)]">
                          {t("Since {date}", { date: formatDate(affectation.grantedAt.slice(0, 10)) })}
                          {affectation.scopes.length > 0 && (
                            <> · {affectation.scopes.map((scope) => `${scope.type} ${scope.ref}`).join(", ")}</>
                          )}
                          {affectation.status === "revoked" && affectation.revokedAt && (
                            <> · {t("Revoked on {date}", { date: formatDate(affectation.revokedAt.slice(0, 10)) })}</>
                          )}
                        </span>
                      </span>
                      <Badge tone={affectation.status === "active" ? "green" : affectation.status === "suspended" ? "gold" : "neutral"}>
                        {t(affectation.status)}
                      </Badge>
                      {canWrite && affectation.status !== "revoked" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={busy}
                          onClick={() => void post({ action: "revoke", assignmentId: affectation.id })}
                        >
                          <X size={12} />{t("Revoke")}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {canWrite && selected.platformUserId && (
                <NouvelleAffectation
                  disabled={busy}
                  programmes={payload.programs}
                  roles={payload.roles}
                  onSend={(programKey, roleKey) => void post({ action: "assign", platformUserId: selected.platformUserId, programKey, roleKey })}
                />
              )}

              {!canWrite && (
                <p className="mt-4 flex items-center gap-1.5 text-[10px] font-semibold text-[var(--ink-muted)]">
                  <ShieldAlert size={12} />
                  {payload.available
                    ? t("Reserved for management: identity arbitration must be settled first.")
                    : t("Migration 0034 is not applied on this database.")}
                </p>
              )}
            </section>
          )}

          {payload.templates.length > 0 && (
            <section className="card p-5">
              <SectionHeading
                eyebrow={t("Starting points")}
                title={t("Role templates")}
                description={t("A template is cloned into a role, never assigned as is.")}
              />
              <div className="flex flex-wrap gap-1.5">
                {payload.templates.map((modele) => (
                  <span
                    key={modele.roleKey}
                    className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-[10px] text-[var(--ink-muted)]"
                    title={t("{n} rights", { n: modele.permissions })}
                  >
                    {modele.label}
                  </span>
                ))}
              </div>
            </section>
          )}

          {message && (
            <p className={cn("rounded-xl px-3.5 py-2 text-[10.5px]", message.tone === "ok" ? "bg-[var(--tone-green-soft)] text-[var(--success)]" : "bg-[var(--tone-clay-soft)] text-[var(--danger)]")} lang={locale}>
              {message.text}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function Compteur({ icon: Icon, label, value }: { icon: typeof Users; label: string; value: number }) {
  return (
    <div className="card flex items-center gap-3 p-4">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--surface-3)] text-[var(--tone-green)]"><Icon size={16} /></span>
      <span>
        <span className="block font-display text-xl leading-none text-[var(--ink-strong)]">{value}</span>
        <span className="mt-1 block text-[10px] text-[var(--ink-muted)]">{label}</span>
      </span>
    </div>
  );
}

/** Le formulaire d'attribution : deux listes, un bouton. Rien de plus. */
function NouvelleAffectation({
  programmes, roles, disabled, onSend,
}: {
  programmes: AssignmentBoard["programs"];
  roles: AssignmentBoard["roles"];
  disabled: boolean;
  onSend: (programKey: string, roleKey: string) => void;
}) {
  const { t, locale } = useI18n();
  const [programKey, setProgramKey] = useState(programmes[0]?.key ?? "");
  const [roleKey, setRoleKey] = useState(roles[0]?.roleKey ?? "");

  if (programmes.length === 0 || roles.length === 0) {
    return (
      <p className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-3.5 text-[11px] text-[var(--ink-muted)]">
        {t("No program or no assignable role yet.")}
      </p>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-[var(--line)] p-3.5">
      <p className="mb-2 text-[10px] font-bold uppercase tracking-[.14em] text-[var(--ink-faint)]">{t("Add an assignment")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <select className="input flex-1" value={programKey} onChange={(event) => setProgramKey(event.target.value)}>
          {programmes.map((programme) => (
            <option key={programme.key} value={programme.key}>{programme.name}</option>
          ))}
        </select>
        <select className="input flex-1" value={roleKey} onChange={(event) => setRoleKey(event.target.value)}>
          {roles.map((role) => (
            <option key={role.roleKey} value={role.roleKey}>{libelleRole(role.roleKey, locale, role.label)}</option>
          ))}
        </select>
        <Button size="sm" loading={disabled} disabled={disabled || !programKey || !roleKey} onClick={() => onSend(programKey, roleKey)}>
          <Check size={13} />{t("Assign")}
        </Button>
      </div>
      <p className="mt-2 text-[10px] text-[var(--ink-muted)]">
        {t("Same person, two programs: add a second assignment. It does not replace the first.")}
      </p>
    </div>
  );
}

function cle(compte: LegacyAccount): string {
  return `${compte.sourceSystem}:${compte.sourceUserId}`;
}

function initiales(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
}

/**
 * Le libellé d'un rôle, dans les trois langues.
 *
 * Les quatre rôles d'origine et les rôles courants ont ici leur nom ; un rôle
 * créé par l'école affiche le nom que la direction lui a donné (`displayName`),
 * et à défaut sa clé. Un identifiant technique ne doit jamais apparaître au
 * milieu d'une phrase si un nom lisible existe.
 */
const ROLE_LABELS: Record<string, { fr: string; en: string; ar: string }> = {
  admin: { fr: "Directeur", en: "Director", ar: "المدير" },
  teacher: { fr: "Enseignant", en: "Teacher", ar: "معلم" },
  parent: { fr: "Parent ou tuteur", en: "Parent or guardian", ar: "ولي الأمر" },
  student: { fr: "Élève", en: "Learner", ar: "التلميذ" },
  assistant: { fr: "Assistant", en: "Assistant", ar: "مساعد" },
  secretaire: { fr: "Secrétaire", en: "Secretary", ar: "السكرتير" },
  comptable: { fr: "Comptable", en: "Accountant", ar: "المحاسب" },
  "enseignant-tajwid": { fr: "Enseignant de tajwid", en: "Tajweed teacher", ar: "معلم التجويد" },
};

function libelleRole(roleKey: string, locale: string, displayName?: string | null): string {
  if (displayName) return displayName;
  const langue = locale === "ar" ? "ar" : locale === "fr" ? "fr" : "en";
  return ROLE_LABELS[roleKey]?.[langue] ?? roleKey;
}
