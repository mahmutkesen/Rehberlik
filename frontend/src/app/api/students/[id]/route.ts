import { NextRequest, NextResponse } from "next/server";
import { readDb, writeDb } from "@/lib/serverStore";
import { AssignedBook, PrescriptionItem } from "@/types/domain";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = (await req.json()) as {
    targetNet?: number;
    counselorNote?: string;
    assignedBooks?: AssignedBook[];
    prescriptionItems?: PrescriptionItem[];
    parentMessage?: string;
    classId?: string;
  };

  const db = await readDb();
  const idx = db.students.findIndex((s) => s.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: "Öğrenci bulunamadı" }, { status: 404 });
  }

  const stu = db.students[idx];
  let nextClassId = stu.classId;
  let nextClassName = stu.className;
  let nextCurriculumType = stu.curriculumType;

  if (body.classId && body.classId !== stu.classId) {
    const targetCls = db.classes.find((c) => c.id === body.classId);
    if (!targetCls) {
      return NextResponse.json({ error: "Hedef şube bulunamadı" }, { status: 404 });
    }
    nextClassId = targetCls.id;
    nextClassName = targetCls.name;
    nextCurriculumType = targetCls.curriculumType;
  }

  db.students[idx] = {
    ...stu,
    classId: nextClassId,
    className: nextClassName,
    curriculumType: nextCurriculumType,
    targetNet:
      body.targetNet !== undefined ? Number(body.targetNet) : stu.targetNet,
    assignedBooks: body.assignedBooks ?? stu.assignedBooks,
    prescriptionItems: body.prescriptionItems ?? stu.prescriptionItems,
    parentMessage:
      body.parentMessage !== undefined ? body.parentMessage : stu.parentMessage,
    urgentStatus: {
      ...stu.urgentStatus,
      lastCounselorNote:
        body.counselorNote !== undefined
          ? body.counselorNote
          : stu.urgentStatus.lastCounselorNote,
    },
  };

  await writeDb(db);
  return NextResponse.json(db.students[idx]);
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = await readDb();
  const exists = db.students.some((s) => s.id === id);
  if (!exists) {
    return NextResponse.json({ error: "Öğrenci bulunamadı" }, { status: 404 });
  }

  db.students = db.students.filter((s) => s.id !== id);
  db.examResults = db.examResults.filter((r) => r.studentId !== id);
  db.weeklyTasks = db.weeklyTasks.filter((t) => t.studentId !== id);
  db.counselingLogs = db.counselingLogs.filter((l) => l.studentId !== id);

  await writeDb(db);
  return NextResponse.json({ deleted: true });
}
