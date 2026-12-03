import { NextRequest, NextResponse } from "next/server";
import { readDb, writeDb } from "@/lib/serverStore";
import { ClassDoc, CurriculumType } from "@/types/domain";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    name: string;
    gradeLevel: 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
    curriculumType: CurriculumType;
  };

  if (!body.name?.trim()) {
    return NextResponse.json({ error: "Sınıf adı zorunludur" }, { status: 400 });
  }

  const db = await readDb();
  const raw = body.name.trim().toUpperCase().replace(/\s*[/\-]\s*/g, "-");
  const m = raw.match(/^(\d{1,2})[- ]?([A-ZÇĞİÖŞÜ]+)?$/);
  const normalizedName = m
    ? `${m[1]}-${m[2] || "A"}`
    : /^\d{1,2}/.test(raw)
    ? raw
    : `${body.gradeLevel}-${raw}`;

  const existing = db.classes.find(
    (c) => c.name.toUpperCase() === normalizedName.toUpperCase()
  );
  if (existing) {
    return NextResponse.json(existing, { status: 200 });
  }

  const newClass: ClassDoc = {
    id: `cls_${Date.now()}`,
    name: normalizedName,
    gradeLevel: body.gradeLevel,
    curriculumType: body.curriculumType,
  };

  db.classes.push(newClass);
  await writeDb(db);
  return NextResponse.json(newClass, { status: 201 });
}
