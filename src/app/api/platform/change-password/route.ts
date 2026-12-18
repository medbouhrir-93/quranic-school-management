import { getPlatformIdentity, currentTokenHash } from "@/lib/platform/session";
import { changeAccountPassword } from "@/lib/identity-store";
import { noteFailure, noteSuccess, peek } from "@/lib/auth/login-throttle";

export const dynamic = "force-dynamic";

/**
 * V1 comptes — « choisissez votre clé ».
 *
 * Le même geste pour le premier passage (clé temporaire imposée par l'admin)
 * et pour un changement volontaire : vérifier l'ancien secret, enregistrer le
 * nouveau sur **les deux comptes** (`platform_users` porte la connexion,
 * `users` décrit l'école), puis faire tomber les sessions qui traînent ailleurs.
 *
 * Le décompte des tentatives emprunte celui de la connexion : cinq essais
 * manqués valent quinze minutes de pause, que la porte soit la connexion ou
 * la serrure.
 */
export async function POST(request: Request) {
  const identity = await getPlatformIdentity();
  if (!identity) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const verdict = peek(identity.email);
  if (!verdict.allowed) {
    return Response.json(
      { error: `Too many attempts. Try again in ${Math.ceil(verdict.retryAfterSec / 60)} minute(s).`, retryAfterSec: verdict.retryAfterSec },
      { status: 429, headers: { "Retry-After": String(verdict.retryAfterSec) } },
    );
  }

  const body = (await request.json().catch(() => ({}))) as { currentPassword?: string; newPassword?: string };
  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
  if (!currentPassword || !newPassword) {
    return Response.json({ error: "Both passwords are required." }, { status: 400 });
  }

  const keep = await currentTokenHash();
  const result = await changeAccountPassword({
    platformUserId: identity.id,
    currentPassword,
    newPassword,
    keepTokenHash: keep,
  });
  if (!result.ok) {
    if (result.reason === "wrongPassword") noteFailure(identity.email);
    return Response.json({ error: result.error, reason: result.reason }, { status: result.status });
  }
  noteSuccess(identity.email);
  return Response.json({ ok: true, revokedSessions: result.revokedSessions, redirect: "/portal" });
}
