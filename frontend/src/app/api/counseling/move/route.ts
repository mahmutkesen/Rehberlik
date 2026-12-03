import { NextRequest, NextResponse } from "next/server";
import { readDb, writeDb } from "@/lib/serverStore";

export async function POST(req: NextRequest) {
  const { studentId, targetCategory, note } = (await req.json()) as {
    studentId: string;
    targetCategory: "URGENT" | "RESOLVED" | "NORMAL";
    note?: string;
  };

  const db = await readDb();
  const idx = db.students.findIndex((s) => s.id === studentId);
  if (idx === -1) {
    return NextResponse.json({ error: "Öğrenci bulunamadı" }, { status: 404 });
  }

  const student = db.students[idx];
  const now = new Date().toISOString();

  if (targetCategory === "URGENT") {
    const reasons =
      student.urgentStatus.reasons.length > 0
        ? student.urgentStatus.reasons
        : [note?.trim() || "Rehber öğretmen tarafından acil görüşmeye alındı"];

    db.students[idx] = {
      ...student,
      urgentStatus: {
        ...student.urgentStatus,
        isUrgent: true,
        reasons,
        lastResolvedAt: null,
      },
    };
  } else if (targetCategory === "RESOLVED") {
    const noteText =
      note?.trim() ||
      student.urgentStatus.lastCounselorNote ||
      "Görüşme tamamlandı.";

    db.counselingLogs.unshift({
      id: `log_${Date.now()}`,
      studentId: student.id,
      studentName: student.fullName,
      className: student.className,
      triggerReasons:
        student.urgentStatus.reasons.length > 0
          ? [...student.urgentStatus.reasons]
          : ["Manuel görüşme kaydı"],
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
  } else {
    // NORMAL: Ne Acil Görüşülecekler'e ne Görüşülenler'e düşer; yalnızca Tüm Öğrenciler'de Normal görünür
    db.students[idx] = {
      ...student,
      urgentStatus: {
        ...student.urgentStatus,
        isUrgent: false,
        reasons: [],
        lastResolvedAt: null,
      },
    };
  }

  await writeDb(db);
  return NextResponse.json({ student: db.students[idx] });
}
