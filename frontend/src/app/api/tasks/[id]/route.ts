import { NextRequest, NextResponse } from "next/server";
import { readDb, recalculateStudent, writeDb } from "@/lib/serverStore";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = (await req.json()) as { isCompleted?: boolean };
  const db = await readDb();

  const idx = db.weeklyTasks.findIndex((t) => t.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: "Görev bulunamadı" }, { status: 404 });
  }

  db.weeklyTasks[idx] = {
    ...db.weeklyTasks[idx],
    isCompleted:
      body.isCompleted !== undefined
        ? body.isCompleted
        : !db.weeklyTasks[idx].isCompleted,
  };

  recalculateStudent(db, db.weeklyTasks[idx].studentId, false);
  await writeDb(db);
  return NextResponse.json(db.weeklyTasks[idx]);
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = await readDb();
  const task = db.weeklyTasks.find((t) => t.id === id);
  if (!task) {
    return NextResponse.json({ error: "Görev bulunamadı" }, { status: 404 });
  }
  db.weeklyTasks = db.weeklyTasks.filter((t) => t.id !== id);
  recalculateStudent(db, task.studentId, false);
  await writeDb(db);
  return NextResponse.json({ deleted: true });
}
