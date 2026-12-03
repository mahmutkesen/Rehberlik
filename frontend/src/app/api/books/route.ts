import { NextRequest, NextResponse } from "next/server";
import { readDb, writeDb } from "@/lib/serverStore";
import { BookDoc, CurriculumType } from "@/types/domain";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    title: string;
    subjectName: string;
    curriculumType: CurriculumType;
  };

  if (!body.title?.trim() || !body.subjectName?.trim()) {
    return NextResponse.json(
      { error: "Kitap adı ve ders alanı zorunludur" },
      { status: 400 }
    );
  }

  const db = await readDb();
  const newBook: BookDoc = {
    id: `book_${Date.now()}`,
    title: body.title.trim(),
    subjectName: body.subjectName.trim(),
    curriculumType: body.curriculumType,
  };
  db.books.push(newBook);
  await writeDb(db);
  return NextResponse.json(newBook, { status: 201 });
}
