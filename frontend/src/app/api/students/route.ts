import { NextRequest, NextResponse } from "next/server";
import { readDb, writeDb } from "@/lib/serverStore";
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

  const newStudent: StudentDoc = {
    id: `stu_${Date.now()}`,
    studentNo: body.studentNo?.trim() || String(Math.floor(100 + Math.random() * 900)),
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
