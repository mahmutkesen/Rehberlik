"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, GitMerge, Plus, Search, Trash2, UserPlus } from "lucide-react";
import { useAppData } from "@/context/AppDataContext";
import { nameSimilarity, normalizeStudentNo } from "@/lib/studentMatcher";

export default function StudentsPage() {
  const { db, loading, refresh, setDb } = useAppData();
  const [search, setSearch] = useState("");
  const [gradeFilter, setGradeFilter] = useState<string>("ALL");
  const [classFilter, setClassFilter] = useState("ALL");

  const [fullName, setFullName] = useState("");
  const [studentNo, setStudentNo] = useState("");
  const [classId, setClassId] = useState("");
  const [creating, setCreating] = useState(false);
  const [newSectionGrade, setNewSectionGrade] = useState<5 | 6 | 7 | 8>(5);
  const [newSectionLetter, setNewSectionLetter] = useState("B");
  const [creatingSection, setCreatingSection] = useState(false);
  const [dismissedPairs, setDismissedPairs] = useState<Record<string, boolean>>({});
  const [autoMergedNotice, setAutoMergedNotice] = useState<string | null>(null);
  const autoMergingRef = useRef(false);
  const mutationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingMutationsRef = useRef(0);

  const enqueueMutation = (fn: () => Promise<void>) => {
    pendingMutationsRef.current += 1;
    mutationQueueRef.current = mutationQueueRef.current
      .then(fn)
      .catch(() => {})
      .finally(async () => {
        pendingMutationsRef.current -= 1;
        if (pendingMutationsRef.current === 0) {
          await refresh();
        }
      });
  };

  const examCountByStudent = useMemo(() => {
    const counts = new Map<string, number>();
    if (!db) return counts;
    for (const r of db.examResults) {
      if (r.attended) {
        counts.set(r.studentId, (counts.get(r.studentId) || 0) + 1);
      }
    }
    return counts;
  }, [db]);

  const { duplicatePairs, hasAutoMergeable } = useMemo(() => {
    if (!db) return { duplicatePairs: [], hasAutoMergeable: false };
    const noCounts = new Map<string, number>();
    for (const s of db.students) {
      const n = normalizeStudentNo(s.studentNo);
      if (n) noCounts.set(n, (noCounts.get(n) || 0) + 1);
    }

    let autoMergeNeeded = false;
    const pairs: {
      key: string;
      a: (typeof db.students)[0];
      b: (typeof db.students)[0];
      score: number;
      reason: string;
    }[] = [];

    for (let i = 0; i < db.students.length; i++) {
      for (let j = i + 1; j < db.students.length; j++) {
        const a = db.students[i];
        const b = db.students[j];
        const key = `${a.id}_${b.id}`;

        const sim = nameSimilarity(a.fullName, b.fullName);
        const noA = normalizeStudentNo(a.studentNo);
        const noB = normalizeStudentNo(b.studentNo);
        const sameUniqueNo = Boolean(
          noA && noA === noB && (noCounts.get(noA) || 0) <= 3
        );

        // Açık mükerrerler (%88+ isim benzerliği veya aynı No + %65+ isim): otomatik birleştirilecek, sorma!
        if (sim >= 0.88 || (sameUniqueNo && sim >= 0.65)) {
          autoMergeNeeded = true;
          continue;
        }

        if (dismissedPairs[key]) continue;

        // Yalnızca belirsiz / ciddi farklılık olan şüpheli durumları rehberlikçiye sor
        if (sim >= 0.72 || (sameUniqueNo && noCounts.get(noA) === 2)) {
          const pct = Math.round(sim * 100);
          const reason =
            sameUniqueNo && sim < 0.72
              ? `Aynı Öğrenci No (${noA}) fakat İsimler Farklı`
              : `%${pct} benzer (kontrol edin)`;
          pairs.push({
            key,
            a,
            b,
            score: sameUniqueNo ? Math.max(pct, 85) : pct,
            reason,
          });
        }
      }
    }
    return {
      duplicatePairs: pairs.sort((x, y) => y.score - x.score),
      hasAutoMergeable: autoMergeNeeded,
    };
  }, [db, dismissedPairs]);

  useEffect(() => {
    if (!hasAutoMergeable || autoMergingRef.current) return;
    autoMergingRef.current = true;
    fetch("/api/students/auto-merge", { method: "POST" })
      .then((r) => r.json())
      .then(async (data) => {
        if (data.mergedCount > 0) {
          setAutoMergedNotice(
            `${data.mergedCount} adet aynı/çok yakın öğrenci kaydı otomatik olarak tek kayıtta birleştirildi.`
          );
          await refresh();
        }
      })
      .finally(() => {
        autoMergingRef.current = false;
      });
  }, [hasAutoMergeable, refresh]);

  if (loading || !db) {
    return <div className="p-8 text-center text-slate-500">Yükleniyor...</div>;
  }

  const filtered = db.students.filter((s) => {
    const matchText =
      s.fullName.toLowerCase().includes(search.toLowerCase()) ||
      s.studentNo.includes(search);
    const cls = db.classes.find((c) => c.id === s.classId);
    const matchGrade =
      gradeFilter === "ALL" || (cls && String(cls.gradeLevel) === gradeFilter);
    const matchClass = classFilter === "ALL" || s.classId === classFilter;
    return matchText && matchGrade && matchClass;
  });

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !(classId || db.classes[0]?.id)) return;
    setCreating(true);
    try {
      await fetch("/api/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          studentNo,
          classId: classId || db.classes[0].id,
        }),
      });
      setFullName("");
      setStudentNo("");
      await refresh();
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteStudent = async (id: string, name: string) => {
    if (
      !confirm(
        `"${name}" adlı öğrenciyi ve tüm deneme/ödev kayıtlarını silmek istediğinize emin misiniz?`
      )
    ) {
      return;
    }
    // Arayüzden anında kaldır (0 ms tepki) ve Firestore'a sıralı işle
    setDb((prev) =>
      prev
        ? {
            ...prev,
            students: prev.students.filter((s) => s.id !== id),
            examResults: prev.examResults.filter((r) => r.studentId !== id),
          }
        : prev
    );
    enqueueMutation(async () => {
      await fetch(`/api/students/${id}`, { method: "DELETE" });
    });
  };

  const handleMergeStudents = (primaryId: string, secondaryId: string) => {
    // Arayüzde ikincil kaydı anında kaldır (0 ms tepki) ve arka arkaya tıklamalarda sırayla işle
    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        students: prev.students.filter((s) => s.id !== secondaryId),
        examResults: prev.examResults.map((r) =>
          r.studentId === secondaryId ? { ...r, studentId: primaryId } : r
        ),
      };
    });
    enqueueMutation(async () => {
      await fetch("/api/students/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          primaryStudentId: primaryId,
          secondaryStudentId: secondaryId,
        }),
      });
    });
  };

  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    const letter = newSectionLetter.trim().toUpperCase();
    if (!letter) return;
    const currMap: Record<number, "ORTAOKUL_5" | "ORTAOKUL_6" | "LGS_7" | "LGS_8"> = {
      5: "ORTAOKUL_5",
      6: "ORTAOKUL_6",
      7: "LGS_7",
      8: "LGS_8",
    };
    setCreatingSection(true);
    try {
      await fetch("/api/classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${newSectionGrade}-${letter}`,
          gradeLevel: newSectionGrade,
          curriculumType: currMap[newSectionGrade],
        }),
      });
      setNewSectionLetter("");
      await refresh();
    } finally {
      setCreatingSection(false);
    }
  };

  const handleStudentClassChange = (stuId: string, nextClassId: string) => {
    setDb((prev) => {
      if (!prev) return prev;
      const cls = prev.classes.find((c) => c.id === nextClassId);
      if (!cls) return prev;
      return {
        ...prev,
        students: prev.students.map((s) =>
          s.id === stuId
            ? { ...s, classId: cls.id, className: cls.name, curriculumType: cls.curriculumType }
            : s
        ),
      };
    });
    enqueueMutation(async () => {
      await fetch(`/api/students/${stuId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classId: nextClassId }),
      });
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Öğrenciler</h1>
          <p className="text-sm text-slate-500 mt-1">
            5., 6., 7. ve 8. sınıf tüm öğrencilerin gelişim kokpitlerine buradan ulaşabilirsiniz.
          </p>
        </div>

        {/* Quick Create Section Form */}
        <form
          onSubmit={handleCreateSection}
          className="flex flex-wrap items-center gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-sm"
        >
          <span className="text-xs font-semibold text-slate-700">Yeni Şube Aç:</span>
          <select
            value={newSectionGrade}
            onChange={(e) => setNewSectionGrade(Number(e.target.value) as 5 | 6 | 7 | 8)}
            className="px-2 py-1 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value={5}>5. Sınıf</option>
            <option value={6}>6. Sınıf</option>
            <option value={7}>7. Sınıf</option>
            <option value={8}>8. Sınıf</option>
          </select>
          <input
            type="text"
            placeholder="Şube (ör: B)"
            maxLength={6}
            value={newSectionLetter}
            onChange={(e) => setNewSectionLetter(e.target.value.toUpperCase())}
            className="px-2 py-1 text-xs border border-slate-300 rounded-md w-24"
          />
          <button
            type="submit"
            disabled={creatingSection || !newSectionLetter.trim()}
            className="px-2.5 py-1 rounded-md bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
          >
            {creatingSection ? "Açılıyor..." : "+ Şube Oluştur"}
          </button>
        </form>
      </div>

      {autoMergedNotice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-3 text-xs font-medium flex items-center justify-between">
          <span>{autoMergedNotice}</span>
          <button
            type="button"
            onClick={() => setAutoMergedNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Potential Duplicate Students Banner (Only ambiguous low/mid-similarity pairs) */}
      {duplicatePairs.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2.5">
          <div className="font-bold text-amber-900 text-sm flex items-center gap-2">
            <GitMerge className="w-4 h-4" />
            Belirsiz / Ciddi Farklılık Olan Öğrenci Kayıtları ({duplicatePairs.length})
          </div>
          <p className="text-xs text-amber-800">
            Yakın eşleşmeler otomatik birleştirilir; burada yalnızca isimleri ciddi ölçüde farklı olan şüpheli kayıtlar onayınıza sunulur.
          </p>
          <div className="space-y-2">
            {duplicatePairs.map(({ key, a, b, reason }) => {
              const countA = examCountByStudent.get(a.id) || 0;
              const countB = examCountByStudent.get(b.id) || 0;
              return (
                <div
                  key={key}
                  className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 bg-white p-2.5 rounded-lg border border-amber-200 text-xs"
                >
                  <div>
                    <strong>{a.fullName}</strong>{" "}
                    <span className="text-slate-500">
                      (No:{a.studentNo || "—"}, {a.className}, {countA} deneme)
                    </span>{" "}
                    ↔ <strong>{b.fullName}</strong>{" "}
                    <span className="text-slate-500">
                      (No:{b.studentNo || "—"}, {b.className}, {countB} deneme)
                    </span>{" "}
                    <span className="text-amber-700 font-semibold">({reason})</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleMergeStudents(a.id, b.id)}
                      className="px-2.5 py-1.5 rounded-md bg-stone-900 text-white hover:bg-stone-800 font-semibold cursor-pointer"
                      title={`Tüm verileri "${a.fullName}" kaydında birleştir`}
                    >
                      ← {a.fullName} Kalsın
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMergeStudents(b.id, a.id)}
                      className="px-2.5 py-1.5 rounded-md bg-indigo-600 text-white hover:bg-indigo-700 font-semibold cursor-pointer"
                      title={`Tüm verileri "${b.fullName}" kaydında birleştir`}
                    >
                      {b.fullName} Kalsın →
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDismissedPairs((prev) => ({ ...prev, [key]: true }))
                      }
                      className="px-2 py-1.5 rounded-md border border-slate-200 text-slate-500 hover:bg-slate-100 cursor-pointer"
                    >
                      Yoksay
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Add Student Form */}
      <form
        onSubmit={handleAddStudent}
        className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-end gap-3"
      >
        <div className="flex items-center gap-2 w-full text-sm font-semibold text-slate-800 mb-1">
          <UserPlus className="w-4 h-4 text-indigo-600" />
          Yeni Öğrenci Ekle
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Ad Soyad</label>
          <input
            type="text"
            required
            placeholder="Örn: Zeynep Demir"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg w-52"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Öğrenci No</label>
          <input
            type="text"
            placeholder="Örn: 805"
            value={studentNo}
            onChange={(e) => setStudentNo(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg w-28"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Sınıf</label>
          <select
            value={classId || db.classes[0]?.id || ""}
            onChange={(e) => setClassId(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            {db.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.gradeLevel}. Sınıf)
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={creating}
          className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {creating ? "Ekleniyor..." : "Öğrenci Ekle"}
        </button>
      </form>

      {/* Grade Level Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "ALL", label: "Tüm Sınıflar" },
          { key: "5", label: "5. Sınıflar" },
          { key: "6", label: "6. Sınıflar" },
          { key: "7", label: "7. Sınıflar" },
          { key: "8", label: "8. Sınıflar" },
        ].map((g) => {
          const count =
            g.key === "ALL"
              ? db.students.length
              : db.students.filter((s) => {
                  const cls = db.classes.find((c) => c.id === s.classId);
                  return cls && String(cls.gradeLevel) === g.key;
                }).length;
          return (
            <button
              key={g.key}
              onClick={() => {
                setGradeFilter(g.key);
                setClassFilter("ALL");
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                gradeFilter === g.key
                  ? "bg-stone-900 text-white border-stone-900"
                  : "bg-white text-stone-700 border-[#e7e5e0] hover:bg-stone-50"
              }`}
            >
              <span>{g.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold ${
                  gradeFilter === g.key
                    ? "bg-white/20 text-white"
                    : "bg-stone-100 text-stone-600"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Öğrenci adı veya numara ara..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
        >
          <option value="ALL">
            Tüm Şubeler (
            {
              db.students.filter((s) => {
                const cls = db.classes.find((c) => c.id === s.classId);
                return (
                  gradeFilter === "ALL" ||
                  (cls && String(cls.gradeLevel) === gradeFilter)
                );
              }).length
            }
            )
          </option>
          {db.classes
            .filter(
              (c) =>
                gradeFilter === "ALL" || String(c.gradeLevel) === gradeFilter
            )
            .map((c) => {
              const clsCount = db.students.filter(
                (s) => s.classId === c.id
              ).length;
              return (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.gradeLevel}. Sınıf • {clsCount} öğrenci)
                </option>
              );
            })}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3 font-semibold">No</th>
              <th className="px-4 py-3 font-semibold">Ad Soyad</th>
              <th className="px-4 py-3 font-semibold">Sınıf</th>
              <th className="px-4 py-3 font-semibold">Son Katıldığı Net</th>
              <th className="px-4 py-3 font-semibold">Tanımlı Kitap</th>
              <th className="px-4 py-3 font-semibold">Durum</th>
              <th className="px-4 py-3 font-semibold text-right">Kokpit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filtered.map((stu) => {
              const attended = db.examResults
                .filter((r) => r.studentId === stu.id && r.attended)
                .sort((a, b) => a.examDate.localeCompare(b.examDate));
              const lastNet =
                attended.length > 0
                  ? attended[attended.length - 1].totalNet
                  : null;

              return (
                <tr key={stu.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-slate-500">{stu.studentNo}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {stu.fullName}
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={stu.classId}
                      onChange={(e) => handleStudentClassChange(stu.id, e.target.value)}
                      className="px-2 py-1 text-xs font-semibold rounded border border-slate-200 bg-slate-50 text-slate-700 hover:bg-white cursor-pointer"
                      title="Öğrencinin şubesini değiştir"
                    >
                      {db.classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 font-medium">
                    {lastNet !== null ? `${lastNet} Net` : "—"}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {stu.assignedBooks.length} Kitap
                  </td>
                  <td className="px-4 py-3">
                    {stu.urgentStatus.isUrgent ? (
                      <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                        Acil Görüşme
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Normal
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <Link
                        href={`/students/${stu.id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-medium text-xs"
                      >
                        Kokpite Git
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleDeleteStudent(stu.id, stu.fullName)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Öğrenciyi Sil"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
