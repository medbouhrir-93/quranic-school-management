import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { belongsTo, canSwitchStudent, resolveActiveStudentId, selectableStudents } from "@/lib/student-selector";
import { tr } from "@/i18n";
import type { Student, User } from "@/lib/types";

/**
 * V5-6.96 — Le sélecteur d'élève des jeux du Coran.
 *
 * Trois familles de tests, dans l'ordre de ce qui peut casser :
 *
 *   1. qui a le droit d'être vu et choisi — la règle elle-même, sans navigateur ;
 *   2. l'indépendance des deux élèves — les résultats de l'un ne doivent jamais
 *      apparaître chez l'autre, et c'est la seule promesse que l'écran fait ;
 *   3. le montage — le contrôle est bien rendu par les deux écrans, il n'est pas
 *      recopié une troisième fois, la partie en cours se referme au changement,
 *      et les deux routes qui écrivent un score passent par la garde serveur.
 */

const lire = (chemin: string) => readFileSync(join(process.cwd(), chemin), "utf8");

function personne(role: User["role"], id = 1): User {
  return { id, name: `Compte ${id}`, email: `compte${id}@example.test`, role, language: "fr" };
}

function eleve(id: number, extra: Partial<Student> = {}): Student {
  return {
    id, userId: null, parentId: null, teacherId: null, classId: null,
    admissionNo: `A-${id}`, name: `Élève ${id}`, age: 11, gender: "f", level: "N2", status: "active",
    memorizedPages: 0, points: 0, streak: 0, lastActive: null, joinedAt: "2026-01-01",
    preferredReciter: null, reciterLocked: false, lastListenedSurah: null, lastListenedAyah: null,
    ...extra,
  };
}

/** Deux élèves avec des progrès volontairement différents. */
const YOUSSEF = eleve(11, { userId: 501, parentId: 900, points: 1240, streak: 9 });
const MARYAM = eleve(22, { userId: 502, parentId: 900, points: 180, streak: 1 });
const BILAL = eleve(33, { userId: 503, parentId: 901, points: 640 });

describe("qui peut être choisi", () => {
  it("un élève ne se voit que lui-même, même si le serveur a envoyé sa classe", () => {
    const liste = selectableStudents(personne("student", 501), [YOUSSEF, MARYAM, BILAL]);
    expect(liste.map((row) => row.id)).toEqual([11]);
    expect(canSwitchStudent(personne("student", 501), [YOUSSEF, MARYAM])).toBe(false);
  });

  it("un parent garde la liste du serveur : refiltrer sur parentId perdrait le second parent", () => {
    // `data.students` contient déjà les enfants confiés à la famille, qui ne
    // portent pas forcément `parentId` (défaut V5-6.75). La règle ne rétrécit
    // donc pas la liste d'un parent : elle la laisse telle quelle.
    const liste = selectableStudents(personne("parent", 900), [YOUSSEF, MARYAM, BILAL]);
    expect(liste.map((row) => row.id)).toEqual([11, 22, 33]);
  });

  it("un enseignant et un administrateur reçoivent le périmètre déjà calculé par le serveur", () => {
    expect(selectableStudents(personne("teacher", 7), [YOUSSEF, BILAL]).map((row) => row.id)).toEqual([11, 33]);
    expect(selectableStudents(personne("admin", 8), [YOUSSEF, MARYAM]).map((row) => row.id)).toEqual([11, 22]);
  });

  it("renvoie toujours une copie : trier à l'écran n'abîme pas l'état partagé", () => {
    const source = [YOUSSEF, MARYAM];
    const liste = selectableStudents(personne("admin"), source);
    liste.reverse();
    expect(source.map((row) => row.id)).toEqual([11, 22]);
  });

  it("n'offre le menu que lorsqu'il y a un vrai choix", () => {
    expect(canSwitchStudent(personne("parent", 900), [YOUSSEF, MARYAM])).toBe(true);
    expect(canSwitchStudent(personne("parent", 900), [YOUSSEF])).toBe(false);
  });

  it("garde l'élève choisi s'il est encore permis, sinon rabat sur le premier autorisé", () => {
    expect(resolveActiveStudentId(personne("parent", 900), [YOUSSEF, MARYAM], 22)).toBe(22);
    expect(resolveActiveStudentId(personne("parent", 900), [YOUSSEF, MARYAM], 33)).toBe(11);
    expect(resolveActiveStudentId(personne("student", 502), [YOUSSEF, MARYAM], 11)).toBe(22);
    expect(resolveActiveStudentId(personne("student", 999), [YOUSSEF, MARYAM], 11)).toBe(0);
  });
});

