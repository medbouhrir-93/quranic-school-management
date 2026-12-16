"use client";

import { useI18n } from "@/i18n/provider";
import { useState } from "react";

type Student = { id: number; name: string };
type Group = { id: number; name: string; students: Student[] };
export function BulkExerciseForm({ school, groups }: { school: "otrojah" | "ahl-alquran"; groups: Group[] }) {
  const { t } = useI18n();
  const [groupId, setGroupId] = useState(groups[0]?.id ?? 0);
  const [target, setTarget] = useState("all");
  const [selected, setSelected] = useState<number[]>([]);
  const [studentId, setStudentId] = useState(0);
  const [title, setTitle] = useState("");
  const [passage, setPassage] = useState("");
  const [instructions, setInstructions] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [kind, setKind] = useState("hifz");
  const [fromAyah, setFromAyah] = useState(1);
  const [toAyah, setToAyah] = useState(1);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const group = groups.find((g) => g.id === groupId);
  const roster = group?.students ?? [];
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    const payload = school === "otrojah"
      ? { classId: groupId, target, studentIds: selected, studentId, title, surahName: passage, instructions, dueDate, type: kind === "hifz" ? "Hifz" : kind === "morajaa" ? "Muraja'a" : "Recitation", fromAyah, toAyah }
      : { kind: "task", halaqaId: groupId, target, studentIds: selected, studentId, title, passage, instructions, dueDate, type: kind };
    try {
      const response = await fetch(school === "otrojah" ? "/api/otrojah/assignments" : "/api/ahl-alquran/records", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Enregistrement impossible");
      setMessage(`Exercices attribués : ${school === "otrojah" ? result.count : target === "all" ? roster.length : target === "selected" ? selected.length : 1}`);
      setTitle(""); setInstructions("");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Erreur inconnue"); }
    finally { setBusy(false); }
  }
  const field = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900";
  return <form onSubmit={submit} className="mx-auto max-w-2xl space-y-4 rounded-xl bg-white p-6 text-gray-900 shadow">
    <h1 className="text-xl font-semibold">{t("Assign an exercise")} · {school === "otrojah" ? "Otrojah" : "Ahl Al-Quran"}</h1>
    <label className="block">{t("Class / Halaqa")}<select className={field} value={groupId} onChange={(e) => { setGroupId(Number(e.target.value)); setSelected([]); setStudentId(0); }}>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
    <label className="block">{t("Recipients")}<select className={field} value={target} onChange={(e) => setTarget(e.target.value)}><option value="all">{t("Whole class / Halaqa")}</option><option value="selected">{t("Several students")}</option><option value="single">{t("One student")}</option></select></label>
    {target === "selected" && <fieldset className="max-h-44 overflow-auto rounded-lg border p-3"><legend>{t("Choose the students")}</legend>{roster.map((s) => <label key={s.id} className="block"><input type="checkbox" checked={selected.includes(s.id)} onChange={(e) => setSelected((v) => e.target.checked ? [...v, s.id] : v.filter((id) => id !== s.id))}/> {s.name}</label>)}</fieldset>}
    {target === "single" && <select className={field} value={studentId} onChange={(e) => setStudentId(Number(e.target.value))}><option value={0}>{t("Choose a student")}</option>{roster.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
    <label className="block">{t("Type")}<select className={field} value={kind} onChange={(e) => setKind(e.target.value)}><option value="hifz">Hifz</option><option value="morajaa">Muraja&apos;a</option><option value="recitation">{t("Recitation")}</option></select></label>
    <label className="block">{t("Title")}<input required maxLength={200} className={field} value={title} onChange={(e) => setTitle(e.target.value)}/></label>
    <label className="block">{t("Surah / Passage")}<input required className={field} value={passage} onChange={(e) => setPassage(e.target.value)}/></label>
    {school === "otrojah" && <div className="grid grid-cols-2 gap-3"><label>{t("Start Ayah")}<input type="number" min="1" className={field} value={fromAyah} onChange={(e) => setFromAyah(Number(e.target.value))}/></label><label>{t("End Ayah")}<input type="number" min={fromAyah} className={field} value={toAyah} onChange={(e) => setToAyah(Number(e.target.value))}/></label></div>}
    <label className="block">{t("Instructions")}<textarea className={field} value={instructions} onChange={(e) => setInstructions(e.target.value)}/></label>
    <label className="block">{t("Due date")}<input type="date" required={school === "otrojah"} className={field} value={dueDate} onChange={(e) => setDueDate(e.target.value)}/></label>
    <button type="submit" disabled={busy || !groupId || !roster.length} className="rounded-lg bg-emerald-700 px-5 py-2 text-white disabled:opacity-50">{busy ? t("Saving…") : t("Assign")}</button>
    {message && <p role="status">{message}</p>}
  </form>;
}
