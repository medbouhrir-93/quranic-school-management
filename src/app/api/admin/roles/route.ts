import { getCurrentUser } from "@/lib/auth";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import { hasPermission } from "@/lib/permissions";
import { requestOriginAllowed } from "@/lib/request-origin";
import {
  effectivePermissions, listRoles, resetRole, rolesAvailable, saveRolePermissions,
} from "@/lib/roles";
import type { School } from "@/lib/school-access";

export const dynamic = "force-dynamic";

/**
 * V5-6.65 — Les rôles de l'école.
 *
 * `GET`  : chaque utilisateur reçoit **ses** droits (`mine`) — c'est ce qui décide
 *          de ce qu'il voit dans le menu. Seul qui peut gérer les rôles reçoit la
 *          liste complète.
 * `PATCH`: enregistre les droits d'un rôle (`permissions`) ou le remet aux défauts
 *          (`reset: true`). Réservé à qui détient `roles.manage`, journalisé.
 *
 * La route ne fait aucune règle métier : elle identifie, vérifie, et délègue à
 * `lib/roles.ts`. Une règle écrite deux fois finit toujours par diverger.
 */

function schoolOf(request: Request): School | null {
  const value = new URL(request.url).searchParams.get("school");
  if (value === "ahl-alquran") return "ahl-alquran";
  if (value === "otrojah" || value === null) return "otrojah";
  return null;
}

async function identity(school: School) {
  if (school === "ahl-alquran") {
    const user = await getAqUser();
    return user ? { userId: user.id, role: user.role } : null;
  }
  const user = await getCurrentUser();
  return user ? { userId: user.id, role: String(user.role) } : null;
}

export async function GET(request: Request) {
  const school = schoolOf(request);
  if (!school) return Response.json({ error: "Invalid school" }, { status: 400 });
  const who = await identity(school);
  if (!who) return Response.json({ error: "Forbidden" }, { status: 403 });

  const available = await rolesAvailable();
  const mine = await effectivePermissions(school, who.role);
  const payload: Record<string, unknown> = { school, available, role: who.role, mine };
  if (hasPermission(mine, "roles.manage")) payload.roles = await listRoles(school);
  return Response.json(payload, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request) {
  const school = schoolOf(request);
  if (!school) return Response.json({ error: "Invalid school" }, { status: 400 });
  const who = await identity(school);
  if (!who) return Response.json({ error: "Forbidden" }, { status: 403 });

  if (!requestOriginAllowed(request)) {
    return Response.json({ error: "Cross-origin request denied" }, { status: 403 });
  }
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return Response.json({ error: "JSON required" }, { status: 415 });
  }

  const mine = await effectivePermissions(school, who.role);
  if (!hasPermission(mine, "roles.manage")) return Response.json({ error: "Forbidden" }, { status: 403 });

  let body: { roleKey?: unknown; permissions?: unknown; reset?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const roleKey = typeof body.roleKey === "string" ? body.roleKey.trim() : "";
  if (!roleKey) return Response.json({ error: "roleKey required" }, { status: 400 });

  const actor = { userId: who.userId, role: who.role };
  const result = body.reset === true
    ? await resetRole(school, roleKey, actor)
    : await saveRolePermissions(school, roleKey, body.permissions, actor);

  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({
    role: result.role,
    added: result.added,
    removed: result.removed,
    // Le client met à jour son propre menu si l'administrateur vient de changer
    // les droits de son propre rôle — sans rechargement de page.
    mine: await effectivePermissions(school, who.role),
  });
}
