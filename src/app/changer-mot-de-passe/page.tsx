"use client";

import { useState, type FormEvent } from "react";
import { useI18n } from "@/i18n/provider";

/**
 * V1 comptes — « choisissez votre clé ».
 *
 * Le premier passage d'un compte créé par l'admin : le mot de passe temporaire
 * ouvre cette page, et rien d'autre — `getCurrentUser` reste fermé tant que la
 * clé n'a pas tourné. L'API vérifie l'ancien secret, enregistre le nouveau sur
 * les deux comptes, puis **ferme toutes les autres sessions** : une clé qui
 * tourne emporte les portes derrière elle.
 */
export default function ChangerMotDePassePage() {
  const { t } = useI18n();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!current || !next) {
      setError(t("Both passwords are required."));
      return;
    }
    if (next !== confirm) {
      setError(t("The two passwords do not match."));
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/platform/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          result.reason === "wrongPassword"
            ? t("The current password is incorrect.")
            : result.reason === "weakPassword"
              ? t("The new password must be at least 12 characters.")
              : result.error === "Unauthorized"
                ? t("Your session has expired. Sign in again.")
                : result.error || t("The change could not be applied."),
        );
        return;
      }
      // Navigation pleine : le rafraîchissement du routeur est réservé à la
      // connexion et à la déconnexion — ici, la destination recharge tout.
      window.location.assign(typeof result.redirect === "string" ? result.redirect : "/portal");
    } catch {
      setError(t("The change could not be applied."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[var(--paper)] px-5 py-20 text-[var(--ink-strong)]">
      <form onSubmit={submit} className="mx-auto max-w-md rounded-2xl border border-[var(--line-strong)] bg-white p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-widest">Quranic School Management</p>
        <h1 className="mt-4 text-3xl font-bold">{t("Choose your new password")}</h1>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">
          {t("Your account was created with a temporary password. Replace it to continue.")}
        </p>

        <label className="mt-8 block text-sm font-semibold" htmlFor="current">
          {t("Current password")}
        </label>
        <input
          id="current"
          type="password"
          required
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          className="mt-2 w-full rounded-lg border p-3"
        />

        <label className="mt-5 block text-sm font-semibold" htmlFor="next">
          {t("New password")}
        </label>
        <input
          id="next"
          type="password"
          required
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          className="mt-2 w-full rounded-lg border p-3"
        />
        <p className="mt-1 text-xs text-[var(--ink-muted)]">{t("At least 12 characters.")}</p>

        <label className="mt-5 block text-sm font-semibold" htmlFor="confirm">
          {t("Confirm the new password")}
        </label>
        <input
          id="confirm"
          type="password"
          required
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className="mt-2 w-full rounded-lg border p-3"
        />

        {error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}
        <button
          disabled={loading}
          className="mt-7 w-full rounded-lg bg-[var(--ink-strong)] p-3 font-semibold text-white disabled:opacity-50"
        >
          {loading ? t("Loading") : t("Change the password")}
        </button>
      </form>
    </main>
  );
}
