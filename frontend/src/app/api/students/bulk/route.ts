import { NextRequest, NextResponse } from "next/server";
import { readDb, writeDb } from "@/lib/serverStore";
import { matchStudentSmart } from "@/lib/studentMatcher";
import { ClassDoc, CurriculumType, StudentDoc } from "@/types/domain";

interface BulkStudentItem {
  rowIndex: number;
  studentNo: string;
  fullName: string;
  rawClassName: string;
}

function resolveOrCreateClassInMemory(
  rawClassName: string,
  curriculumType: CurriculumType,
  defaultGrade: 5 | 6 | 7 | 8,
  classes: ClassDoc[]
): ClassDoc {
  const raw = (rawClassName || "")
    .trim()
    .toUpperCase()
    .replace(/\s*[/\-]\s*/g, "-");
  let cleanName = "";
  if (raw) {
    const mFull = raw.match(/^(\d{1,2})[- ]?([A-ZÇĞİÖŞÜ]+)?-?$/);
    if (mFull) {
      cleanName = `${mFull[1]}-${mFull[2] || "A"}`;
    } else if (/^[A-ZÇĞİÖŞÜ]+$/.test(raw)) {
      cleanName = `${defaultGrade}-${raw}`;
    } else {
      cleanName = raw;
    }
  }

  if (cleanName) {
    const exact = classes.find((c) => c.name.toUpperCase() === cleanName);
    if (exact) return exact;

    const gradeMatch = cleanName.match(/^(\d{1,2})/);
    const gradeNum = (gradeMatch ? Number(gradeMatch[1]) : defaultGrade) as
      | 5
      | 6
      | 7
      | 8;
    const inferredCurr: CurriculumType =
      gradeNum === 5
        ? "ORTAOKUL_5"
        : gradeNum === 6
        ? "ORTAOKUL_6"
        : gradeNum === 7
        ? "LGS_7"
        : gradeNum === 8
        ? "LGS_8"
        : curriculumType;

    const created: ClassDoc = {
      id: `cls_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: cleanName,
      gradeLevel: gradeNum,
      curriculumType: inferredCurr,
    };
    classes.push(created);
    return created;
  }

  return (
    classes.find((c) => c.curriculumType === curriculumType) || classes[0]
  );
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    curriculumType: CurriculumType;
    items: BulkStudentItem[];
  };

  const db = await readDb();
  const curr = db.curriculum[body.curriculumType];
  const defaultGrade = ((curr?.gradeLevel as 5 | 6 | 7 | 8) || 8);
  const matches: Record<number, string> = {};

  let idxCounter = 0;
  for (const item of body.items || []) {
    if (!item.fullName?.trim()) continue;

    const cls = resolveOrCreateClassInMemory(
      item.rawClassName,
      body.curriculumType,
      defaultGrade,
      db.classes
    );

    // Yüksek güvenle eşleşen bir öğrenci zaten varsa onu kullan, mükerrer oluşturma!
    const existing = matchStudentSmart(
      item.fullName,
      item.studentNo || "",
      cls.name,
      db.students
    );
    if (existing.studentId && existing.confidence >= 86) {
      matches[item.rowIndex] = existing.studentId;
      continue;
    }

    idxCounter++;
    const newStudent: StudentDoc = {
      id: `stu_${Date.now()}_${idxCounter}_${Math.random().toString(36).slice(2, 5)}`,
      studentNo: item.studentNo?.trim() || "",
      fullName: item.fullName.trim(),
      classId: cls.id,
      className: cls.name,
      curriculumType: cls.curriculumType,
      targetNet: 70,
      assignedBooks: [],
      urgentStatus: {
        isUrgent: false,
        reasons: [],
        lastResolvedAt: null,
        lastCounselorNote: "",
      },
      topicSummary: {},
    };
    db.students.push(newStudent);
    matches[item.rowIndex] = newStudent.id;
  }

  await writeDb(db);
  return NextResponse.json({ matches, totalStudents: db.students.length });
}
