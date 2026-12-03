import { NextResponse } from "next/server";
import { readDb, recalculateStudent, writeDb } from "@/lib/serverStore";
import { nameSimilarity, normalizeStudentNo } from "@/lib/studentMatcher";
import { StudentDoc } from "@/types/domain";

function scoreRecordQuality(s: StudentDoc): number {
  let q = 0;
  if (normalizeStudentNo(s.studentNo)) q += 4;
  if (!/[?*]/.test(s.fullName)) q += 5;
  if (s.fullName.trim().includes(" ")) q += 3;
  q += Math.min(3, s.assignedBooks.length);
  return q;
}

export async function POST() {
  const db = await readDb();
  let mergedCount = 0;
  const affectedPrimaries = new Set<string>();

  // Dairesel veya çoklu kopyaları temizlemek için değişiklik oldukça tekrarla
  let changed = true;
  while (changed) {
    changed = false;
    const noCounts = new Map<string, number>();
    for (const s of db.students) {
      const n = normalizeStudentNo(s.studentNo);
      if (n) noCounts.set(n, (noCounts.get(n) || 0) + 1);
    }

    outer: for (let i = 0; i < db.students.length; i++) {
      for (let j = i + 1; j < db.students.length; j++) {
        const a = db.students[i];
        const b = db.students[j];
        const sim = nameSimilarity(a.fullName, b.fullName);
        const noA = normalizeStudentNo(a.studentNo);
        const noB = normalizeStudentNo(b.studentNo);
        const sameUniqueNo = Boolean(
          noA && noA === noB && (noCounts.get(noA) || 0) <= 3
        );

        // Açık mükerrer: %88+ isim benzerliği (tam aynı, ters yazılmış, boşluksuz veya 1 harf hatası)
        // VEYA aynı öğrenci numarası + %65+ isim benzerliği
        if (sim >= 0.88 || (sameUniqueNo && sim >= 0.65)) {
          const keepA = scoreRecordQuality(a) >= scoreRecordQuality(b);
          const primary = keepA ? a : b;
          const secondary = keepA ? b : a;

          // Ana kaydın numarası boş/0 ise ikincil kaydın gerçek numarasını koru
          if (!normalizeStudentNo(primary.studentNo) && normalizeStudentNo(secondary.studentNo)) {
            primary.studentNo = secondary.studentNo;
          }

          // 1. Sınav sonuçlarını aktar
          const secResults = db.examResults.filter((r) => r.studentId === secondary.id);
          for (const sr of secResults) {
            const exIdx = db.examResults.findIndex(
              (r) => r.studentId === primary.id && r.id === sr.id
            );
            if (exIdx === -1) {
              db.examResults.push({ ...sr, studentId: primary.id });
            } else if (!db.examResults[exIdx].attended && sr.attended) {
              db.examResults[exIdx] = { ...sr, studentId: primary.id };
            }
          }
          db.examResults = db.examResults.filter((r) => r.studentId !== secondary.id);

          // 2. Haftalık görevleri, görüşme kayıtlarını ve kitapları aktar
          db.weeklyTasks = db.weeklyTasks.map((t) =>
            t.studentId === secondary.id ? { ...t, studentId: primary.id } : t
          );
          db.counselingLogs = db.counselingLogs.map((l) =>
            l.studentId === secondary.id
              ? { ...l, studentId: primary.id, studentName: primary.fullName }
              : l
          );
          const existingBookIds = new Set(primary.assignedBooks.map((bk) => bk.bookId));
          for (const bk of secondary.assignedBooks) {
            if (!existingBookIds.has(bk.bookId)) {
              primary.assignedBooks.push(bk);
            }
          }

          db.students = db.students.filter((s) => s.id !== secondary.id);
          affectedPrimaries.add(primary.id);
          mergedCount++;
          changed = true;
          break outer;
        }
      }
    }
  }

  if (mergedCount > 0) {
    for (const pid of affectedPrimaries) {
      if (db.students.some((s) => s.id === pid)) {
        recalculateStudent(db, pid, false);
      }
    }
    await writeDb(db);
  }

  return NextResponse.json({ mergedCount, studentCount: db.students.length });
}
