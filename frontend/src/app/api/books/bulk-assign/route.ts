import { NextRequest, NextResponse } from "next/server";
import { readDb, writeDb } from "@/lib/serverStore";
import { CurriculumType } from "@/types/domain";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    bookId: string;
    curriculumType?: CurriculumType;
    classId?: string;
  };

  const db = await readDb();
  const book = db.books.find((b) => b.id === body.bookId);
  if (!book) {
    return NextResponse.json({ error: "Kitap bulunamadı" }, { status: 404 });
  }

  let updatedCount = 0;
  db.students = db.students.map((stu) => {
    const matchesTarget = body.classId
      ? stu.classId === body.classId
      : body.curriculumType
      ? stu.curriculumType === body.curriculumType
      : stu.curriculumType === book.curriculumType;

    if (!matchesTarget) return stu;

    const alreadyAssigned = stu.assignedBooks.some((b) => b.bookId === book.id);
    if (alreadyAssigned) return stu;

    updatedCount++;
    return {
      ...stu,
      assignedBooks: [
        ...stu.assignedBooks,
        {
          bookId: book.id,
          title: book.title,
          subjectName: book.subjectName,
          assignedVia: "CLASS_BULK",
        },
      ],
    };
  });

  await writeDb(db);
  return NextResponse.json({ updatedCount, students: db.students });
}
