import { NextRequest, NextResponse } from "next/server";
import { readDb, recalculateStudent, writeDb } from "@/lib/serverStore";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = await readDb();

  const exists = db.exams.some((e) => e.id === id);
  if (!exists) {
    return NextResponse.json({ error: "Deneme bulunamadı" }, { status: 404 });
  }

  const affectedStudentIds = Array.from(
    new Set(
      db.examResults
        .filter((r) => r.id === id)
        .map((r) => r.studentId)
    )
  );

  db.exams = db.exams.filter((e) => e.id !== id);
  db.examResults = db.examResults.filter((r) => r.id !== id);

  for (const stuId of affectedStudentIds) {
    recalculateStudent(db, stuId, false);
  }

  await writeDb(db);
  return NextResponse.json({ deleted: true, id });
}