describe("deux élèves, deux bilans", () => {
  const sessions = [
    { id: 1, studentId: 11, xpEarned: 120, accuracy: 90 },
    { id: 2, studentId: 11, xpEarned: 80, accuracy: 70 },
    { id: 3, studentId: 22, xpEarned: 10, accuracy: 40 },
  ];
  const mastery = [
    { id: 1, studentId: 11, topicSlug: "madd", correct: 9, wrong: 1 },
    { id: 2, studentId: 22, topicSlug: "madd", correct: 2, wrong: 8 },
  ];

  it("les parties, l'XP et la maîtrise de l'un ne passent jamais chez l'autre", () => {
    const chezYoussef = belongsTo(sessions, 11);
    const chezMaryam = belongsTo(sessions, 22);
    expect(chezYoussef.map((row) => row.id)).toEqual([1, 2]);
    expect(chezMaryam.map((row) => row.id)).toEqual([3]);
    expect(chezYoussef.reduce((sum, row) => sum + row.xpEarned, 0)).toBe(200);
    expect(chezMaryam.reduce((sum, row) => sum + row.xpEarned, 0)).toBe(10);
    expect(belongsTo(mastery, 11)[0].wrong).toBe(1);
    expect(belongsTo(mastery, 22)[0].wrong).toBe(8);
    expect(chezYoussef.some((row) => chezMaryam.includes(row))).toBe(false);
  });

  it("un identifiant inconnu ou nul ne ramasse rien", () => {
    expect(belongsTo(sessions, 0)).toEqual([]);
    expect(belongsTo(sessions, -3)).toEqual([]);
    expect(belongsTo(sessions, 404)).toEqual([]);
    expect(belongsTo([{ id: 9, studentId: null }], 9)).toEqual([]);
  });
});

describe("le montage dans les écrans", () => {
  const composant = lire("src/components/student-selector.tsx");
  const jeux = lire("src/components/views/quran-games.tsx");
  const nourania = lire("src/components/views/nourania.tsx");

  it("le contrôle est unique et lit le contexte d'école", () => {
    expect(composant).toContain("useSchool()");
    expect(composant).toContain("setActiveStudentId");
    expect(composant).toContain("availableStudents");
    expect(composant).toContain("canSwitchStudent");
  });

  it("Nourania ne recopie plus son sélecteur : elle rend le composant partagé", () => {
    expect(nourania).toContain("<StudentSelector");
    expect(nourania).not.toContain("<select");
    expect(nourania).not.toContain("👤");
  });

  it("les jeux du Coran offrent le choix dans leur en-tête", () => {
    expect(jeux).toContain("<StudentSelector");
    expect(jeux).toContain("dark");
  });

  it("les jeux du Coran ne contiennent qu'un seul menu d'élève", () => {
    expect(jeux.match(/<select/g) ?? []).toHaveLength(0);
    expect(jeux.match(/<StudentSelector/g) ?? []).toHaveLength(1);
  });

  it("changer d'élève referme la partie ouverte et remonte les onglets", () => {
    expect(jeux).toContain("setLaunch(null)");
    expect(jeux).toContain("<Fragment key={student.id}>");
    expect(nourania).toContain("setGame(null)");
  });

  it("le menu suit la direction de la langue : propriétés logiques, pas gauche/droite", () => {
    expect(composant).toContain("ps-3");
    expect(composant).toContain("pe-1");
    expect(composant).not.toMatch(/\b(pl|pr)-/);
  });
});

describe("la garde serveur", () => {
  it("les deux routes qui écrivent un score passent par la même garde", () => {
    const garde = lire("src/lib/qg-student-access.ts");
    expect(garde).toContain('user.role === "admin"');
    expect(garde).toContain('user.role === "teacher"');
    expect(garde).toContain("canAccessStudent");
    expect(garde).toContain('user.role === "parent" && stu.parentId === user.id');
    expect(garde).toContain('user.role === "student" && stu.userId === user.id');

    const route = lire("src/app/api/quran-games/route.ts");
    expect(route).toContain('import { canActForStudent } from "@/lib/qg-student-access"');
    expect(route.match(/canActForStudent\(user, studentId\)/g) ?? []).toHaveLength(2);

    const direct = lire("src/app/api/quran-games/live/route.ts");
    expect(direct).toContain('import { canActForStudent } from "@/lib/qg-student-access"');
    expect(direct.match(/canActForStudent\(user, studentId\)/g) ?? []).toHaveLength(2);
  });
});

describe("les trois langues", () => {
  it("le libellé du sélecteur existe en EN, FR et AR", () => {
    expect(tr("en", "qg.student")).toBe("Student");
    expect(tr("fr", "qg.student")).toBe("Élève");
    expect(tr("ar", "qg.student")).toBe("الطالب");
  });

  it("le message de bascule existe aussi, et n'est jamais la clé brute", () => {
    for (const langue of ["en", "fr", "ar"] as const) {
      const texte = tr(langue, "qg.studentSwitched");
      expect(texte).not.toBe("qg.studentSwitched");
      expect(texte.trim().length).toBeGreaterThan(10);
    }
  });
});
