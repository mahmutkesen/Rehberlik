"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { useAppData } from "@/context/AppDataContext";

export default function UrgentDashboardPage() {
  const { db, loading, refresh } = useAppData();
  const [activeTab, setActiveTab] = useState<"urgent" | "resolved" | "all">(
    "urgent"
  );
  const [notesByStudent, setNotesByStudent] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [gradeFilter, setGradeFilter] = useState<string>("ALL");

  const [netDropInput, setNetDropInput] = useState<string>("");
  const [hwThresholdInput, setHwThresholdInput] = useState<string>("");
  const [savingSettings, setSavingSettings] = useState(false);

  if (loading || !db) {
    return (
      <div className="p-8 text-center text-slate-500">
        Veriler yükleniyor...
      </div>
    );
  }

  const urgentStudents = db.students.filter((s) => {
    if (!s.urgentStatus.isUrgent) return false;
    if (gradeFilter !== "ALL") {
      const cls = db.classes.find((c) => c.id === s.classId);
      if (cls && String(cls.gradeLevel) !== gradeFilter) return false;
    }
    return true;
  });

  const filteredAllStudents = db.students.filter((s) => {
    if (gradeFilter !== "ALL") {
      const cls = db.classes.find((c) => c.id === s.classId);
      if (cls && String(cls.gradeLevel) !== gradeFilter) return false;
    }
    return true;
  });

  const handleMoveCategory = async (
    studentId: string,
    targetCategory: "URGENT" | "RESOLVED" | "NORMAL"
  ) => {
    setSavingId(studentId);
    try {
      await fetch("/api/counseling/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId,
          targetCategory,
          note: notesByStudent[studentId] || "",
        }),
      });
      await refresh();
    } finally {
      setSavingId(null);
    }
  };

  const handleResolve = async (studentId: string) => {
    setSavingId(studentId);
    try {
      await fetch("/api/counseling/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId,
          counselorNote: notesByStudent[studentId] || "",
        }),
      });
      await refresh();
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await fetch("/api/state", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settings: {
            netDropThreshold: Number(
              netDropInput || db.settings.netDropThreshold
            ),
            homeworkCompletionThreshold: Number(
              hwThresholdInput || db.settings.homeworkCompletionThreshold
            ),
          },
        }),
      });
      await refresh();
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Acil Görüşülmesi Gerekenler Panosu
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Net düşüşü, düşük ödev tamamlama oranı veya gerileyen konulara göre otomatik tespit edilen öğrenciler.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          >
            <option value="ALL">Tüm Sınıflar (5-8)</option>
            <option value="5">5. Sınıflar</option>
            <option value="6">6. Sınıflar</option>
            <option value="7">7. Sınıflar</option>
            <option value="8">8. Sınıflar</option>
          </select>
          <Link
            href="/pdf-upload"
            className="px-4 py-2 text-sm font-medium rounded-lg bg-stone-900 text-white hover:bg-stone-800 transition-colors"
          >
            + Deneme PDF Yükle
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="w-11 h-11 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">
              Acil Görüşülecek
            </div>
            <div className="text-2xl font-bold text-rose-600">
              {db.students.filter((s) => s.urgentStatus.isUrgent).length}
            </div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="w-11 h-11 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">
              Görüşülen Kayıt
            </div>
            <div className="text-2xl font-bold text-slate-900">
              {db.counselingLogs.length}
            </div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="w-11 h-11 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">
              Toplam Öğrenci
            </div>
            <div className="text-2xl font-bold text-slate-900">
              {db.students.length}
            </div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="w-11 h-11 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
            <ClipboardList className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">
              Kayıtlı Deneme
            </div>
            <div className="text-2xl font-bold text-slate-900">
              {db.exams.length}
            </div>
          </div>
        </div>
      </div>

      {/* Threshold Settings Bar */}
      <form
        onSubmit={handleSaveThresholds}
        className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center gap-4 text-sm"
      >
        <div className="flex items-center gap-2 font-medium text-slate-700">
          <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
          <span>Otomatik Uyarı Eşikleri:</span>
        </div>
        <label className="flex items-center gap-2 text-slate-600">
          <span>Net Düşüş Eşiği (≥):</span>
          <input
            type="number"
            step="0.5"
            min="1"
            max="30"
            defaultValue={db.settings.netDropThreshold}
            onChange={(e) => setNetDropInput(e.target.value)}
            className="w-20 px-2.5 py-1 border border-slate-300 rounded-md text-slate-900"
          />
        </label>
        <label className="flex items-center gap-2 text-slate-600">
          <span>Ödev Tamamlama Alt Sınırı (%):</span>
          <input
            type="number"
            min="10"
            max="100"
            defaultValue={db.settings.homeworkCompletionThreshold}
            onChange={(e) => setHwThresholdInput(e.target.value)}
            className="w-20 px-2.5 py-1 border border-slate-300 rounded-md text-slate-900"
          />
        </label>
        <button
          type="submit"
          disabled={savingSettings}
          className="px-3 py-1.5 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer"
        >
          {savingSettings ? "Uygulanıyor..." : "Eşikleri Güncelle"}
        </button>
      </form>

      {/* Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="border-b border-slate-200 flex flex-wrap">
          <button
            onClick={() => setActiveTab("urgent")}
            className={`px-5 py-3.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === "urgent"
                ? "border-rose-600 text-rose-600 bg-rose-50/40"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Acil Görüşülecekler ({urgentStudents.length})
          </button>
          <button
            onClick={() => setActiveTab("resolved")}
            className={`px-5 py-3.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === "resolved"
                ? "border-emerald-600 text-emerald-700 bg-emerald-50/40"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Görüşülenler ({db.counselingLogs.length})
          </button>
          <button
            onClick={() => setActiveTab("all")}
            className={`px-5 py-3.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === "all"
                ? "border-indigo-600 text-indigo-700 bg-indigo-50/40"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Tüm Öğrenciler ({filteredAllStudents.length})
          </button>
        </div>

        {activeTab === "urgent" ? (
          <div className="divide-y divide-slate-200">
            {urgentStudents.length === 0 ? (
              <div className="p-10 text-center text-slate-500">
                <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                <div className="font-medium text-slate-700">
                  Acil görüşülmesi gereken öğrenci bulunmuyor.
                </div>
                <div className="text-xs mt-1">
                  Yeni deneme PDF&apos;i yüklendiğinde veya ödev oranları düştüğünde liste otomatik güncellenir.
                </div>
              </div>
            ) : (
              urgentStudents.map((stu) => (
                <div
                  key={stu.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/60"
                >
                  <div className="space-y-2">
                    <div className="flex items-center gap-3">
                      <Link
                        href={`/students/${stu.id}`}
                        className="text-base font-bold text-slate-900 hover:text-indigo-600 flex items-center gap-1.5"
                      >
                        {stu.fullName}
                        <ArrowRight className="w-4 h-4 text-slate-400" />
                      </Link>
                      <span className="px-2 py-0.5 text-xs font-semibold rounded bg-slate-100 text-slate-700">
                        {stu.className} • No: {stu.studentNo}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {stu.urgentStatus.reasons.map((reason, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200"
                        >
                          <AlertTriangle className="w-3 h-3" />
                          {reason}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 lg:w-[430px]">
                    <input
                      type="text"
                      placeholder="Görüşme notu / verilen ödev özeti..."
                      value={notesByStudent[stu.id] ?? ""}
                      onChange={(e) =>
                        setNotesByStudent((prev) => ({
                          ...prev,
                          [stu.id]: e.target.value,
                        }))
                      }
                      className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      onClick={() => handleResolve(stu.id)}
                      disabled={savingId === stu.id}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {savingId === stu.id ? "Kaydediliyor..." : "Görüşüldü"}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : activeTab === "resolved" ? (
          <div className="divide-y divide-slate-200">
            {db.counselingLogs.length === 0 ? (
              <div className="p-10 text-center text-slate-500">
                Henüz tamamlanmış görüşme kaydı yok.
              </div>
            ) : (
              db.counselingLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/students/${log.studentId}`}
                        className="font-bold text-slate-900 hover:text-indigo-600"
                      >
                        {log.studentName}
                      </Link>
                      <span className="px-2 py-0.5 text-xs font-medium rounded bg-slate-100 text-slate-700">
                        {log.className}
                      </span>
                      <span className="text-xs text-slate-400">
                        {new Date(log.resolvedAt).toLocaleString("tr-TR")}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700">
                      <span className="font-medium">Not:</span>{" "}
                      {log.counselorNote}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {log.triggerReasons.map((r, i) => (
                        <span
                          key={i}
                          className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600"
                        >
                          {r}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 self-start sm:self-center">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Görüşüldü
                    </span>
                    <button
                      onClick={() => handleMoveCategory(log.studentId, "URGENT")}
                      className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 text-xs font-medium cursor-pointer"
                    >
                      Acil&apos;e Al
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredAllStudents.map((stu) => {
              const statusLabel = stu.urgentStatus.isUrgent
                ? "Acil Görüşülecek"
                : stu.urgentStatus.lastResolvedAt
                ? "Görüşüldü"
                : "Normal";

              const statusBadgeClass = stu.urgentStatus.isUrgent
                ? "bg-rose-50 text-rose-700 border-rose-200"
                : stu.urgentStatus.lastResolvedAt
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-slate-100 text-slate-700 border-slate-200";

              return (
                <div
                  key={stu.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/60"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/students/${stu.id}`}
                        className="text-base font-bold text-slate-900 hover:text-indigo-600 flex items-center gap-1"
                      >
                        {stu.fullName}
                        <ArrowRight className="w-4 h-4 text-slate-400" />
                      </Link>
                      <span className="px-2 py-0.5 text-xs font-semibold rounded bg-slate-100 text-slate-700">
                        {stu.className} • No: {stu.studentNo}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 text-xs font-semibold rounded-full border ${statusBadgeClass}`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                    {stu.urgentStatus.reasons.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {stu.urgentStatus.reasons.map((r, i) => (
                          <span
                            key={i}
                            className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600"
                          >
                            {r}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      placeholder="Not / sebep (opsiyonel)..."
                      value={notesByStudent[stu.id] ?? ""}
                      onChange={(e) =>
                        setNotesByStudent((prev) => ({
                          ...prev,
                          [stu.id]: e.target.value,
                        }))
                      }
                      className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-48"
                    />
                    <button
                      onClick={() => handleMoveCategory(stu.id, "URGENT")}
                      disabled={savingId === stu.id || stu.urgentStatus.isUrgent}
                      className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-rose-700 border border-rose-200 text-xs font-semibold cursor-pointer"
                    >
                      Acil&apos;e Aktar
                    </button>
                    <button
                      onClick={() => handleMoveCategory(stu.id, "RESOLVED")}
                      disabled={savingId === stu.id}
                      className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 text-emerald-700 border border-emerald-200 text-xs font-semibold cursor-pointer"
                    >
                      Görüşüldü
                    </button>
                    <button
                      onClick={() => handleMoveCategory(stu.id, "NORMAL")}
                      disabled={savingId === stu.id}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 border border-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      Normal
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
