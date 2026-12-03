import { NextRequest, NextResponse } from "next/server";
import { readDb, writeDb } from "@/lib/serverStore";

export async function POST(req: NextRequest) {
  const { studentId, counselorNote } = (await req.json()) as {
    studentId: string;
    counselorNote?: string;
  };

  const db = await readDb();
  const idx = db.students.findIndex((s) => s.id === studentId);
  if (idx === -1) {
    return NextResponse.json({ error: "Öğrenci bulunamadı" }, { status: 404 });
  }

  const student = db.students[idx];
  const now = new Date().toISOString();
  const noteText = counselorNote?.trim() || student.urgentStatus.lastCounselorNote || "Görüşme tamamlandı.";

  db.counselingLogs.unshift({
    id: `log_${Date.now()}`,
    studentId: student.id,
    studentName: student.fullName,
    className: student.className,
    triggerReasons: [...student.urgentStatus.reasons],
    resolvedAt: now,
    counselorNote: noteText,
  });

  db.students[idx] = {
    ...student,
    urgentStatus: {
      ...student.urgentStatus,
      isUrgent: false,
      lastResolvedAt: now,
      lastCounselorNote: noteText,
    },
  };

  await writeDb(db);
  return NextResponse.json({ student: db.students[idx], logs: db.counselingLogs });
}
