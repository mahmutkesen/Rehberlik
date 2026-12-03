import { NextRequest, NextResponse } from "next/server";
import { readDb, recalculateStudent, writeDb } from "@/lib/serverStore";

export async function POST(req: NextRequest) {
  const { primaryStudentId, secondaryStudentId } = (await req.json()) as {
    primaryStudentId: string;
    secondaryStudentId: string;
  };

  if (!primaryStudentId || !secondaryStudentId || primaryStudentId === secondaryStudentId) {
    return NextResponse.json({ error: "Geçersiz öğrenci seçimi" }, { status: 400 });
  }

  const db = await readDb();
  const primary = db.students.find((s) => s.id === primaryStudentId);
  const secondary = db.students.find((s) => s.id === secondaryStudentId);
  if (!primary || !secondary) {
    return NextResponse.json({ error: "Öğrenci bulunamadı" }, { status: 404 });
  }

  // 1. Sınav sonuçlarını birleştir (aynı sınavda attended: true olanı koru)
  const secondaryResults = db.examResults.filter(
    (r) => r.studentId === secondaryStudentId
  );
  for (const sr of secondaryResults) {
    const existingIdx = db.examResults.findIndex(
      (r) => r.studentId === primaryStudentId && r.id === sr.id
    );
    if (existingIdx === -1) {
      db.examResults.push({ ...sr, studentId: primaryStudentId });
    } else if (!db.examResults[existingIdx].attended && sr.attended) {
      db.examResults[existingIdx] = { ...sr, studentId: primaryStudentId };
    }
  }
  db.examResults = db.examResults.filter(
    (r) => r.studentId !== secondaryStudentId
  );

  // 2. Haftalık görevleri, görüşme kayıtlarını ve kitapları aktar
  db.weeklyTasks = db.weeklyTasks.map((t) =>
    t.studentId === secondaryStudentId ? { ...t, studentId: primaryStudentId } : t
  );
  db.counselingLogs = db.counselingLogs.map((l) =>
    l.studentId === secondaryStudentId
      ? { ...l, studentId: primaryStudentId, studentName: primary.fullName }
      : l
  );

  const existingBookIds = new Set(primary.assignedBooks.map((b) => b.bookId));
  for (const b of secondary.assignedBooks) {
    if (!existingBookIds.has(b.bookId)) {
      primary.assignedBooks.push(b);
    }
  }

  // 3. İkinci kaydı sil ve ana öğrenciyi yeniden hesapla
  db.students = db.students.filter((s) => s.id !== secondaryStudentId);
  recalculateStudent(db, primaryStudentId, false);
  await writeDb(db);

  return NextResponse.json({ mergedInto: primaryStudentId, studentCount: db.students.length });
}
