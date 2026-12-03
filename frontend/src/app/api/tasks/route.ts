import { NextRequest, NextResponse } from "next/server";
import { readDb, recalculateStudent, writeDb } from "@/lib/serverStore";
import { WeeklyTaskDoc } from "@/types/domain";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as Omit<WeeklyTaskDoc, "id">;
  const db = await readDb();

  const newTask: WeeklyTaskDoc = {
    id: `task_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    studentId: body.studentId,
    weekStartDate: body.weekStartDate,
    dayOfWeek: body.dayOfWeek,
    subjectName: body.subjectName,
    standardTopicName: body.standardTopicName,
    bookTitle: body.bookTitle,
    targetQuestions: Number(body.targetQuestions || 20),
    isCompleted: Boolean(body.isCompleted),
    isCarriedOver: Boolean(body.isCarriedOver),
  };

  db.weeklyTasks.push(newTask);
  recalculateStudent(db, body.studentId, false);
  await writeDb(db);
  return NextResponse.json(newTask, { status: 201 });
}
