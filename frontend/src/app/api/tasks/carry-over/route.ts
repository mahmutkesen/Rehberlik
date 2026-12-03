import { NextRequest, NextResponse } from "next/server";
import { readDb, recalculateStudent, writeDb } from "@/lib/serverStore";

export async function POST(req: NextRequest) {
  const { studentId, fromWeekStartDate, toWeekStartDate } =
    (await req.json()) as {
      studentId: string;
      fromWeekStartDate: string;
      toWeekStartDate: string;
    };

  const db = await readDb();
  const pendingTasks = db.weeklyTasks.filter(
    (t) =>
      t.studentId === studentId &&
      t.weekStartDate === fromWeekStartDate &&
      !t.isCompleted
  );

  let carriedCount = 0;
  for (const task of pendingTasks) {
    db.weeklyTasks.push({
      ...task,
      id: `task_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      weekStartDate: toWeekStartDate,
      isCompleted: false,
      isCarriedOver: true,
    });
    carriedCount++;
  }

  recalculateStudent(db, studentId, false);
  await writeDb(db);
  return NextResponse.json({ carriedCount, weeklyTasks: db.weeklyTasks });
}
