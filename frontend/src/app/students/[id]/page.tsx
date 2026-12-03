"use client";

import React, { useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRightCircle,
  BookOpen,
  CalendarDays,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { A4ReportCard } from "@/components/A4ReportCard";
import { useAppData } from "@/context/AppDataContext";
import { generateHomeworkPrescription } from "@/lib/analytics";
import { PrescriptionItem } from "@/types/domain";

const DAYS = [
  { day: 1, label: "Pazartesi" },
  { day: 2, label: "Salı" },
  { day: 3, label: "Çarşamba" },
  { day: 4, label: "Perşembe" },
  { day: 5, label: "Cuma" },
  { day: 6, label: "Cumartesi" },
  { day: 7, label: "Pazar" },
] as const;

export default function StudentCockpitPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const studentId = params.id;
  const { db, loading, refresh } = useAppData();

  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [showReportPreview, setShowReportPreview] = useState(false);

  const [noteInput, setNoteInput] = useState<string | null>(null);
  const [parentMessageInput, setParentMessageInput] = useState<string | null>(null);
  const [generatingParentMsg, setGeneratingParentMsg] = useState(false);
  const [copiedParentMsg, setCopiedParentMsg] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [newTaskDay, setNewTaskDay] = useState<number>(1);
  const [newTaskSubject, setNewTaskSubject] = useState<string>("Matematik");
  const [newTaskTopic, setNewTaskTopic] = useState<string>("");
  const [newTaskBook, setNewTaskBook] = useState<string>("");
  const [newTaskQuestions, setNewTaskQuestions] = useState<string>("30");

  const [selectedBookToAdd, setSelectedBookToAdd] = useState<string>("");
  const [quickBookTitle, setQuickBookTitle] = useState<string>("");
  const [quickBookSubject, setQuickBookSubject] = useState<string>("Matematik");

  const [expandedSubjects, setExpandedSubjects] = useState<Record<string, boolean>>({});

  const [rxSubject, setRxSubject] = useState<string>("Matematik");
  const [rxTopic, setRxTopic] = useState<string>("");
  const [rxBook, setRxBook] = useState<string>("");
  const [rxQuestions, setRxQuestions] = useState<string>("30");

  const student = db?.students.find((s) => s.id === studentId);

  const studentResults = useMemo(() => {
    if (!db) return [];
    return db.examResults
      .filter((r) => r.studentId === studentId)
      .sort((a, b) => a.examDate.localeCompare(b.examDate));
  }, [db, studentId]);

  const studentTasks = useMemo(() => {
    if (!db) return [];
    return db.weeklyTasks.filter((t) => t.studentId === studentId);
  }, [db, studentId]);

  const chartData = useMemo(() => {
    return studentResults.map((r) => ({
      examId: r.id,
      label: `${r.examTitle} (${r.examDate.slice(5)})`,
      examTitle: r.examTitle,
      examDate: r.examDate,
      attended: r.attended,
      net: r.attended ? r.totalNet : null,
    }));
  }, [studentResults]);

  const activeExamResult = useMemo(() => {
    if (studentResults.length === 0) return null;
    if (selectedExamId) {
      return studentResults.find((r) => r.id === selectedExamId) || null;
    }
    const attended = studentResults.filter((r) => r.attended);
    return attended[attended.length - 1] || studentResults[0];
  }, [studentResults, selectedExamId]);

  if (loading || !db) {
    return <div className="p-8 text-center text-slate-500">Yükleniyor...</div>;
  }

  if (!student) {
    return (
      <div className="p-8 text-center space-y-3">
        <div className="text-slate-600">Öğrenci bulunamadı.</div>
        <Link href="/students" className="text-indigo-600 underline text-sm">
          Öğrenci listesine dön
        </Link>
      </div>
    );
  }

  const currentNote =
    noteInput !== null ? noteInput : student.urgentStatus.lastCounselorNote;
  const currentParentMessage =
    parentMessageInput !== null ? parentMessageInput : (student.parentMessage || "");

  const topics = Object.values(student.topicSummary);
  const gainedTopics = topics.filter((t) => t.status === "GAINED");
  const regressedTopics = topics.filter((t) => t.status === "REGRESSED");
  const chronicTopics = topics.filter((t) => t.status === "CHRONIC");
  const masteredTopics = topics.filter((t) => t.status === "MASTERED");

  const autoPrescription: PrescriptionItem[] = generateHomeworkPrescription(
    student.topicSummary,
    student.assignedBooks
  ).map((p) => ({
    id: p.topicId,
    subjectName: p.subjectName,
    standardName: p.standardName,
    priority: p.priority,
    reason: p.reason,
    recommendedBook: p.recommendedBook,
    recommendedQuestions: p.recommendedQuestions,
  }));

  const prescription: PrescriptionItem[] =
    student.prescriptionItems !== undefined
      ? student.prescriptionItems
      : autoPrescription;

  const completedCount = studentTasks.filter((t) => t.isCompleted).length;
  const completionRate =
    studentTasks.length > 0
      ? Math.round((completedCount / studentTasks.length) * 100)
      : 0;

  const availableBooksToAdd = db.books.filter(
    (b) =>
      b.curriculumType === student.curriculumType &&
      !student.assignedBooks.some((ab) => ab.bookId === b.id)
  );

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      await fetch(`/api/students/${student.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          counselorNote: currentNote,
          parentMessage: currentParentMessage,
        }),
      });
      await refresh();
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAssignIndividualBook = async () => {
    const bookId = selectedBookToAdd || availableBooksToAdd[0]?.id;
    const book = db.books.find((b) => b.id === bookId);
    if (!book) return;

    const updated = [
      ...student.assignedBooks,
      {
        bookId: book.id,
        title: book.title,
        subjectName: book.subjectName,
        assignedVia: "INDIVIDUAL" as const,
      },
    ];
    await fetch(`/api/students/${student.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignedBooks: updated }),
    });
    setSelectedBookToAdd("");
    await refresh();
  };

  const handleQuickCreateAndAssignBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickBookTitle.trim()) return;
    const createRes = await fetch("/api/books", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: quickBookTitle.trim(),
        subjectName: quickBookSubject,
        curriculumType: student.curriculumType,
      }),
    });
    if (!createRes.ok) return;
    const createdBook = await createRes.json();

    const updated = [
      ...student.assignedBooks,
      {
        bookId: createdBook.id,
        title: createdBook.title,
        subjectName: createdBook.subjectName,
        assignedVia: "INDIVIDUAL" as const,
      },
    ];
    await fetch(`/api/students/${student.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignedBooks: updated }),
    });
    setQuickBookTitle("");
    await refresh();
  };

  const handleRemoveBook = async (bookId: string) => {
    const updated = student.assignedBooks.filter((b) => b.bookId !== bookId);
    await fetch(`/api/students/${student.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignedBooks: updated }),
    });
    await refresh();
  };

  const handleAddPrescriptionItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rxTopic.trim()) return;
    const matchedBook =
      rxBook.trim() ||
      student.assignedBooks.find((b) => b.subjectName === rxSubject)?.title ||
      `${rxSubject} Soru Bankası`;

    const newItem: PrescriptionItem = {
      id: `rx_${Date.now()}`,
      subjectName: rxSubject,
      standardName: rxTopic.trim(),
      priority: "REHBER ÖĞRETMEN EKLEDİ",
      reason: "Manuel reçete",
      recommendedBook: matchedBook,
      recommendedQuestions: Number(rxQuestions || 30),
    };

    const updated = [...prescription, newItem];
    await fetch(`/api/students/${student.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prescriptionItems: updated }),
    });
    setRxTopic("");
    setRxBook("");
    await refresh();
  };

  const handleRemovePrescriptionItem = async (id: string) => {
    const updated = prescription.filter((item) => item.id !== id);
    await fetch(`/api/students/${student.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prescriptionItems: updated }),
    });
    await refresh();
  };

  const handleResetPrescription = async () => {
    await fetch(`/api/students/${student.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prescriptionItems: autoPrescription }),
    });
    await refresh();
  };

  const handleToggleTask = async (taskId: string) => {
    await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    await refresh();
  };

  const handleDeleteTask = async (taskId: string) => {
    await fetch(`/api/tasks/${taskId}`, { method: "DELETE" });
    await refresh();
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTopic.trim()) return;
    await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentId: student.id,
        weekStartDate: "2026-11-30",
        dayOfWeek: newTaskDay,
        subjectName: newTaskSubject,
        standardTopicName: newTaskTopic.trim(),
        bookTitle:
          newTaskBook.trim() ||
          student.assignedBooks.find((b) => b.subjectName === newTaskSubject)
            ?.title ||
          `${newTaskSubject} Soru Bankası`,
        targetQuestions: Number(newTaskQuestions || 30),
        isCompleted: false,
        isCarriedOver: false,
      }),
    });
    setNewTaskTopic("");
    await refresh();
  };

  const handleAddPrescriptionToPlan = async () => {
    for (let i = 0; i < prescription.length; i++) {
      const p = prescription[i];
      await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: student.id,
          weekStartDate: "2026-11-30",
          dayOfWeek: ((i % 7) + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7,
          subjectName: p.subjectName,
          standardTopicName: p.standardName,
          bookTitle: p.recommendedBook,
          targetQuestions: p.recommendedQuestions,
          isCompleted: false,
          isCarriedOver: false,
        }),
      });
    }
    await refresh();
  };

  const handleCarryOver = async () => {
    await fetch("/api/tasks/carry-over", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentId: student.id,
        fromWeekStartDate: "2026-11-30",
        toWeekStartDate: "2026-12-07",
      }),
    });
    await refresh();
  };

  const handleGenerateParentMessage = async () => {
    setGeneratingParentMsg(true);
    try {
      const examSummaries = studentResults
        .filter((r) => r.attended)
        .map((r) => `${r.examTitle}: ${r.totalNet} Net`);
      const res = await fetch("/api/parser/parent-message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: student.fullName,
          className: student.className,
          examSummaries,
          gainedTopics: gainedTopics.map((t) => t.standardName),
          regressedTopics: regressedTopics.map((t) => t.standardName),
          chronicTopics: chronicTopics.map((t) => t.standardName),
          hwRate: completionRate,
          counselorNote: currentNote,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setParentMessageInput(data.message || "");
      }
    } finally {
      setGeneratingParentMsg(false);
    }
  };

  const handleCopyParentMessage = async () => {
    if (!currentParentMessage.trim()) return;
    await navigator.clipboard.writeText(currentParentMessage);
    setCopiedParentMsg(true);
    setTimeout(() => setCopiedParentMsg(false), 2500);
  };

  const handlePrintReport = () => {
    setShowReportPreview(true);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  return (
    <div className="space-y-6">
      {/* Top Bar (no-print) */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() =>
              window.history.length > 1 ? router.back() : router.push("/students")
            }
            className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 cursor-pointer"
            title="Geri Dön"
          >
            <ArrowLeft className="w-4 h-4 text-slate-600" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-900">
                {student.fullName}
              </h1>
              <span className="px-2.5 py-0.5 text-xs font-semibold rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                {student.className} • No: {student.studentNo}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Müfredat: {db.curriculum[student.curriculumType]?.label} • Ödev Tamamlama: %{completionRate}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowReportPreview((p) => !p)}
            className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium cursor-pointer"
          >
            {showReportPreview ? "Kokpite Dön" : "A4 Karne Önizleme"}
          </button>
          <button
            onClick={handlePrintReport}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Veli Karnesi Oluştur (A4 Yazdır / PDF)
          </button>
        </div>
      </div>

      {/* Print-only or toggled A4 Report Card */}
      <div className={showReportPreview ? "block" : "hidden print:block"}>
        <A4ReportCard
          student={student}
          results={studentResults}
          tasks={studentTasks}
          counselorNote={currentNote}
          parentMessage={currentParentMessage}
        />
      </div>

      {/* Interactive Cockpit (hidden when printing) */}
      <div className={`no-print space-y-6 ${showReportPreview ? "hidden" : ""}`}>
        {/* 1. Interactive Net Progress Chart + Exam Detail Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-slate-900">
                  Net Gelişim Grafiği
                </h2>
                <p className="text-xs text-slate-500">
                  Girilmeyen sınavlar 0 olarak gösterilmez, kesikli/atlamalı geçilir. Detay için sınav noktasına veya aşağıdaki butonlara tıklayın.
                </p>
              </div>
            </div>

            <div className="h-64 w-full">
              {chartData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-sm text-slate-400">
                  Henüz deneme sınavı verisi yok.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={chartData}
                    margin={{ top: 10, right: 20, left: 0, bottom: 5 }}
                    onClick={(state) => {
                      const idx = state?.activeTooltipIndex;
                      if (typeof idx === "number" && chartData[idx]) {
                        setSelectedExamId(chartData[idx].examId);
                      }
                    }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, "auto"]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line
                      type="monotone"
                      dataKey="net"
                      name="Toplam Net"
                      stroke="#4f46e5"
                      strokeWidth={3}
                      connectNulls={true}
                      strokeDasharray="4 2"
                      dot={{ r: 5, fill: "#4f46e5" }}
                      activeDot={{ r: 7 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Exam Quick Switcher */}
            <div className="flex flex-wrap gap-2 pt-1">
              {studentResults.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setSelectedExamId(r.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer ${
                    activeExamResult?.id === r.id
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {r.examTitle}:{" "}
                  {r.attended ? `${r.totalNet} Net` : "Girmedi"}
                </button>
              ))}
            </div>
          </div>

          {/* Clicked Exam Detail Panel */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
            <h2 className="font-bold text-slate-900">
              Seçili Deneme Detayı
            </h2>
            {!activeExamResult ? (
              <p className="text-sm text-slate-500">Deneme seçilmedi.</p>
            ) : !activeExamResult.attended ? (
              <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm">
                <strong>{activeExamResult.examTitle}</strong> sınavına öğrenci
                katılmadı (`attended: false`). Grafikte kesikli atlama ile
                gösterildi.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {activeExamResult.examTitle}
                    </div>
                    <div className="text-xs text-slate-500">
                      {activeExamResult.examDate}
                    </div>
                  </div>
                  <div className="text-lg font-bold text-indigo-600">
                    {activeExamResult.totalNet} Net
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] text-slate-400">
                    Tüm konuları görmek için ders adına tıklayın:
                  </div>
                  {Object.entries(activeExamResult.subjectScores).map(
                    ([subj, sc]) => {
                      const isExpanded = !!expandedSubjects[subj];
                      const curriculumSubj = db.curriculum[
                        student.curriculumType
                      ]?.subjects.find(
                        (s) => s.name.toLowerCase() === subj.toLowerCase()
                      );
                      const subjTopicDetails =
                        activeExamResult.topicDetails.filter(
                          (td) =>
                            td.subjectName.toLowerCase() === subj.toLowerCase()
                        );

                      return (
                        <div
                          key={subj}
                          className="border border-slate-100 rounded-lg overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSubjects((prev) => ({
                                ...prev,
                                [subj]: !prev[subj],
                              }))
                            }
                            className="w-full flex items-center justify-between text-xs px-2.5 py-2 hover:bg-slate-50 cursor-pointer text-left"
                          >
                            <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5 text-indigo-600" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                              )}
                              {subj}
                            </span>
                            <span className="text-slate-600">
                              {sc.correct}D {sc.wrong}Y {sc.empty}B →{" "}
                              <strong className="text-slate-900">
                                {sc.net}
                              </strong>
                            </span>
                          </button>

                          {isExpanded && (
                            <div className="bg-slate-50 px-3 py-2 border-t border-slate-100 space-y-1 max-h-48 overflow-y-auto">
                              {curriculumSubj ? (
                                curriculumSubj.topics.map((ct) => {
                                  const match = subjTopicDetails.find(
                                    (td) =>
                                      td.topicId === ct.topicId ||
                                      td.standardName.toLowerCase() ===
                                        ct.standardName.toLowerCase()
                                  );
                                  return (
                                    <div
                                      key={ct.topicId}
                                      className="text-[11px] flex items-center justify-between gap-2 py-0.5"
                                    >
                                      <span className="text-slate-700">
                                        {ct.order}. {ct.standardName}
                                      </span>
                                      {match ? (
                                        <span className="shrink-0 font-mono font-semibold text-slate-900">
                                          {match.correct}D / {match.wrong}Y /{" "}
                                          {match.empty}B
                                        </span>
                                      ) : (
                                        <span className="shrink-0 text-[10px] text-slate-400">
                                          Veri yok
                                        </span>
                                      )}
                                    </div>
                                  );
                                })
                              ) : subjTopicDetails.length > 0 ? (
                                subjTopicDetails.map((td, idx) => (
                                  <div
                                    key={idx}
                                    className="text-[11px] flex justify-between py-0.5"
                                  >
                                    <span>{td.standardName}</span>
                                    <span className="font-mono">
                                      {td.correct}D/{td.wrong}Y/{td.empty}B
                                    </span>
                                  </div>
                                ))
                              ) : (
                                <div className="text-[11px] text-slate-400">
                                  Bu ders için konu detayı bulunamadı.
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    }
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 2. 4'lü Konu Bazlı Gelişim Matrisi */}
        <div className="space-y-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              4&apos;lü Konu Bazlı Gelişim Matrisi (Yanlış vs. Boş Ayrımlı)
            </h2>
            <p className="text-xs text-slate-500">
              Yanlış (dikkat / kavram yanılgısı) ve Boş (konu eksiği) sayıları ayrı ayrı gösterilir.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Kazanılan */}
            <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-4 space-y-2.5">
              <div className="font-bold text-emerald-900 text-sm">
                Kazanılan Konular (Y/B → D)
              </div>
              {gainedTopics.length === 0 ? (
                <p className="text-xs text-emerald-700/70">Kayıt yok.</p>
              ) : (
                gainedTopics.map((t) => (
                  <div
                    key={t.topicId}
                    className="bg-white p-2.5 rounded-lg border border-emerald-100 text-xs space-y-1"
                  >
                    <div className="font-semibold text-slate-900">
                      {t.standardName}
                    </div>
                    <div className="text-slate-500">{t.subjectName}</div>
                    <div className="flex gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700">
                        {t.totalWrong} Yanlış
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700">
                        {t.totalEmpty} Boş
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Gerileyen */}
            <div className="bg-rose-50/60 border border-rose-200 rounded-xl p-4 space-y-2.5">
              <div className="font-bold text-rose-900 text-sm">
                Gerileyen Konular (D → Y/B)
              </div>
              {regressedTopics.length === 0 ? (
                <p className="text-xs text-rose-700/70">Kayıt yok.</p>
              ) : (
                regressedTopics.map((t) => (
                  <div
                    key={t.topicId}
                    className="bg-white p-2.5 rounded-lg border border-rose-100 text-xs space-y-1"
                  >
                    <div className="font-semibold text-slate-900">
                      {t.standardName}
                    </div>
                    <div className="text-slate-500">{t.subjectName}</div>
                    <div className="flex gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-medium">
                        {t.totalWrong} Yanlış
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 font-medium">
                        {t.totalEmpty} Boş
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Kronik */}
            <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-4 space-y-2.5">
              <div className="font-bold text-amber-900 text-sm">
                Kronik Hata (2+ Üst Üste)
              </div>
              {chronicTopics.length === 0 ? (
                <p className="text-xs text-amber-700/70">Kayıt yok.</p>
              ) : (
                chronicTopics.map((t) => (
                  <div
                    key={t.topicId}
                    className="bg-white p-2.5 rounded-lg border border-amber-100 text-xs space-y-1"
                  >
                    <div className="font-semibold text-slate-900">
                      {t.standardName}
                    </div>
                    <div className="text-slate-500">{t.subjectName}</div>
                    <div className="flex gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-medium">
                        {t.totalWrong} Yanlış
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 font-medium">
                        {t.totalEmpty} Boş
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Tam Hakimiyet */}
            <div className="bg-indigo-50/60 border border-indigo-200 rounded-xl p-4 space-y-2.5">
              <div className="font-bold text-indigo-900 text-sm">
                Tam Hakimiyet (%100 Doğru)
              </div>
              {masteredTopics.length === 0 ? (
                <p className="text-xs text-indigo-700/70">Kayıt yok.</p>
              ) : (
                masteredTopics.map((t) => (
                  <div
                    key={t.topicId}
                    className="bg-white p-2.5 rounded-lg border border-indigo-100 text-xs space-y-1"
                  >
                    <div className="font-semibold text-slate-900">
                      {t.standardName}
                    </div>
                    <div className="text-slate-500">{t.subjectName}</div>
                    <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium">
                      {t.totalCorrect} Doğru • 0 Hata
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* 3. Smart Homework Prescription & Books */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Smart Prescription */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-500" />
                Akıllı Eksik Konu Ödev Reçetesi
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetPrescription}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 text-xs font-medium flex items-center gap-1 cursor-pointer"
                  title="Otomatik Önerileri Yenile"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Otomatik Öner
                </button>
                {prescription.length > 0 && (
                  <button
                    type="button"
                    onClick={handleAddPrescriptionToPlan}
                    className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold cursor-pointer"
                  >
                    + Reçeteyi Programa Aktar
                  </button>
                )}
              </div>
            </div>

            {/* Add Custom Prescription Item */}
            <form
              onSubmit={handleAddPrescriptionItem}
              className="flex flex-wrap gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200"
            >
              <select
                value={rxSubject}
                onChange={(e) => setRxSubject(e.target.value)}
                className="px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              >
                {(db.curriculum[student.curriculumType]?.subjects || []).map(
                  (subj) => (
                    <option key={subj.subjectId} value={subj.name}>
                      {subj.name}
                    </option>
                  )
                )}
              </select>
              <input
                type="text"
                required
                placeholder="Konu adı..."
                value={rxTopic}
                onChange={(e) => setRxTopic(e.target.value)}
                className="flex-1 min-w-[120px] px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              />
              <input
                type="text"
                placeholder="Kitap (opsiyonel)"
                value={rxBook}
                onChange={(e) => setRxBook(e.target.value)}
                className="w-32 px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              />
              <input
                type="number"
                min={5}
                value={rxQuestions}
                onChange={(e) => setRxQuestions(e.target.value)}
                className="w-16 px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              />
              <button
                type="submit"
                className="px-2.5 py-1.5 rounded-md bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Ekle
              </button>
            </form>

            {prescription.length === 0 ? (
              <p className="text-sm text-slate-500">
                Reçetede henüz ödev yok. Yukarıdan kendiniz ekleyebilir veya &quot;Otomatik Öner&quot; butonunu kullanabilirsiniz.
              </p>
            ) : (
              <div className="space-y-2.5">
                {prescription.map((p) => (
                  <div
                    key={p.id}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {p.subjectName} — {p.standardName}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-semibold">
                          {p.recommendedQuestions} Soru
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemovePrescriptionItem(p.id)}
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Reçeteden Çıkar"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="text-slate-600">
                      Sebep: {p.reason} • Kitap:{" "}
                      <strong>{p.recommendedBook}</strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Individual Books */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
            <div className="font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-indigo-600" />
              Öğrenciye Tanımlı Soru Bankaları
            </div>

            {availableBooksToAdd.length > 0 && (
              <div className="flex gap-2">
                <select
                  value={selectedBookToAdd || availableBooksToAdd[0]?.id}
                  onChange={(e) => setSelectedBookToAdd(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {availableBooksToAdd.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title} ({b.subjectName})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAssignIndividualBook}
                  className="px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  + Listeden Ata
                </button>
              </div>
            )}

            {/* Quick Create & Assign New Book */}
            <form
              onSubmit={handleQuickCreateAndAssignBook}
              className="flex flex-wrap gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200"
            >
              <input
                type="text"
                required
                placeholder="Yeni kitap adı yazıp ata..."
                value={quickBookTitle}
                onChange={(e) => setQuickBookTitle(e.target.value)}
                className="flex-1 min-w-[150px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              />
              <select
                value={quickBookSubject}
                onChange={(e) => setQuickBookSubject(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              >
                {(db.curriculum[student.curriculumType]?.subjects || []).map(
                  (subj) => (
                    <option key={subj.subjectId} value={subj.name}>
                      {subj.name}
                    </option>
                  )
                )}
              </select>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-md bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Oluştur & Ata
              </button>
            </form>

            <div className="divide-y divide-slate-100">
              {student.assignedBooks.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Henüz kitap atanmamış.
                </p>
              ) : (
                student.assignedBooks.map((b) => (
                  <div
                    key={b.bookId}
                    className="py-2.5 flex items-center justify-between text-sm"
                  >
                    <div>
                      <div className="font-medium text-slate-900">
                        {b.title}
                      </div>
                      <div className="text-xs text-slate-500">
                        {b.subjectName} •{" "}
                        {b.assignedVia === "CLASS_BULK"
                          ? "Sınıf Toplu Atama"
                          : "Bireysel Atama"}
                      </div>
                    </div>
                    <button
                      onClick={() => handleRemoveBook(b.bookId)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                      title="Kitabı Çıkar"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* 4. Gün Gün Haftalık Ödev Çizelgesi & Devretme */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <CalendarDays className="w-5 h-5 text-indigo-600" />
                Gün Gün Haftalık Ödev Çizelgesi (Tamamlama: %{completionRate})
              </h2>
              <p className="text-xs text-slate-500">
                Tamamlanmayan görevler silinmez; &quot;Devreden Görev&quot; olarak sonraki haftaya aktarılabilir.
              </p>
            </div>
            <button
              onClick={handleCarryOver}
              className="px-3.5 py-2 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowRightCircle className="w-4 h-4" />
              Tamamlanmayanları Gelecek Haftaya Devret
            </button>
          </div>

          {/* Add Task Form */}
          <form
            onSubmit={handleAddTask}
            className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200"
          >
            <select
              value={newTaskDay}
              onChange={(e) => setNewTaskDay(Number(e.target.value))}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              {DAYS.map((d) => (
                <option key={d.day} value={d.day}>
                  {d.label}
                </option>
              ))}
            </select>
            <select
              value={newTaskSubject}
              onChange={(e) => setNewTaskSubject(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              {(db.curriculum[student.curriculumType]?.subjects || []).map(
                (subj) => (
                  <option key={subj.subjectId} value={subj.name}>
                    {subj.name}
                  </option>
                )
              )}
            </select>
            <input
              type="text"
              required
              placeholder="Konu adı..."
              value={newTaskTopic}
              onChange={(e) => setNewTaskTopic(e.target.value)}
              className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            />
            <input
              type="text"
              placeholder="Kitap (opsiyonel)"
              value={newTaskBook}
              onChange={(e) => setNewTaskBook(e.target.value)}
              className="w-44 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            />
            <input
              type="number"
              min={5}
              value={newTaskQuestions}
              onChange={(e) => setNewTaskQuestions(e.target.value)}
              className="w-20 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-md bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Görev Ekle
            </button>
          </form>

          {/* 7-Day Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
            {DAYS.map((d) => {
              const dayTasks = studentTasks.filter(
                (t) => t.dayOfWeek === d.day
              );
              return (
                <div
                  key={d.day}
                  className="rounded-lg border border-slate-200 bg-slate-50/50 p-2.5 space-y-2 min-h-[140px]"
                >
                  <div className="text-xs font-bold text-slate-700 border-b border-slate-200 pb-1">
                    {d.label}
                  </div>
                  {dayTasks.length === 0 ? (
                    <div className="text-[11px] text-slate-400 italic">
                      Görev yok
                    </div>
                  ) : (
                    dayTasks.map((t) => (
                      <div
                        key={t.id}
                        className={`p-2 rounded border text-[11px] space-y-1 ${
                          t.isCompleted
                            ? "bg-emerald-50/70 border-emerald-200"
                            : t.isCarriedOver
                            ? "bg-amber-50 border-amber-300"
                            : "bg-white border-slate-200"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <button
                            onClick={() => handleToggleTask(t.id)}
                            className="flex items-start gap-1 text-left cursor-pointer"
                          >
                            {t.isCompleted ? (
                              <CheckSquare className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            ) : (
                              <Square className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                            )}
                            <span
                              className={`font-semibold ${
                                t.isCompleted
                                  ? "line-through text-slate-400"
                                  : "text-slate-800"
                              }`}
                            >
                              {t.subjectName}
                            </span>
                          </button>
                          <button
                            onClick={() => handleDeleteTask(t.id)}
                            className="text-slate-300 hover:text-rose-500 cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                        <div className="text-slate-600 leading-tight">
                          {t.standardTopicName}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {t.targetQuestions} soru • {t.bookTitle}
                        </div>
                        {t.isCarriedOver && (
                          <span className="inline-block px-1.5 py-0.5 rounded bg-amber-200/70 text-amber-900 font-semibold text-[9px]">
                            Devreden Görev
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 5. Rehberlikçi Notu */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900">
              Rehberlikçi Değerlendirme Notu (Veli Karnesinde Görünür)
            </h2>
            <button
              onClick={handleSaveProfile}
              disabled={savingProfile}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {savingProfile ? "Kaydediliyor..." : "Notu Kaydet"}
            </button>
          </div>
          <textarea
            rows={3}
            value={currentNote}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="Öğrenciyle yapılan görüşme özeti ve veliye iletilecek rehberlik notu..."
            className="w-full p-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20"
          />
        </div>

        {/* 6. AI Veli Bilgilendirme Mesajı (Düzenlenebilir + Karnede & WhatsApp'ta Kullanılabilir) */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-teal-700" />
                AI Veli Bilgilendirme Mesajı (Düzenlenebilir)
              </h2>
              <p className="text-xs text-slate-500">
                Öğrencinin deneme gelişimi ve eksik konularına göre veliye gönderilecek mesaj taslağı üretir; dilediğiniz gibi düzenleyip karneyle yazdırabilir veya kopyalayabilirsiniz.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleGenerateParentMessage}
                disabled={generatingParentMsg}
                className="px-3.5 py-2 rounded-lg bg-teal-800 hover:bg-teal-900 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {generatingParentMsg ? "AI Yazıyor..." : "AI ile Veli Mesajı Oluştur"}
              </button>
              <button
                type="button"
                onClick={handleCopyParentMessage}
                disabled={!currentParentMessage.trim()}
                className="px-3 py-2 rounded-lg bg-stone-100 hover:bg-stone-200 disabled:opacity-40 text-stone-800 text-xs font-semibold cursor-pointer"
              >
                {copiedParentMsg ? "Kopyalandı!" : "Mesajı Kopyala"}
              </button>
              <button
                type="button"
                onClick={handleSaveProfile}
                disabled={savingProfile}
                className="px-3.5 py-2 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {savingProfile ? "Kaydediliyor..." : "Mesajı Kaydet"}
              </button>
            </div>
          </div>
          <textarea
            rows={4}
            value={currentParentMessage}
            onChange={(e) => setParentMessageInput(e.target.value)}
            placeholder="Sayın Velimiz, ..."
            className="w-full p-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20"
          />
        </div>
      </div>
    </div>
  );
}
