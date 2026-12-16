"use client";

import { useId } from "react";

import { useSchool } from "@/components/school-context";
import { canSwitchStudent, resolveActiveStudentId, selectableStudents } from "@/lib/student-selector";
import { cn } from "@/lib/utils";
import type { Student } from "@/lib/types";

/**
 * V5-6.96 — Le sélecteur d'élève, une seule fois.
 *
 * La leçon du sélecteur de langue (V5-6.72) s'applique telle quelle : un
 * contrôle recopié dans trois écrans finit par avoir trois comportements. Celui
 * de القاعدة النورانية vivait dans le JSX de son écran ; `ألعاب القرآن` n'en
 * avait aucun. Ce composant est le contrôle unique, la forme est celle de
 * Nourania — pilule discrète, `👤`, menu natif — et les deux écrans l'utilisent.
 *
 * Ce qu'il ne fait pas : décider qui a le droit d'être vu. C'est
 * `selectableStudents` (dans `@/lib/student-selector`) qui le décide, à partir
 * de la liste déjà réduite par le serveur. Ce qu'il ne connaît pas non plus : la
 * langue. Il reçoit son libellé déjà traduit, comme le sélecteur de langue.
 *
 * Détails qui comptent :
 *   · un élève ne voit pas de menu — seulement son nom (il ne bascule pas) ;
 *   · une seule ligne connue : même chose, un nom, pas un menu d'un choix ;
 *   · `filter` laisse un écran restreindre la liste sans la recopier
 *     (Nourania n'affiche que les élèves actifs) ;
 *   · `order` laisse un écran trier (Nourania met les inscrits en tête) ;
 *   · `suffix` laisse un écran annoter (`— non inscrit`) sans traduire ici ;
 *   · la valeur survit à un filtre : si l'élève affiché sort de la liste, le
 *     contrôle se rabat sur le premier autorisé au lieu d'afficher du vide.
 */
export function StudentSelector({
  ariaLabel,
  dark = false,
  className,
  filter,
  order,
  suffix,
}: {
  /** Déjà traduit par l'écran appelant. */
  ariaLabel: string;
  /** Posé sur un en-tête sombre : la forme ne change pas, les fonds si. */
  dark?: boolean;
  className?: string;
  filter?: (student: Student) => boolean;
  order?: (a: Student, b: Student) => number;
  suffix?: (student: Student) => string;
}) {
  const identifiant = useId();
  const { user, activeStudent, setActiveStudentId, availableStudents } = useSchool();

  const autorises = selectableStudents(user, availableStudents);
  const vus = filter ? autorises.filter(filter) : autorises;
  const liste = order ? [...vus].sort(order) : vus;
  const choisi = resolveActiveStudentId(user, liste, activeStudent.id);

  const commun = "inline-flex max-w-full items-center gap-1.5 rounded-full text-xs font-semibold";

  if (!canSwitchStudent(user, liste)) {
    return (
      <span
        className={cn(
          commun,
          "px-3 py-1.5",
          dark ? "bg-white/15 text-white" : "bg-[var(--surface-3)] text-forest-800",
          className,
        )}
      >
        <span aria-hidden>👤</span>
        <span className="truncate">{activeStudent.name}</span>
      </span>
    );
  }

  return (
    <label
      htmlFor={identifiant}
      className={cn(
        commun,
        "min-w-0 py-1 pe-1 ps-3",
        dark ? "bg-white/15 text-white" : "bg-[var(--surface-3)] text-forest-800",
        className,
      )}
    >
      <span aria-hidden>👤</span>
      <select
        id={identifiant}
        aria-label={ariaLabel}
        value={choisi}
        onChange={(event) => setActiveStudentId(Number(event.target.value))}
        className={cn(
          "min-w-0 max-w-[42vw] truncate rounded-full px-2 py-1 text-xs font-semibold sm:max-w-[13rem]",
          dark ? "bg-white text-[var(--ink-strong)]" : "bg-white text-forest-900 ring-1 ring-[var(--line)]",
        )}
      >
        {liste.map((row) => (
          <option key={row.id} value={row.id}>
            {row.name}
            {suffix ? suffix(row) : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
