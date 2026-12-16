import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { ensureQgSeeded } from "@/lib/qg-seed";
import { PendingQuestions } from "@/components/quran-games/pending-questions";
import { tr } from "@/i18n";
import { requestLocale } from "@/i18n/server";

/**
 * Otrojah — vérification des questions de Tajwid générées.
 *
 * Le mécanisme est identique à celui des questionnaires adultes : le moteur
 * calcule, l'enseignant relit, la direction valide. Tant qu'une question n'est
 * pas vérifiée, le moteur de jeu ne la sert pas.
 */
export const dynamic = "force-dynamic";

export const metadata = { title: "Tajweed questions to review · Otrojah" };

export default async function Page() {
  const locale = await requestLocale();
  const user = await getCurrentUser();
  if (!user || (user.role !== "admin" && user.role !== "teacher")) {
    return (
      <main style={{ padding: 32 }}>
        <h1>{tr(locale, "Access restricted")}</h1>
        <p>{tr(locale, "Sign in with a teacher or administrator account.")}</p>
      </main>
    );
  }

  // Sème la banque si l'école ne l'a pas encore : c'est ce qui fait apparaître
  // les questions générées dans cette file, jamais directement dans les jeux.
  await ensureQgSeeded();

  return (
    <main className="min-h-screen bg-[#f6f5ef] px-4 py-8 text-[#11352a] sm:px-8">
      <div className="mx-auto max-w-4xl">
        <header className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#8a7a4f]">Otrojah</p>
          <h1 className="font-display text-3xl font-semibold">{tr(locale, "Tajweed questions to review")}</h1>
          <p className="mt-2 max-w-3xl text-sm text-[#4b5a52]">
            {tr(locale, "These questions are computed from the mushaf, not invented. They stay invisible to children until they are verified: the game engine ignores unverified questions.")}
          </p>
        </header>
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <PendingQuestions canVerify={user.role === "admin"} />
        </section>
        <p className="mt-6 text-sm">
          <Link href="/admin/overview" className="font-semibold text-[#11352a] underline">
            ← Vue d&apos;ensemble de l&apos;école
          </Link>
        </p>
      </div>
    </main>
  );
}
