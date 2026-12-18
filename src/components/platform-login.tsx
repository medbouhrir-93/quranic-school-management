"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useI18n } from "@/i18n/provider";

/**
 * V5-6.77 — L'écran de connexion était écrit en français, en dur : un visiteur
 * arabophone ou anglophone arrivait sur une page qu'il ne pouvait pas lire.
 * Les textes passent par le dictionnaire commun ; l'écran, lui, ne change pas.
 */
export function PlatformLogin() {
  const router = useRouter();
  const { t } = useI18n();
  const [email,setEmail] = useState(""); const [password,setPassword] = useState("");
  const [error,setError] = useState(""); const [loading,setLoading] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setLoading(true); setError("");
    try {
      const res = await fetch("/api/platform/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password})});
      const result = await res.json();
      if (!res.ok) {setError(result.error || t("Could not connect. Please try again.")); return;}
      // V1 comptes — le serveur dit où aller : `/changer-mot-de-passe` quand une
      // clé temporaire doit être remplacée, `/portal` sinon.
      router.push(typeof result.redirect === "string" ? result.redirect : "/portal");
      router.refresh();
    } catch {setError(t("Could not connect. Please try again."));} finally {setLoading(false);}
  }
  return <main className="min-h-screen bg-[#f7f5ef] px-5 py-20 text-[#173c2e]">
    <form onSubmit={submit} className="mx-auto max-w-md rounded-2xl border border-[#d7dcd4] bg-white p-8 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-widest">Quranic School Management</p>
      <h1 className="mt-4 text-3xl font-bold">{t("Login portal")}</h1>
      <p className="mt-2 text-sm text-[#52655b]">Otrojah · Ahl Al-Quran</p>
      <label className="mt-8 block text-sm font-semibold" htmlFor="email">{t("auth.email")}</label>
      <input id="email" type="email" required autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} className="mt-2 w-full rounded-lg border p-3" />
      <label className="mt-5 block text-sm font-semibold" htmlFor="password">{t("auth.password")}</label>
      <input id="password" type="password" required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-2 w-full rounded-lg border p-3" />
      {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
      <button disabled={loading} className="mt-7 w-full rounded-lg bg-[#173c2e] p-3 font-semibold text-white disabled:opacity-50">{loading ? t("Signing in…") : t("Sign in")}</button>
      <p className="mt-5 text-xs text-[#52655b]">{t("Transition version: existing accounts stay separate until identities are verified and migrated.")}</p>
    </form></main>;
}
