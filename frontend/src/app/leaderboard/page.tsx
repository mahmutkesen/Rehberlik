"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownWideNarrow, ArrowRight, Award, Medal, Trophy } from "lucide-react";
import { useAppData } from "@/context/AppDataContext";
import { CurriculumType, ExamResultDoc } from "@/types/domain";

const GRADE_TO_CURRICULUM: Record<number, CurriculumType> = {
  5: "ORTAOKUL_5",
  6: "ORTAOKUL_6",
  7: "LGS_7",
  8: "LGS_8",
};

export default function LeaderboardPage() {
  const { db, loading } = useAppData();

  const [selectedScope, setSelectedScope] = useState<string>("GRADE_5");
  const [mode, setMode] = useState<"overall" | "exam">("overall");
  const [overallSort, setOverallSort] = useState<
    "combined" | "successRate" | "avgNet" | "examCount"
  >("successRate");
  const [selectedExamId, setSelectedExamId] = useState<string>("");

  const scopeInfo = useMemo(() => {
    if (!db) {
      return {
        label: "",
        curriculumType: "ORTAOKUL_5" as CurriculumType,
        students: [] as typeof db extends null ? never : NonNullable<typeof db>["students"],
      };
    }
    if (selectedScope.startsWith("GRADE_")) {
      const grade = Number(selectedScope.replace("GRADE_", ""));
      const curr = GRADE_TO_CURRICULUM[grade] || "ORTAOKUL_5";
      const classIds = new Set(
        db.classes.filter((c) => c.gradeLevel === grade).map((c) => c.id)
      );
      return {
        label: `Tüm ${grade}. Sınıflar`,
        curriculumType: curr,
        students: db.students.filter((s) => classIds.has(s.classId)),
      };
    }
    const cls =
      db.classes.find((c) => c.id === selectedScope) || db.classes[0] || null;
    if (!cls) {
      return {
        label: "",
        curriculumType: "ORTAOKUL_5" as CurriculumType,
        students: [],
      };
    }
    return {
      label: cls.name,
      curriculumType: cls.curriculumType,
      students: db.students.filter((s) => s.classId === cls.id),
    };
  }, [db, selectedScope]);

  const classStudents = scopeInfo.students;

  const classExams = useMemo(() => {
    if (!db) return [];
    const studentIds = new Set(classStudents.map((s) => s.id));
    const examIdsWithResults = new Set(
      db.examResults
        .filter((r) => studentIds.has(r.studentId) && r.attended)
        .map((r) => r.id)
    );
    return [...db.exams]
      .filter(
        (e) =>
          e.curriculumType === scopeInfo.curriculumType ||
          examIdsWithResults.has(e.id)
      )
      .sort((a, b) => b.examDate.localeCompare(a.examDate));
  }, [db, scopeInfo.curriculumType, classStudents]);

  const activeExam = useMemo(() => {
    if (classExams.length === 0) return null;
    return classExams.find((e) => e.id === selectedExamId) || classExams[0];
  }, [classExams, selectedExamId]);

  const maxCurriculumQuestions = useMemo(() => {
    if (!db) return 75;
    const curr = db.curriculum[scopeInfo.curriculumType];
    if (!curr) return 75;
    const sum = curr.subjects.reduce((acc, s) => acc + s.questionCount, 0);
    return sum > 0 ? sum : 75;
  }, [db, scopeInfo.curriculumType]);

  const getExamMaxQuestions = (res: ExamResultDoc, fallbackMax: number): number => {
    const scores = Object.values(res.subjectScores || {});
    const totalQ = scores.reduce(
      (acc, sc) => acc + (sc.correct || 0) + (sc.wrong || 0) + (sc.empty || 0),
      0
    );
    const base = totalQ > 0 ? totalQ : fallbackMax;
    return Math.max(base, res.totalNet, 1);
  };

  const overallRows = useMemo(() => {
    if (!db) return [];
    return classStudents
      .map((stu) => {
        const attended = db.examResults
          .filter((r) => r.studentId === stu.id && r.attended)
          .sort((a, b) => a.examDate.localeCompare(b.examDate));

        const examCount = attended.length;
        const avgNet =
          examCount > 0
            ? Number(
                (
                  attended.reduce((sum, r) => sum + r.totalNet, 0) / examCount
                ).toFixed(2)
              )
            : 0;
        const successRate =
          examCount > 0
            ? Number(
                Math.min(
                  100,
                  Math.max(
                    0,
                    attended.reduce((sum, r) => {
                      const maxQ = getExamMaxQuestions(r, maxCurriculumQuestions);
                      return sum + (r.totalNet / maxQ) * 100;
                    }, 0) / examCount
                  )
                ).toFixed(1)
              )
            : 0;
        const bestNet =
          examCount > 0 ? Math.max(...attended.map((r) => r.totalNet)) : 0;
        const lastNet =
          examCount > 0 ? attended[attended.length - 1].totalNet : null;
        const totalNetSum =
          examCount > 0
            ? Number(attended.reduce((sum, r) => sum + r.totalNet, 0).toFixed(2))
            : 0;

        return {
          student: stu,
          examCount,
          avgNet,
          totalNetSum,
          successRate,
          bestNet,
          lastNet,
        };
      })
      .sort((a, b) => {
        if (b.examCount === 0 && a.examCount > 0) return -1;
        if (a.examCount === 0 && b.examCount > 0) return 1;
        if (overallSort === "successRate") {
          if (b.successRate !== a.successRate) return b.successRate - a.successRate;
          if (b.examCount !== a.examCount) return b.examCount - a.examCount;
          return b.avgNet - a.avgNet;
        }
        if (overallSort === "combined") {
          if (b.totalNetSum !== a.totalNetSum) return b.totalNetSum - a.totalNetSum;
          if (b.examCount !== a.examCount) return b.examCount - a.examCount;
          return b.avgNet - a.avgNet;
        }
        if (overallSort === "examCount") {
          if (b.examCount !== a.examCount) return b.examCount - a.examCount;
          return b.avgNet - a.avgNet;
        }
        if (b.avgNet !== a.avgNet) return b.avgNet - a.avgNet;
        return b.examCount - a.examCount;
      });
  }, [db, classStudents, maxCurriculumQuestions, overallSort]);

  const examRows = useMemo(() => {
    if (!db || !activeExam) return [];
    return classStudents
      .map((stu) => {
        const res = db.examResults.find(
          (r) => r.studentId === stu.id && r.id === activeExam.id
        );
        const attended = Boolean(res?.attended);
        const net = attended ? res!.totalNet : -999;
        const rate = attended && res
          ? Number(
              Math.min(
                100,
                Math.max(
                  0,
                  (res.totalNet / getExamMaxQuestions(res, maxCurriculumQuestions)) * 100
                )
              ).toFixed(1)
            )
          : 0;
        return {
          student: stu,
          attended,
          totalNet: attended ? res!.totalNet : 0,
          rate,
          subjectScores: res?.subjectScores || {},
          sortKey: net,
        };
      })
      .sort((a, b) => b.sortKey - a.sortKey);
  }, [db, classStudents, activeExam, maxCurriculumQuestions]);

  if (loading || !db) {
    return <div className="p-8 text-center text-slate-500">Yükleniyor...</div>;
  }

  const renderRankBadge = (rank: number) => {
    if (rank === 1) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 font-bold text-xs">
          <Trophy className="w-3.5 h-3.5 text-amber-600" />
          1.
        </span>
      );
    }
    if (rank === 2) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-800 border border-slate-300 font-bold text-xs">
          <Medal className="w-3.5 h-3.5 text-slate-600" />
          2.
        </span>
      );
    }
    if (rank === 3) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-300 font-bold text-xs">
          <Award className="w-3.5 h-3.5 text-orange-600" />
          3.
        </span>
      );
    }
    return (
      <span className="font-mono text-xs font-semibold text-slate-500 pl-2">
        {rank}.
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Trophy className="w-6 h-6 text-amber-500" />
            Sınıf İçi Liderlik Tablosu
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Hem kademe genelinde (tüm 5&apos;ler, 6&apos;lar vb.) hem de şube bazında genel ortalama, katılım sayısı veya tek deneme sıralamasını inceleyin.
          </p>
        </div>
      </div>

      {/* Grade & Class Scope Selector */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {[5, 6, 7, 8].map((grade) => {
            const scopeKey = `GRADE_${grade}`;
            const classIds = new Set(
              db.classes.filter((c) => c.gradeLevel === grade).map((c) => c.id)
            );
            const count = db.students.filter((s) => classIds.has(s.classId)).length;
            return (
              <button
                key={scopeKey}
                onClick={() => {
                  setSelectedScope(scopeKey);
                  setSelectedExamId("");
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  selectedScope === scopeKey
                    ? "bg-stone-900 text-white border-stone-900"
                    : "bg-white text-stone-700 border-[#e7e5e0] hover:bg-stone-50"
                }`}
              >
                Tüm {grade}. Sınıflar ({count})
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {db.classes.map((c) => {
            const count = db.students.filter((s) => s.classId === c.id).length;
            return (
              <button
                key={c.id}
                onClick={() => {
                  setSelectedScope(c.id);
                  setSelectedExamId("");
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  selectedScope === c.id
                    ? "bg-teal-700 text-white border-teal-700"
                    : "bg-white text-stone-600 border-[#e7e5e0] hover:bg-stone-50"
                }`}
              >
                {c.name} ({count} Öğrenci)
              </button>
            );
          })}
        </div>
      </div>

      {/* Mode Tabs & Sort / Exam Dropdown */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 px-4">
          <div className="flex">
            <button
              onClick={() => setMode("overall")}
              className={`px-4 py-3.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                mode === "overall"
                  ? "border-teal-700 text-teal-800"
                  : "border-transparent text-stone-500 hover:text-stone-800"
              }`}
            >
              Tüm Denemeler Genel Ortalaması
            </button>
            <button
              onClick={() => setMode("exam")}
              className={`px-4 py-3.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                mode === "exam"
                  ? "border-teal-700 text-teal-800"
                  : "border-transparent text-stone-500 hover:text-stone-800"
              }`}
            >
              Deneme Bazlı Sıralama
            </button>
          </div>

          {mode === "overall" ? (
            <div className="py-2 flex items-center gap-2">
              <ArrowDownWideNarrow className="w-4 h-4 text-slate-400" />
              <select
                value={overallSort}
                onChange={(e) =>
                  setOverallSort(
                    e.target.value as "combined" | "successRate" | "avgNet" | "examCount"
                  )
                }
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-700 cursor-pointer"
              >
                <option value="successRate">Sıralama: Başarı Oranı (% Yüksek → Düşük)</option>
                <option value="combined">Sıralama: En Çok Deneme + En Yüksek Net</option>
                <option value="avgNet">Sıralama: Ortalama Net (Yüksek → Düşük)</option>
                <option value="examCount">Sıralama: Katıldığı Deneme (Çok → Az)</option>
              </select>
            </div>
          ) : (
            <div className="py-2">
              <select
                value={activeExam?.id || ""}
                onChange={(e) => setSelectedExamId(e.target.value)}
                className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {classExams.length === 0 ? (
                  <option value="">Bu sınıf için deneme yok</option>
                ) : (
                  classExams.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.title} ({e.examDate})
                    </option>
                  ))
                )}
              </select>
            </div>
          )}
        </div>

        {/* Table Content */}
        {classStudents.length === 0 ? (
          <div className="p-10 text-center text-slate-500 text-sm">
            {scopeInfo.label} kapsamında henüz kayıtlı öğrenci yok.
          </div>
        ) : mode === "overall" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold w-20">Sıra</th>
                  <th className="px-4 py-3 font-semibold">Öğrenci</th>
                  <th className="px-4 py-3 font-semibold">Şube</th>
                  <th className="px-4 py-3 font-semibold">No</th>
                  <th className="px-4 py-3 font-semibold">
                    <button
                      type="button"
                      onClick={() => setOverallSort("examCount")}
                      className={`inline-flex items-center gap-1 cursor-pointer hover:text-slate-900 ${
                        overallSort === "examCount" ? "text-teal-700 font-bold" : ""
                      }`}
                    >
                      Katıldığı Deneme
                      {overallSort === "examCount" && " ↓"}
                    </button>
                  </th>
                  <th className="px-4 py-3 font-semibold">
                    <button
                      type="button"
                      onClick={() => setOverallSort("avgNet")}
                      className={`inline-flex items-center gap-1 cursor-pointer hover:text-slate-900 ${
                        overallSort === "avgNet" ? "text-teal-700 font-bold" : ""
                      }`}
                    >
                      Ortalama Net
                      {overallSort === "avgNet" && " ↓"}
                    </button>
                  </th>
                  <th className="px-4 py-3 font-semibold">
                    <button
                      type="button"
                      onClick={() => setOverallSort("successRate")}
                      className={`inline-flex items-center gap-1 cursor-pointer hover:text-slate-900 ${
                        overallSort === "successRate" ? "text-teal-700 font-bold" : ""
                      }`}
                    >
                      Başarı Oranı
                      {overallSort === "successRate" && " ↓"}
                    </button>
                  </th>
                  <th className="px-4 py-3 font-semibold">En Yüksek / Son</th>
                  <th className="px-4 py-3 font-semibold text-right">Kokpit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {overallRows.map((row, idx) => (
                  <tr key={row.student.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">{renderRankBadge(idx + 1)}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {row.student.fullName}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 text-xs font-semibold rounded bg-slate-100 text-slate-700">
                        {row.student.className}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {row.student.studentNo}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {row.examCount} / {classExams.length}
                    </td>
                    <td className="px-4 py-3 font-bold text-indigo-700">
                      {row.examCount > 0 ? (
                        <div>
                          <div>{row.avgNet} Net</div>
                          <div className="text-[11px] font-normal text-slate-500">
                            Toplam: {row.totalNetSum} Net
                          </div>
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {row.examCount > 0 ? (
                        <div className="flex items-center gap-2">
                          <div className="w-20 h-2 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-indigo-600"
                              style={{
                                width: `${Math.min(100, Math.max(0, row.successRate))}%`,
                              }}
                            />
                          </div>
                          <span className="text-xs font-semibold text-slate-700">
                            %{row.successRate}
                          </span>
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {row.examCount > 0
                        ? `${row.bestNet} / ${row.lastNet}`
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/students/${row.student.id}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-medium"
                      >
                        İncele
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold w-20">Sıra</th>
                  <th className="px-4 py-3 font-semibold">Öğrenci</th>
                  <th className="px-4 py-3 font-semibold">Şube</th>
                  <th className="px-4 py-3 font-semibold">No</th>
                  <th className="px-4 py-3 font-semibold">Toplam Net</th>
                  <th className="px-4 py-3 font-semibold">Başarı %</th>
                  <th className="px-4 py-3 font-semibold">Ders Netleri</th>
                  <th className="px-4 py-3 font-semibold text-right">Kokpit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {examRows.map((row, idx) => (
                  <tr
                    key={row.student.id}
                    className={`hover:bg-slate-50 ${
                      !row.attended ? "opacity-60 bg-slate-50/40" : ""
                    }`}
                  >
                    <td className="px-4 py-3">
                      {row.attended ? renderRankBadge(idx + 1) : "—"}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {row.student.fullName}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 text-xs font-semibold rounded bg-slate-100 text-slate-700">
                        {row.student.className}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {row.student.studentNo}
                    </td>
                    <td className="px-4 py-3 font-bold text-indigo-700">
                      {row.attended ? `${row.totalNet} Net` : "Girmedi"}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700">
                      {row.attended ? `%${row.rate}` : "—"}
                    </td>
                    <td className="px-4 py-3">
                      {row.attended ? (
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(row.subjectScores).map(
                            ([subj, sc]) => (
                              <span
                                key={subj}
                                className="px-2 py-0.5 rounded bg-slate-100 text-[11px] text-slate-700"
                              >
                                {subj.slice(0, 3)}: <strong>{sc.net}</strong>
                              </span>
                            )
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-amber-700">
                          Sınava katılmadı
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/students/${row.student.id}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-medium"
                      >
                        İncele
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
