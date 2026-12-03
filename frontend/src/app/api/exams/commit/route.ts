import { NextRequest, NextResponse } from "next/server";
import { readDb, recalculateStudent, writeDb } from "@/lib/serverStore";
import {
  CurriculumType,
  ExamDoc,
  ExamResultDoc,
  ParsedStudentPreviewRow,
  SubjectScore,
  TopicDetailResult,
} from "@/types/domain";

interface NewAliasInput {
  rawPdfTopicName: string;
  curriculumType: CurriculumType;
  standardTopicId: string;
  standardTopicName: string;
  subjectName: string;
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    examTitle: string;
    examDate: string;
    curriculumType: CurriculumType;
    rows: ParsedStudentPreviewRow[];
    newAliases: NewAliasInput[];
  };

  const db = await readDb();
  const examId = `exam_${Date.now()}`;

  // 1. Yeni konu eşleştirmelerini topic_aliases'a kaydet
  for (const alias of body.newAliases || []) {
    const normalized = alias.rawPdfTopicName.trim().toLowerCase();
    const exists = db.topicAliases.some(
      (a) =>
        a.rawPdfTopicName === normalized &&
        a.curriculumType === alias.curriculumType
    );
    if (!exists && normalized) {
      db.topicAliases.push({
        id: `alias_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        rawPdfTopicName: normalized,
        curriculumType: alias.curriculumType,
        standardTopicId: alias.standardTopicId,
        standardTopicName: alias.standardTopicName,
        subjectName: alias.subjectName,
      });
    }
  }

  // 2. Eşleşen öğrencilerin sonuçlarını kaydet
  const matchedStudentIds = new Set<string>();

  for (const row of body.rows) {
    if (!row.matchedStudentId) continue;
    matchedStudentIds.add(row.matchedStudentId);

    const subjectScores: Record<string, SubjectScore> = {};
    for (const s of row.subjectScores) {
      subjectScores[s.subjectName] = {
        correct: s.correct,
        wrong: s.wrong,
        empty: s.empty,
        net: s.net,
      };
    }

    const topicDetails: TopicDetailResult[] = row.topicDetails
      .filter((t) => t.mappedTopicId && t.mappedTopicName)
      .map((t) => ({
        topicId: t.mappedTopicId!,
        standardName: t.mappedTopicName!,
        subjectName: t.subjectName,
        correct: t.correct,
        wrong: t.wrong,
        empty: t.empty,
      }));

    const resultDoc: ExamResultDoc = {
      id: examId,
      studentId: row.matchedStudentId,
      examTitle: body.examTitle,
      examDate: body.examDate,
      attended: true,
      totalNet: row.totalNet,
      subjectScores,
      topicDetails,
    };

    db.examResults.push(resultDoc);
  }

  // 3. Aynı müfredattaki sınava girmeyen öğrencilere attended: false yaz (grafikte 0 değil kesikli çizgi)
  const cohortStudents = db.students.filter(
    (s) => s.curriculumType === body.curriculumType
  );
  for (const stu of cohortStudents) {
    if (!matchedStudentIds.has(stu.id)) {
      db.examResults.push({
        id: examId,
        studentId: stu.id,
        examTitle: body.examTitle,
        examDate: body.examDate,
        attended: false,
        totalNet: 0,
        subjectScores: {},
        topicDetails: [],
      });
    }
  }

  // 4. Sınav meta dokümanını ekle
  const examDoc: ExamDoc = {
    id: examId,
    title: body.examTitle,
    examDate: body.examDate,
    curriculumType: body.curriculumType,
    participantCount: matchedStudentIds.size,
  };
  db.exams.push(examDoc);

  // 5. Etkilenen tüm öğrencilerin konu özetini ve acil görüşme durumunu yeniden hesapla
  for (const stuId of matchedStudentIds) {
    recalculateStudent(db, stuId, true);
  }

  await writeDb(db);
  return NextResponse.json({
    exam: examDoc,
    savedCount: matchedStudentIds.size,
  });
}
