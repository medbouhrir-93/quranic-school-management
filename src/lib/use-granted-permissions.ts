"use client";

/**
 * V5-6.68 — « Qu'est-ce que ce compte a le droit de faire ? », côté écran.
 *
 * Le tableau de bord et le tableau de bord d'Ahl Al-Quran lisaient déjà leurs
 * droits sur `GET /api/admin/roles`. La gestion de l'école en a besoin aussi :
 * les sections « Élèves » et « Outils pédagogiques » n'ont pas la même clé
 * (`students.view`, `teaching.manage`), et une école qui retire l'une ne doit pas
 * laisser la section en place.
 *
 * Tant que la réponse n'est pas arrivée (`granted === null`), la fonction répond
 * avec les **défauts du rôle** — exactement la carte d'avant ce lot. L'écran ne
 * clignote donc pas, et une base sans la migration 0023 se comporte comme avant.
 */

import { useEffect, useState } from "react";
import { authFetch } from "@/lib/client-session";
import { permissionsFor } from "@/lib/permissions";

export function useGrantedPermissions(role: string, school: "otrojah" | "ahl-alquran" = "otrojah") {
  const [granted, setGranted] = useState<string[] | null>(null);

  useEffect(() => {
    let alive = true;
    authFetch(`/api/admin/roles${school === "ahl-alquran" ? "?school=ahl-alquran" : ""}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => { if (alive && Array.isArray(payload?.mine)) setGranted(payload.mine as string[]); })
      .catch(() => { /* hors ligne : les défauts du rôle restent en place */ });
    return () => { alive = false; };
  }, [role, school]);

  return {
    granted,
    setGranted,
    /** Vrai si le rôle (ou le rôle tel que la base le donne) détient ce droit. */
    allows: (key: string) => (granted ?? permissionsFor(role, null)).includes(key),
  };
}
