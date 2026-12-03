import { NextRequest, NextResponse } from "next/server";
import { createInitialSeed } from "@/data/initialSeed";
import { readDb, recalculateStudent, writeDb } from "@/lib/serverStore";

export async function GET(req: NextRequest) {
  void req.headers.get("cookie");
  const db = await readDb();
  return NextResponse.json(db, {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

export async function PATCH(req: NextRequest) {
  const body = await req.json();
  const db = await readDb();

  if (body.resetSeed) {
    const fresh = createInitialSeed();
    await writeDb(fresh);
    return NextResponse.json(fresh);
  }

  if (body.settings) {
    db.settings = {
      netDropThreshold: Number(body.settings.netDropThreshold ?? db.settings.netDropThreshold),
      homeworkCompletionThreshold: Number(
        body.settings.homeworkCompletionThreshold ?? db.settings.homeworkCompletionThreshold
      ),
    };
    for (const s of db.students) {
      recalculateStudent(db, s.id, false);
    }
    await writeDb(db);
  }

  return NextResponse.json(db);
}
