import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AqDashboard } from "@/components/ahl-alquran/aq-dashboard";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import { getAqData } from "@/lib/ahl-alquran/data";
import { ensureAqSeeded } from "@/lib/ahl-alquran/seed";
import { resoudreLangue } from "@/lib/display-language";
import { LOCALE_COOKIE } from "@/i18n/locales";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "أهل القرآن · Ahl Al-Quran",
  description: "نظام مبسّط لإدارة الحلقات القرآنية للكبار — Simple Adult Halaqa Management System.",
};

export default async function AhlAlQuranPage() {
  await ensureAqSeeded();
  // V5-6.25 : l'ancien `?session=` n'était plus lu pour s'authentifier (les
  // cookies font foi). Le paramètre est donc retiré, pas seulement ignoré.
  const user = await getAqUser();
  if (!user) redirect("/ahl-alquran/login");
  const data = await getAqData(user);
  // V5-6.81 — Une seule regle pour toute la plateforme : le choix explicite de
  // l'appareil (cookie) gagne ; le compte ne sert que de point de depart.
  const cookie = (await cookies()).get(LOCALE_COOKIE)?.value ?? null;
  const decision = resoudreLangue({ cookie, compte: user.language ?? null, defaut: "ar" });
  return <AqDashboard user={user} initialData={data} sessionToken={null} langueInitiale={decision.langue} />;
}
