import { NextRequest, NextResponse } from "next/server";
import { readDb, writeDb } from "@/lib/serverStore";
import { matchStudentSmart } from "@/lib/studentMatcher";
import { StudentDoc } from "@/types/domain";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    studentNo: string;
    fullName: string;
    classId: string;
    targetNet?: number;
  };

  const db = await readDb();
  const cls = db.classes.find((c) => c.id === body.classId);
  if (!cls) {
    return NextResponse.json({ error: "Sınıf bulunamadı" }, { status: 404 });
  }

  // Aynı öğrenci zaten varsa (isim veya numara yüksek güvenle eşleşiyorsa) mükerrer oluşturma
  const existingMatch = matchStudentSmart(
    body.fullName || "",
    body.studentNo || "",
    cls.name,
    db.students
  );
  if (existingMatch.studentId && existingMatch.confidence >= 88) {
    const existing = db.students.find((s) => s.id === existingMatch.studentId);
    if (existing) {
      return NextResponse.json(existing, { status: 200 });
    }
  }

  const newStudent: StudentDoc = {
    id: `stu_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    studentNo: body.studentNo?.trim() || "",
    fullName: body.fullName.trim(),
    classId: cls.id,
    className: cls.name,
    curriculumType: cls.curriculumType,
    targetNet: Number(body.targetNet ?? 70),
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
  await writeDb(db);
  return NextResponse.json(newStudent, { status: 201 });
}
