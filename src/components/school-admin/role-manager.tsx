"use client";

/**
 * V5-6.66 — L'écran des rôles.
 *
 * Une liste de rôles à gauche (le modèle `SectionNav` du 6.48 : titre, une ligne,
 * deux chiffres), le détail à droite : les quinze droits, groupés par question.
 * Un seul rôle ouvert à la fois — comme partout ailleurs dans la plateforme.
 *
 * Trois choses que l'écran fait exprès :
 *
 *  - il **n'enregistre rien tant qu'on ne le demande pas** : cocher est une
 *    intention, pas une décision ;
 *  - il **dit d'où viennent les droits** : « défauts de la plateforme » ou
 *    « personnalisé le … », parce qu'une matrice sans provenance ne s'explique pas ;
 *  - il **refuse de désarmer l'administration** : le rôle administrateur garde
 *    toujours `roles.manage`, et l'écran le dit avant que le serveur ne le refuse.
 *
 * En lecture seule (enseignant), les cases sont désactivées et la ligne
 * « réservé à la direction » remplace le bouton — le serveur, lui, refuse de
 * toute façon : c'est lui qui décide, pas l'écran.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Lock, RotateCcw, Save, ShieldCheck } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { authFetch } from "@/lib/client-session";
import { aqFetch } from "@/lib/ahl-alquran/client";
import { Badge, Button, EmptyState, SectionHeading } from "@/components/ui";
import { SectionNav } from "@/components/ui/section-nav";
import { mergeMetrics } from "@/lib/section-nav";
import { permissionGroups, roleLabelKey } from "@/lib/permissions";
import { cn, formatDate } from "@/lib/utils";

type RoleRecord = { roleKey: string; configured: boolean; permissions: string[]; isDefault: boolean; updatedAt: string | null };
type Payload = { available: boolean; role: string; mine: string[]; roles?: RoleRecord[] };

export function RoleManager({ school, readOnly = false, onPermissions }: {
  school: "otrojah" | "ahl-alquran";
  /** Lecture seule : un enseignant voit la matrice, il ne la change pas. */
  readOnly?: boolean;
  /** Prévient le tableau de bord quand ses propres droits changent. */
  onPermissions?: (mine: string[]) => void;
}) {
  const { t, locale } = useI18n();
  const [payload, setPayload] = useState<Payload | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [draft, setDraft] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const send = useCallback((url: string, init?: RequestInit) => (school === "ahl-alquran" ? aqFetch(url, init) : authFetch(url, init)), [school]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await send(`/api/admin/roles?school=${school}`);
        if (!response.ok || !active) return;
        const data = (await response.json()) as Payload;
        if (!active) return;
        setPayload(data);
        setCurrent(data.roles?.[0]?.roleKey ?? null);
        setDraft(data.roles?.[0]?.permissions ?? null);
      } catch { /* réseau : l'écran reste sur « chargement » */ }
    })();
    return () => { active = false; };
  }, [school, send]);

  const roles = payload?.roles ?? [];
  const role = roles.find((row) => row.roleKey === current) ?? null;
  const groups = useMemo(() => permissionGroups(), []);
  const dirty = Boolean(role && draft && [...draft].sort().join() !== [...role.permissions].sort().join());

  function select(roleKey: string) {
    const next = roles.find((row) => row.roleKey === roleKey) ?? null;
    setCurrent(roleKey);
    setDraft(next?.permissions ?? null);
    setMessage(null);
  }

  function toggle(key: string) {
    if (readOnly || !role) return;
    setDraft((previous) => {
      const set = new Set(previous ?? []);
      if (set.has(key)) set.delete(key); else set.add(key);
      return [...set];
    });
  }

  async function save(reset = false) {
    if (!role) return;
    setSaving(true);
    setMessage(null);
    try {
      const response = await send(`/api/admin/roles?school=${school}`, {
        method: "PATCH",
        body: JSON.stringify(reset ? { roleKey: role.roleKey, reset: true } : { roleKey: role.roleKey, permissions: draft ?? [] }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Save failed");
      const saved = result.role as RoleRecord;
      setPayload((previous) => previous ? {
        ...previous,
        roles: previous.roles?.map((row) => (row.roleKey === saved.roleKey ? saved : row)),
        mine: result.mine ?? previous.mine,
      } : previous);
      setDraft(saved.permissions);
      if (Array.isArray(result.mine)) onPermissions?.(result.mine);
      setMessage({ tone: "ok", text: t("Saved. The new rights apply on the next screen change.") });
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : t("Could not save") });
    } finally {
      setSaving(false);
    }
  }

  if (payload && payload.roles === undefined) {
    return <EmptyState icon={Lock} title={t("Reserved for management")} description={t("Managing roles changes who can see or do what. Ask the school director.")} />;
  }

  const items = roles.map((row) => ({
    id: row.roleKey,
    label: t(roleLabelKey(row.roleKey)),
    count: row.permissions.length,
    hint: row.isDefault ? t("Platform defaults") : t("Customised by the school"),
    metrics: mergeMetrics(
      [t("{n} of {total} rights", { n: row.permissions.length, total: groups.reduce((sum, group) => sum + group.items.length, 0) })],
      [row.updatedAt ? t("Updated {date}", { date: formatDate(row.updatedAt.slice(0, 10)) }) : t("Never changed")],
    ),
  }));

  return (
    <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
      <SectionNav items={items} value={current ?? ""} onChange={select} label={t("Roles")} />
      <div className="min-w-0 space-y-4">
        {!payload && <div className="card p-6 text-[11px] text-[#879189]">{t("Loading…")}</div>}
        {payload && !payload.available && (
          <p className="rounded-xl border border-[#eadfca] bg-[#fbf6e9] p-3.5 text-[11px] leading-5 text-[#806d4c]">
            {t("Migration 0023 is not applied: roles follow the platform defaults. Run the installer, then reload.")}
          </p>
        )}
        {payload?.available && role && (
          <section className="card p-5 sm:p-6">
            <SectionHeading
              eyebrow={t("Roles and permissions")}
              title={t(roleLabelKey(role.roleKey))}
              description={role.isDefault
                ? t("This role still follows the platform defaults. Change a box to take over.")
                : t("This role is customised for your school.")}
              action={<Badge tone={role.isDefault ? "gold" : "green"}>{role.isDefault ? t("Defaults") : t("Custom")}</Badge>}
            />

            <div className="space-y-5">
              {groups.map((group) => (
                <div key={group.group}>
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-[.14em] text-[#9aa29b]">{t(`group.${group.group}`)}</p>
                  <div className="space-y-1.5">
                    {group.items.map((permission) => {
                      const checked = (draft ?? []).includes(permission.key);
                      const locked = readOnly || (role.roleKey === "admin" && permission.key === "roles.manage");
                      return (
                        <button
                          key={permission.key}
                          type="button"
                          role="switch"
                          aria-checked={checked}
                          disabled={locked}
                          onClick={() => toggle(permission.key)}
                          className={cn(
                            "flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-start transition",
                            checked ? "border-[#bcd2bd] bg-[#f0f6ec]" : "border-[#e6eae2] bg-white hover:border-[#c8d4c6]",
                            locked && "cursor-default opacity-80",
                          )}
                        >
                          <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-md border text-[10px] font-bold", checked ? "border-forest-700 bg-forest-700 text-white" : "border-[#cfd8cd] bg-white text-transparent")}>✓</span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[11.5px] font-semibold text-forest-950">{t(permission.label)}</span>
                            <span className="mt-0.5 block text-[10px] text-[#879189]">{t(permission.hint)}</span>
                          </span>
                          {locked && <Lock size={12} className="shrink-0 text-[#a2aba3]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#edf0ea] pt-4">
              <p className="text-[10px] leading-4 text-[#879189]">
                {t("{n} of {total} rights granted to this role.", { n: (draft ?? []).length, total: groups.reduce((sum, group) => sum + group.items.length, 0) })}
                {role.roleKey === "admin" && <> · {t("The administrator role always keeps “manage roles”.")}</>}
              </p>
              {readOnly ? (
                <span className="flex items-center gap-1.5 text-[10px] font-semibold text-[#879189]"><ShieldCheck size={13} />{t("Reserved for management")}</span>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="ghost" onClick={() => void save(true)} disabled={saving}><RotateCcw size={13} />{t("Restore defaults")}</Button>
                  <Button size="sm" onClick={() => void save(false)} loading={saving} disabled={!dirty}><Save size={13} />{t("Save this role")}</Button>
                </div>
              )}
            </div>
            {message && (
              <p className={cn("mt-3 rounded-xl px-3.5 py-2 text-[10.5px]", message.tone === "ok" ? "bg-[#eef5ea] text-[#2d6148]" : "bg-[#fbeceb] text-[#a6483a]")} lang={locale}>{message.text}</p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
