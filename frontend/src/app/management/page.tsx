"use client";

import React, { useState } from "react";
import { BookOpen, CheckCircle2, Layers, Plus, Send } from "lucide-react";
import { useAppData } from "@/context/AppDataContext";
import { CurriculumType } from "@/types/domain";

export default function ManagementPage() {
  const { db, loading, refresh } = useAppData();

  const [className, setClassName] = useState("");
  const [classCurriculum, setClassCurriculum] =
    useState<CurriculumType>("LGS_8");

  const [bookTitle, setBookTitle] = useState("");
  const [bookSubject, setBookSubject] = useState("Matematik");
  const [bookCurriculum, setBookCurriculum] =
    useState<CurriculumType>("LGS_8");

  const [bulkMessage, setBulkMessage] = useState<string | null>(null);

  if (loading || !db) {
    return <div className="p-8 text-center text-slate-500">Yükleniyor...</div>;
  }

  const curriculumOptions = Object.values(db.curriculum);

  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!className.trim()) return;
    const curr = db.curriculum[classCurriculum];
    await fetch("/api/classes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: className.trim(),
        gradeLevel: curr.gradeLevel,
        curriculumType: classCurriculum,
      }),
    });
    setClassName("");
    await refresh();
  };

  const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookTitle.trim()) return;
    await fetch("/api/books", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: bookTitle.trim(),
        subjectName: bookSubject,
        curriculumType: bookCurriculum,
      }),
    });
    setBookTitle("");
    await refresh();
  };

  const handleBulkAssign = async (
    bookId: string,
    curriculumType: CurriculumType,
    label: string
  ) => {
    const res = await fetch("/api/books/bulk-assign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookId, curriculumType }),
    });
    if (res.ok) {
      const data = await res.json();
      setBulkMessage(
        `${label} düzeyindeki ${data.updatedCount} öğrenciye kitap toplu olarak atandı.`
      );
      await refresh();
      setTimeout(() => setBulkMessage(null), 4000);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Sınıflar & Soru Bankası Yönetimi
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          5., 6., 7. ve 8. sınıf şubelerini tanımlayın ve soru bankalarını tek tıkla tüm sınıf düzeyine toplu atayın.
        </p>
      </div>

      {bulkMessage && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          {bulkMessage}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Classes */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <Layers className="w-5 h-5 text-indigo-600" />
            Sınıf / Şube Tanımları
          </div>

          <form onSubmit={handleAddClass} className="flex flex-wrap gap-2">
            <input
              type="text"
              required
              placeholder="Örn: 5-B, 6-B, 8-C"
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              className="flex-1 min-w-[140px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <select
              value={classCurriculum}
              onChange={(e) =>
                setClassCurriculum(e.target.value as CurriculumType)
              }
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {curriculumOptions.map((c) => (
                <option key={c.curriculumType} value={c.curriculumType}>
                  {c.label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Ekle
            </button>
          </form>

          <div className="divide-y divide-slate-100">
            {db.classes.map((cls) => {
              const count = db.students.filter(
                (s) => s.classId === cls.id
              ).length;
              return (
                <div
                  key={cls.id}
                  className="py-2.5 flex items-center justify-between text-sm"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">{cls.name}</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                      {db.curriculum[cls.curriculumType]?.label ??
                        cls.curriculumType}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500">
                    {count} Öğrenci
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Books */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <BookOpen className="w-5 h-5 text-indigo-600" />
            Soru Bankası Ekle & Toplu Ata
          </div>

          <form onSubmit={handleAddBook} className="space-y-2">
            <input
              type="text"
              required
              placeholder="Örn: Fenomen 5. Sınıf Matematik Soru Bankası"
              value={bookTitle}
              onChange={(e) => setBookTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <div className="flex flex-wrap gap-2">
              <select
                value={bookCurriculum}
                onChange={(e) =>
                  setBookCurriculum(e.target.value as CurriculumType)
                }
                className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {curriculumOptions.map((c) => (
                  <option key={c.curriculumType} value={c.curriculumType}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                value={bookSubject}
                onChange={(e) => setBookSubject(e.target.value)}
                className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {(db.curriculum[bookCurriculum]?.subjects || []).map((subj) => (
                  <option key={subj.subjectId} value={subj.name}>
                    {subj.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Kitap Ekle
              </button>
            </div>
          </form>

          <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
            {db.books.map((book) => {
              const currLabel =
                db.curriculum[book.curriculumType]?.label ??
                book.curriculumType;
              return (
                <div
                  key={book.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {book.title}
                    </div>
                    <div className="text-xs text-slate-500">
                      {book.subjectName} • {currLabel}
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      handleBulkAssign(book.id, book.curriculumType, currLabel)
                    }
                    className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Tüm {db.curriculum[book.curriculumType]?.gradeLevel}. Sınıflara Toplu Ata
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
