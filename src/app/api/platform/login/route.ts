import { pool } from "@/db";
import { verifySchoolPassword } from "@/lib/school-auth-common";
import { createPlatformSession } from "@/lib/platform/session";
import { noteFailure, noteSuccess, peek } from "@/lib/auth/login-throttle";

export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { email?: string; password?: string };
    const email = body.email?.trim().toLowerCase();
    if (!email || !body.password) return Response.json({ error: "Email et mot de passe requis." }, { status: 400 });

    // V5-6.74 — Cinq échecs valent quinze minutes de pause, par adresse.
    // Le refus est dit, avec le temps restant : un utilisateur qui a oublié son
    // mot de passe doit comprendre qu'il est en pause, pas croire à une panne.
    const verdict = peek(email);
    if (!verdict.allowed) {
      return Response.json(
        { error: `Trop de tentatives. Réessayez dans ${Math.ceil(verdict.retryAfterSec / 60)} minute(s).`, retryAfterSec: verdict.retryAfterSec },
        { status: 429, headers: { "Retry-After": String(verdict.retryAfterSec) } },
      );
    }

    const found = await pool.query<{ id: string; password_hash: string }>(
      "SELECT id::text, password_hash FROM platform_users WHERE lower(email)=$1 AND status='active' LIMIT 1", [email]);
    const user = found.rows[0];
    if (!user || !verifySchoolPassword(body.password, user.password_hash)) {
      const reste = noteFailure(email);
      return Response.json(
        { error: "Identifiants invalides.", remaining: reste.allowed ? reste.remaining : 0 },
        { status: 401 },
      );
    }
    await createPlatformSession(user.id);
    noteSuccess(email);
    // Trace d'entrée, si la colonne existe dans cette installation : une
    // installation plus ancienne ne doit pas voir sa connexion échouer pour ça.
    await pool.query("UPDATE platform_users SET last_login_at = now() WHERE id = $1", [user.id]).catch(() => undefined);
    // V1 comptes — une clé temporaire impose son remplacement avant tout le reste.
    // La lecture tolère une base sans migration 0035 : la connexion reste ouverte.
    const flag = await pool.query<{ must: boolean | null }>(
      `select u.must_change_password as must
         from migration_identity_map m
         join users u on u.id = m.source_user_id
        where m.platform_user_id = $1 and m.source_system = 'otrojah'
        limit 1`,
      [user.id],
    ).catch(() => null);
    const mustChangePassword = flag?.rows[0]?.must === true;
    return Response.json({ ok: true, mustChangePassword, redirect: mustChangePassword ? "/changer-mot-de-passe" : "/portal" });
  } catch (error) {
    console.error("Platform login failed", error);
    return Response.json({ error: "Connexion indisponible." }, { status: 500 });
  }
}
