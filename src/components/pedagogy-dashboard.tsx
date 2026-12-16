import { tr } from "@/i18n";
import { requestLocale } from "@/i18n/server";

type Row = { name: string; group: string; hifz: number; review: number; tasks: number; completed: number; overdue: number; attendance: string; detail: string };

/**
 * V5-6.77 — L'écran de suivi pédagogique était écrit en français, en dur, alors
 * qu'il sert les deux écoles dans les trois langues. Chaque libellé passe
 * maintenant par le dictionnaire commun ; les chiffres gardent la mise en forme
 * de la langue choisie et les données affichées sont identiques.
 */
export async function PedagogyDashboard({ school, rows, exercisesUrl }: { school: string; rows: Row[]; exercisesUrl: string }) {
 const locale = await requestLocale();
 const t = (key: string) => tr(locale, key);
 const total = rows.reduce((n, r) => n + r.tasks, 0);
 const completed = rows.reduce((n, r) => n + r.completed, 0);
 const overdue = rows.reduce((n, r) => n + r.overdue, 0);
 const fmt = (n: number) => n.toLocaleString(locale);
 return <main className="min-h-screen bg-slate-50 p-5 md:p-10 text-slate-900"><div className="mx-auto max-w-6xl space-y-7">
  <header className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-sm text-emerald-700 font-semibold">{school}</p><h1 className="text-3xl font-bold">{t("Pedagogy follow-up")}</h1><p className="text-sm text-slate-600 mt-1">{t("Existing data, refreshed on every opening · Read only")}</p></div><a href={exercisesUrl} className="rounded-lg bg-emerald-800 px-4 py-3 text-white font-semibold">{t("Assign exercises")}</a></header>
  <section className="grid grid-cols-2 md:grid-cols-4 gap-3">{[[t("Students"),rows.length],[t("Exercises"),total],[t("Completed"),completed],[t("Overdue"),overdue]].map(([label,value])=><div key={String(label)} className="rounded-xl bg-white p-5 border border-slate-200"><p className="text-sm text-slate-500">{label}</p><p className="text-3xl font-bold mt-2">{fmt(Number(value))}</p></div>)}</section>
  <div className="overflow-x-auto rounded-xl bg-white border border-slate-200"><table className="w-full text-sm text-start"><thead className="bg-slate-100"><tr>{[t("Student"),t("Class / Halaqa"),t("Hifz"),t("Muraja‘a"),t("Exercises"),t("Late"),t("Recent attendance"),t("Follow-up")].map((h,i)=><th key={i} className="p-3 whitespace-nowrap text-start">{h}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={`${r.group}-${r.name}-${i}`} className="border-t border-slate-100"><td className="p-3 font-semibold">{r.name}</td><td className="p-3">{r.group}</td><td className="p-3">{r.hifz}</td><td className="p-3">{r.review}</td><td className="p-3">{r.completed}/{r.tasks}</td><td className="p-3">{r.overdue ? <span className="font-semibold text-red-700">{r.overdue}</span> : "0"}</td><td className="p-3">{r.attendance}</td><td className="p-3 text-slate-600">{r.detail}</td></tr>)}</tbody></table>{!rows.length&&<p className="p-6 text-slate-500">{t("No active students in your groups.")}</p>}</div>
  <p className="text-xs text-slate-500">{t("Hifz and Muraja‘a are recorded entries, not a mastery percentage. Overdue items are unfinished exercises past their due date.")}</p>
 </div></main>;
}
