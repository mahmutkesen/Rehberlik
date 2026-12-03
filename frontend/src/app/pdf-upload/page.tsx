"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  GitMerge,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { useAppData } from "@/context/AppDataContext";
import { autoMatchTopic } from "@/lib/topicMatcher";
import { matchStudentSmart, StudentMatchResult } from "@/lib/studentMatcher";
import {
  CurriculumType,
  ParsedStudentPreviewRow,
  ParsedTopicInput,
} from "@/types/domain";

const PARSER_URL = "/api/parser";

export default function PdfUploadPage() {
  const router = useRouter();
  const { db, loading, refresh } = useAppData();

  const [curriculumType, setCurriculumType] =
    useState<CurriculumType>("LGS_8");
  const [examTitle, setExamTitle] = useState("Yeni Kurumsal Deneme-1");
  const [examDate, setExamDate] = useState(() =>
    new Date().toLocaleDateString("sv-SE")
  );
  const [file, setFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseStage, setParseStage] = useState<string>("");
  const [parseError, setParseError] = useState<string | null>(null);
  const [extractionMethod, setExtractionMethod] = useState<string | null>(null);
  const [rawTextPreview, setRawTextPreview] = useState<string>("");

  const [previewRows, setPreviewRows] = useState<ParsedStudentPreviewRow[]>([]);
  const [studentMatchMeta, setStudentMatchMeta] = useState<
    Record<number, StudentMatchResult>
  >({});
  // Unknown rawTopicName -> { topicId, standardName, subjectName }
  const [topicMappings, setTopicMappings] = useState<
    Record<string, { topicId: string; standardName: string; subjectName: string }>
  >({});
  // Otomatik eşleştirilen konuların bilgisi: key -> eşleşme türü ve puanı
  const [topicAutoInfo, setTopicAutoInfo] = useState<
    Record<string, { kind: "MATCH" | "NEW"; score: number }>
  >({});
  const [committing, setCommitting] = useState(false);
  const [creatingStudents, setCreatingStudents] = useState(false);
  const [deletingExamId, setDeletingExamId] = useState<string | null>(null);
  const [commitSuccess, setCommitSuccess] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<{
    checked: boolean;
    active: boolean;
    model: string;
  }>({ checked: false, active: false, model: "" });

  useEffect(() => {
    fetch(`${PARSER_URL}/health`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) =>
        setAiStatus({
          checked: true,
          active: Boolean(d.geminiConfigured),
          model: d.geminiModel || "gemini-2.5-flash",
        })
      )
      .catch(() => setAiStatus({ checked: true, active: false, model: "" }));
  }, []);

  const currentCurriculum = db?.curriculum[curriculumType];

  const quotaInfo = useMemo(() => {
    const dailyLimit = 5;
    const weeklyLimit = 20;
    const now = new Date();
    const weekAgoMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    const fmt = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Europe/Istanbul",
    });
    const todayKey = fmt.format(now);
    const recent = (db?.pdfUploadTimestamps || []).filter((ts) => {
      const t = Date.parse(ts);
      return Number.isFinite(t) && t >= weekAgoMs;
    });
    const dailyUsed = recent.filter(
      (ts) => fmt.format(new Date(ts)) === todayKey
    ).length;
    const weeklyUsed = recent.length;
    return {
      dailyLimit,
      weeklyLimit,
      dailyRemaining: Math.max(0, dailyLimit - dailyUsed),
      weeklyRemaining: Math.max(0, weeklyLimit - weeklyUsed),
    };
  }, [db?.pdfUploadTimestamps]);

  const allStandardTopics = useMemo(() => {
    if (!currentCurriculum) return [];
    const list: {
      topicId: string;
      standardName: string;
      subjectName: string;
    }[] = [];
    for (const subj of currentCurriculum.subjects) {
      for (const t of subj.topics) {
        list.push({
          topicId: t.topicId,
          standardName: t.standardName,
          subjectName: subj.name,
        });
      }
    }
    return list;
  }, [currentCurriculum]);

  const resolveTopicAuto = (
    rawTopicName: string,
    subjectName: string
  ): { topicId?: string; standardName?: string } => {
    const norm = rawTopicName.trim().toLowerCase();
    // 1. Check topic_aliases
    const alias = db?.topicAliases.find(
      (a) =>
        a.curriculumType === curriculumType && a.rawPdfTopicName === norm
    );
    if (alias) {
      return {
        topicId: alias.standardTopicId,
        standardName: alias.standardTopicName,
      };
    }
    // 2. Exact or partial match in standard MEB curriculum
    const exact = allStandardTopics.find(
      (t) =>
        t.standardName.toLowerCase() === norm ||
        (t.subjectName.toLowerCase() === subjectName.toLowerCase() &&
          t.standardName.toLowerCase().includes(norm))
    );
    if (exact) {
      return { topicId: exact.topicId, standardName: exact.standardName };
    }
    return {};
  };

  const matchStudentAuto = (rawName: string, studentNo: string): string | null => {
    if (!db) return null;
    const norm = rawName.trim().toLowerCase();
    const found = db.students.find(
      (s) =>
        (studentNo && s.studentNo === studentNo) ||
        s.fullName.toLowerCase() === norm
    );
    return found ? found.id : null;
  };

  const unknownTopics = useMemo(() => {
    const map = new Map<string, ParsedTopicInput>();
    for (const row of previewRows) {
      for (const td of row.topicDetails) {
        if (!td.mappedTopicId) {
          const key = `${td.subjectName}::${td.rawTopicName.trim().toLowerCase()}`;
          if (!map.has(key)) {
            map.set(key, td);
          }
        }
      }
    }
    return Array.from(map.entries());
  }, [previewRows]);

  const handleUploadAndParse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !currentCurriculum) return;

    setParsing(true);
    setParseStage("Sunucu hazırlanıyor...");
    setParseError(null);
    setCommitSuccess(null);

    let usedTimestamp: string | undefined;
    try {
      // 1. Kota kontrolü ve kısa ömürlü imzalı yükleme tokenı al
      const tokRes = await fetch("/api/parser/token", {
        method: "POST",
        cache: "no-store",
      });
      const tokJson = await tokRes.json().catch(() => ({}));
      if (!tokRes.ok) {
        throw new Error(
          tokJson.error ||
            "Yükleme yetkisi alınamadı. Lütfen sayfayı yenileyip tekrar deneyin."
        );
      }
      const { parserUrl, token } = tokJson as {
        parserUrl: string;
        token: string;
        usedTimestamp?: string;
      };
      usedTimestamp = tokJson.usedTimestamp;

      // 2. Render uyku modundaysa önce uyandır (zaman aşımına uğramaması için)
      try {
        await fetch(`${parserUrl}/health`, { cache: "no-store" });
      } catch {
        // İlk uyanma denemesi gecikirse bir kez daha dene
        await fetch(`${parserUrl}/health`, { cache: "no-store" });
      }

      setParseStage("PDF analiz ediliyor...");
      const formData = new FormData();
      formData.append("file", file);
      formData.append("curriculumType", curriculumType);
      formData.append(
        "wrongPenaltyDivisor",
        String(currentCurriculum.wrongPenaltyDivisor)
      );
      formData.append("examTitle", examTitle);

      const headers: Record<string, string> = {};
      if (token) {
        headers["X-Parser-Token"] = token;
      }

      const res = await fetch(`${parserUrl}/api/parse-pdf`, {
        method: "POST",
        headers,
        body: formData,
      });

      if (!res.ok) {
        if (usedTimestamp) {
          await fetch("/api/parser/token", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ usedTimestamp }),
          }).catch(() => {});
          usedTimestamp = undefined;
        }
        let detail = "";
        try {
          const errJson = await res.json();
          detail = errJson.detail ? `: ${errJson.detail}` : "";
        } catch {
          // ignore
        }
        throw new Error(`PDF ayrıştırma hatası (${res.status})${detail}`);
      }

      const data = await res.json();
      usedTimestamp = undefined; // Başarılı okumada kotayı koru ve sayacı güncelle
      await refresh();
      setExtractionMethod(data.extractionMethod);
      setRawTextPreview(data.rawTextPreview || "");

      const autoMappings: Record<
        string,
        { topicId: string; standardName: string; subjectName: string }
      > = {};
      const autoInfo: Record<string, { kind: "MATCH" | "NEW"; score: number }> = {};

      const matchMeta: Record<number, StudentMatchResult> = {};

      const mappedRows: ParsedStudentPreviewRow[] = (data.students || []).map(
        (r: ParsedStudentPreviewRow) => {
          const matchRes = matchStudentSmart(
            r.rawFullName,
            r.studentNo,
            r.rawClassName,
            db?.students || []
          );
          matchMeta[r.rowIndex] = matchRes;
          return {
            ...r,
            matchedStudentId: matchRes.studentId,
            topicDetails: (r.topicDetails || []).map((td) => {
              let auto = resolveTopicAuto(td.rawTopicName, td.subjectName);
              if (!auto.topicId) {
                const key = `${td.subjectName}::${td.rawTopicName.trim().toLowerCase()}`;
                if (!autoMappings[key]) {
                  const m = autoMatchTopic(
                    td.rawTopicName,
                    td.subjectName,
                    currentCurriculum
                  );
                  autoMappings[key] = {
                    topicId: m.topicId,
                    standardName: m.standardName,
                    subjectName: m.subjectName,
                  };
                  autoInfo[key] = { kind: m.kind, score: m.score };
                }
                auto = {
                  topicId: autoMappings[key].topicId,
                  standardName: autoMappings[key].standardName,
                };
              }
              return {
                ...td,
                mappedTopicId: auto.topicId,
                mappedTopicName: auto.standardName,
              };
            }),
          };
        }
      );

      setStudentMatchMeta(matchMeta);
      setTopicMappings(autoMappings);
      setTopicAutoInfo(autoInfo);
      setPreviewRows(mappedRows);
      if (mappedRows.length === 0) {
        const note: string = data.parserNote || "";
        setParseError(
          note === "NO_GEMINI_KEY"
            ? "Bu PDF'in tasarımı henüz tanımlı değil ve yapay zekâ okuyucu (Gemini) kapalı. Her tasarımı otomatik okutmak için backend/.env dosyasına GEMINI_API_KEY=... ekleyip backend'i yeniden başlatın."
            : note
            ? `Yapay zekâ okuyucu bu PDF'i okuyamadı: ${note}`
            : `PDF okundu (${data.extractionMethod}, ${data.pageCount} sayfa) ancak öğrenci satırı bulunamadı.`
        );
      }
    } catch (err) {
      if (usedTimestamp) {
        await fetch("/api/parser/token", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ usedTimestamp }),
        }).catch(() => {});
      }
      setParseError(
        err instanceof Error
          ? err.message
          : "PDF analiz servisine bağlanılamadı."
      );
    } finally {
      setParsing(false);
      setParseStage("");
    }
  };

  const handleStudentMatchChange = (rowIndex: number, studentId: string) => {
    setPreviewRows((prev) =>
      prev.map((r) =>
        r.rowIndex === rowIndex
          ? { ...r, matchedStudentId: studentId || null }
          : r
      )
    );
  };

  const resolveOrCreateClassId = async (
    rawClassName: string,
    localClasses: { id: string; name: string; curriculumType: CurriculumType }[]
  ): Promise<string | null> => {
    const raw = rawClassName.trim().toUpperCase().replace(/\s*[/\-]\s*/g, "-");
    const defaultGrade = currentCurriculum?.gradeLevel || 8;
    let cleanName = "";
    if (raw) {
      const mFull = raw.match(/^(\d{1,2})[- ]?([A-ZÇĞİÖŞÜ]+)?-?$/);
      if (mFull) {
        cleanName = `${mFull[1]}-${mFull[2] || "A"}`;
      } else if (/^[A-ZÇĞİÖŞÜ]+$/.test(raw)) {
        cleanName = `${defaultGrade}-${raw}`;
      } else {
        cleanName = raw;
      }
    }

    if (cleanName) {
      const exact = localClasses.find(
        (c) => c.name.toUpperCase() === cleanName
      );
      if (exact) return exact.id;

      // PDF'ten gelen yeni şube (örn: "7-B", "5-C") sistemde yoksa otomatik oluştur
      const gradeMatch = cleanName.match(/^(\d{1,2})/);
      const gradeNum = gradeMatch ? Number(gradeMatch[1]) : defaultGrade;
      const inferredCurr: CurriculumType =
        gradeNum === 5
          ? "ORTAOKUL_5"
          : gradeNum === 6
          ? "ORTAOKUL_6"
          : gradeNum === 7
          ? "LGS_7"
          : gradeNum === 8
          ? "LGS_8"
          : curriculumType;

      const clsRes = await fetch("/api/classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          gradeLevel: gradeNum,
          curriculumType: inferredCurr,
        }),
      });
      if (clsRes.ok) {
        const createdCls = await clsRes.json();
        if (!localClasses.some((c) => c.id === createdCls.id)) {
          localClasses.push(createdCls);
        }
        return createdCls.id;
      }
    }

    const byCurr = localClasses.find(
      (c) => c.curriculumType === curriculumType
    );
    return byCurr?.id || localClasses[0]?.id || null;
  };

  const handleCreateAndMatchStudent = async (row: ParsedStudentPreviewRow) => {
    if (creatingStudents) return;
    setCreatingStudents(true);
    try {
      const res = await fetch("/api/students/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          curriculumType,
          items: [
            {
              rowIndex: row.rowIndex,
              studentNo: row.studentNo,
              fullName: row.rawFullName,
              rawClassName: row.rawClassName,
            },
          ],
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { matches: Record<number, string> };
        const matchedId = data.matches[row.rowIndex];
        await refresh();
        if (matchedId) {
          handleStudentMatchChange(row.rowIndex, matchedId);
        }
      }
    } finally {
      setCreatingStudents(false);
    }
  };

  const handleCreateAllUnmatched = async () => {
    if (creatingStudents) return;
    const unmatchedRows = previewRows.filter((r) => !r.matchedStudentId);
    if (unmatchedRows.length === 0) return;

    setCreatingStudents(true);
    try {
      const res = await fetch("/api/students/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          curriculumType,
          items: unmatchedRows.map((r) => ({
            rowIndex: r.rowIndex,
            studentNo: r.studentNo,
            fullName: r.rawFullName,
            rawClassName: r.rawClassName,
          })),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { matches: Record<number, string> };
        const newMatches = data.matches || {};
        await refresh();
        setPreviewRows((prev) =>
          prev.map((r) =>
            newMatches[r.rowIndex]
              ? { ...r, matchedStudentId: newMatches[r.rowIndex] }
              : r
          )
        );
      }
    } finally {
      setCreatingStudents(false);
    }
  };

  const handleTopicMapSelect = (
    key: string,
    rawTopicName: string,
    subjectName: string,
    standardTopicId: string
  ) => {
    const std = allStandardTopics.find((t) => t.topicId === standardTopicId);
    if (!std) return;

    setTopicMappings((prev) => ({
      ...prev,
      [key]: {
        topicId: std.topicId,
        standardName: std.standardName,
        subjectName: std.subjectName,
      },
    }));

    setPreviewRows((prev) =>
      prev.map((row) => ({
        ...row,
        topicDetails: row.topicDetails.map((td) => {
          const tdKey = `${td.subjectName}::${td.rawTopicName.trim().toLowerCase()}`;
          if (tdKey === key) {
            return {
              ...td,
              mappedTopicId: std.topicId,
              mappedTopicName: std.standardName,
            };
          }
          return td;
        }),
      }))
    );
  };

  const handleCommit = async () => {
    if (previewRows.length === 0) return;
    setCommitting(true);
    try {
      const newAliases = Object.entries(topicMappings).map(([key, val]) => {
        const [, rawName] = key.split("::");
        return {
          rawPdfTopicName: rawName,
          curriculumType,
          standardTopicId: val.topicId,
          standardTopicName: val.standardName,
          subjectName: val.subjectName,
        };
      });

      const res = await fetch("/api/exams/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examTitle,
          examDate,
          curriculumType,
          rows: previewRows,
          newAliases,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        await refresh();
        setCommitSuccess(
          `"${data.exam.title}" sınavı başarıyla kaydedildi! (${data.savedCount} öğrenci işlendi, sınava girmeyenler kesikli çizgi için işaretlendi.)`
        );
        setPreviewRows([]);
        setTopicMappings({});
      }
    } finally {
      setCommitting(false);
    }
  };

  if (loading || !db) {
    return <div className="p-8 text-center text-slate-500">Yükleniyor...</div>;
  }

  const unmatchedCount = previewRows.filter((r) => !r.matchedStudentId).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Akıllı PDF Deneme Yükleme & Önizleme
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            PDF verisi doğrudan veritabanına yazılmaz. Önce matematiksel sağlama, öğrenci isim eşleştirme ve konu standartlaştırma yapılır.
          </p>
        </div>
        {aiStatus.checked && (
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border shrink-0 self-start sm:self-center ${
              aiStatus.active
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-amber-50 text-amber-800 border-amber-200"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            {aiStatus.active
              ? `AI Yedek PDF Tespit: Aktif (${aiStatus.model})`
              : "AI Yedek PDF Tespit: Pasif (Anahtar yok)"}
          </div>
        )}
      </div>

      {commitSuccess && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            {commitSuccess}
          </div>
          <button
            onClick={() => router.push("/")}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer shrink-0"
          >
            Ana Panoya Dön
          </button>
        </div>
      )}

      {/* Daily & Weekly Upload Quota Counter */}
      <div className="bg-white px-5 py-3.5 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600 font-medium">
          PDF Yükleme Hakkı Sayacı
        </div>
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span
            className={`px-3 py-1 rounded-full font-semibold border ${
              quotaInfo.dailyRemaining > 0
                ? "bg-teal-50 text-teal-800 border-teal-200"
                : "bg-rose-50 text-rose-700 border-rose-200"
            }`}
          >
            Günlük {quotaInfo.dailyLimit} hakkınızdan{" "}
            <strong>{quotaInfo.dailyRemaining}</strong> kaldı ({quotaInfo.dailyRemaining}/
            {quotaInfo.dailyLimit})
          </span>
          <span
            className={`px-3 py-1 rounded-full font-semibold border ${
              quotaInfo.weeklyRemaining > 0
                ? "bg-indigo-50 text-indigo-800 border-indigo-200"
                : "bg-rose-50 text-rose-700 border-rose-200"
            }`}
          >
            Haftalık {quotaInfo.weeklyLimit} hakkınızdan{" "}
            <strong>{quotaInfo.weeklyRemaining}</strong> kaldı ({quotaInfo.weeklyRemaining}/
            {quotaInfo.weeklyLimit})
          </span>
        </div>
      </div>

      {/* Upload Form */}
      <form
        onSubmit={handleUploadAndParse}
        className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Sınav Adı
            </label>
            <input
              type="text"
              required
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Sınav Tarihi
            </label>
            <input
              type="date"
              required
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Sınıf / Müfredat Düzeyi
            </label>
            <select
              value={curriculumType}
              onChange={(e) =>
                setCurriculumType(e.target.value as CurriculumType)
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {Object.values(db.curriculum).map((c) => (
                <option key={c.curriculumType} value={c.curriculumType}>
                  {c.label} ({c.wrongPenaltyDivisor}Y = 1D)
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
          <label className="flex-1 flex items-center gap-3 px-4 py-3 border-2 border-dashed border-slate-300 rounded-xl cursor-pointer hover:border-indigo-400 bg-slate-50/50">
            <UploadCloud className="w-6 h-6 text-indigo-600 shrink-0" />
            <div className="text-sm">
              <span className="font-semibold text-slate-800">
                {file ? file.name : "Deneme Sonuç PDF'ini Seçin"}
              </span>
              <span className="block text-xs text-slate-500">
                Metin tabanlı (pdfplumber) veya taranmış (Gemini Vision) PDF desteklenir
              </span>
            </div>
            <input
              type="file"
              accept=".pdf"
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </label>

          <button
            type="submit"
            disabled={
              !file ||
              parsing ||
              quotaInfo.dailyRemaining === 0 ||
              quotaInfo.weeklyRemaining === 0
            }
            className="px-5 py-3 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <FileUp className="w-4 h-4" />
            {parsing ? parseStage || "Ayrıştırılıyor..." : "PDF'i Analiz Et"}
          </button>
        </div>

        {parseError && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs space-y-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{parseError}</span>
            </div>
            {rawTextPreview && (
              <details className="bg-white/80 p-2 rounded border border-rose-200 text-slate-700">
                <summary className="cursor-pointer font-semibold">
                  Okunan Ham Metin Önizlemesi ({extractionMethod})
                </summary>
                <pre className="mt-2 whitespace-pre-wrap text-[11px] font-mono max-h-48 overflow-y-auto">
                  {rawTextPreview}
                </pre>
              </details>
            )}
          </div>
        )}
      </form>

      {/* Preview & Mapping Table */}
      {previewRows.length > 0 && (
        <div className="space-y-5">
          {/* Auto-Matched Topics Summary (Collapsible) */}
          {Object.keys(topicMappings).length > 0 && (
            <details className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4">
              <summary className="cursor-pointer font-bold text-emerald-900 text-sm flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                {Object.keys(topicMappings).length} PDF Konusu MEB Müfredatıyla Otomatik Eşleştirildi (İsterseniz İnceleyin / Değiştirin)
              </summary>
              <div className="mt-3 space-y-2 max-h-64 overflow-y-auto">
                {Object.entries(topicMappings).map(([key, val]) => {
                  const [, rawName] = key.split("::");
                  const info = topicAutoInfo[key];
                  return (
                    <div
                      key={key}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white p-2.5 rounded-lg border border-emerald-200 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-slate-800">
                          {rawName}
                        </span>{" "}
                        <span className="text-slate-400">({val.subjectName})</span>
                        {info?.kind === "NEW" && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold text-[10px]">
                            Yeni Konu
                          </span>
                        )}
                      </div>
                      <select
                        value={val.topicId}
                        onChange={(e) =>
                          handleTopicMapSelect(
                            key,
                            rawName,
                            val.subjectName,
                            e.target.value
                          )
                        }
                        className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        {info?.kind === "NEW" && (
                          <option value={val.topicId}>
                            [Yeni Konu] {val.standardName}
                          </option>
                        )}
                        {allStandardTopics.map((st) => (
                          <option key={st.topicId} value={st.topicId}>
                            [{st.subjectName}] {st.standardName}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </details>
          )}

          {/* Unknown Topics Mapping Box */}
          {unknownTopics.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 font-bold text-amber-900 text-sm">
                <GitMerge className="w-4 h-4" />
                Yeni Konu Adı Tespit Edildi — MEB Müfredatıyla Eşleştirin
              </div>
              <p className="text-xs text-amber-800">
                Bir kez eşleştirdiğiniz konu adları `topic_aliases` tablosuna kaydedilir ve sonraki sınavlarda otomatik tanınır.
              </p>
              <div className="space-y-2">
                {unknownTopics.map(([key, td]) => (
                  <div
                    key={key}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white p-3 rounded-lg border border-amber-200"
                  >
                    <div className="text-sm">
                      <span className="text-slate-500">PDF Konusu:</span>{" "}
                      <span className="font-bold text-slate-900">
                        {td.rawTopicName}
                      </span>{" "}
                      <span className="text-xs text-slate-400">
                        ({td.subjectName})
                      </span>
                    </div>
                    <select
                      value={topicMappings[key]?.topicId || ""}
                      onChange={(e) =>
                        handleTopicMapSelect(
                          key,
                          td.rawTopicName,
                          td.subjectName,
                          e.target.value
                        )
                      }
                      className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">
                        -- Mevcut Müfredattan Konu Seçin --
                      </option>
                      {allStandardTopics.map((st) => (
                        <option key={st.topicId} value={st.topicId}>
                          [{st.subjectName}] {st.standardName}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Student Matching & Math Check Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-900">
                  Önizleme ve Eşleştirme Tablosu
                </h2>
                <p className="text-xs text-slate-500">
                  Yöntem: {extractionMethod} • Toplam {previewRows.length} satır •{" "}
                  {unmatchedCount > 0 ? (
                    <span className="text-rose-600 font-semibold">
                      {unmatchedCount} eşleşmeyen öğrenci var
                    </span>
                  ) : (
                    <span className="text-emerald-600 font-semibold">
                      Tüm öğrenciler eşleşti
                    </span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {unmatchedCount > 0 && (
                  <button
                    type="button"
                    disabled={creatingStudents}
                    onClick={handleCreateAllUnmatched}
                    className="px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                  >
                    {creatingStudents
                      ? "Öğrenciler Ekleniyor..."
                      : `+ Eşleşmeyenlerin Tümünü Öğrenci Olarak Oluştur (${unmatchedCount})`}
                  </button>
                )}
                <button
                  onClick={handleCommit}
                  disabled={committing || unmatchedCount === previewRows.length}
                  className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {committing ? "Kaydediliyor..." : "Onayla ve Kaydet"}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold">#</th>
                    <th className="px-4 py-3 font-semibold">PDF Ad Soyad</th>
                    <th className="px-4 py-3 font-semibold">
                      Sistem Öğrencisi Eşleştirme
                    </th>
                    <th className="px-4 py-3 font-semibold">Toplam Net</th>
                    <th className="px-4 py-3 font-semibold">
                      Matematiksel Sağlama
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {previewRows.map((row) => {
                    const unmatched = !row.matchedStudentId;
                    return (
                      <tr
                        key={row.rowIndex}
                        className={unmatched ? "bg-rose-50/70" : ""}
                      >
                        <td className="px-4 py-3 text-slate-500">
                          {row.rowIndex}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">
                            {row.rawFullName}
                          </div>
                          <div className="text-xs text-slate-500">
                            No: {row.studentNo || "—"} • Sınıf:{" "}
                            {row.rawClassName || "—"}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                value={row.matchedStudentId || ""}
                                onChange={(e) =>
                                  handleStudentMatchChange(
                                    row.rowIndex,
                                    e.target.value
                                  )
                                }
                                className={`px-3 py-1.5 text-sm border rounded-lg bg-white w-60 ${
                                  unmatched
                                    ? "border-rose-400 text-rose-800 font-medium"
                                    : "border-slate-300 text-slate-800"
                                }`}
                              >
                                <option value="">
                                  -- Eşleşmedi! Öğrenci Seçin --
                                </option>
                                {db.students.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.fullName} ({s.className} - No:{s.studentNo})
                                  </option>
                                ))}
                              </select>
                              {unmatched && (
                                <button
                                  type="button"
                                  disabled={creatingStudents}
                                  onClick={() => handleCreateAndMatchStudent(row)}
                                  className="px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 border border-indigo-200 text-xs font-semibold cursor-pointer"
                                >
                                  {creatingStudents ? "Ekleniyor..." : "+ Yeni Öğrenci Oluştur"}
                                </button>
                              )}
                            </div>
                            {studentMatchMeta[row.rowIndex]?.matchReason ===
                              "STUDENT_NO" && (
                              <div className="text-[11px] text-amber-700 font-medium">
                                Öğrenci numarasıyla eşleşti (isim kontrol edin)
                              </div>
                            )}
                            {studentMatchMeta[row.rowIndex]?.matchReason ===
                              "FUZZY_NAME" && (
                              <div className="text-[11px] text-amber-700 font-medium">
                                Benzer isimle eşleşti (%
                                {studentMatchMeta[row.rowIndex].confidence})
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-bold text-slate-900">
                          {row.totalNet}
                        </td>
                        <td className="px-4 py-3">
                          {row.hasMathError ? (
                            <div className="space-y-1">
                              {row.mathWarnings.map((w, i) => (
                                <span
                                  key={i}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-xs font-medium"
                                >
                                  <AlertCircle className="w-3 h-3" />
                                  {w}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Sağlama Tamam
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      {/* Uploaded Exams List */}
      {db && (
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Yüklenmiş Denemeler ({db.exams.length})
              </h2>
              <p className="text-xs text-slate-500">
                Yanlış veya hatalı yüklediğiniz bir denemeyi buradan sildiğinizde tüm öğrenci sonuçları ve analizleri otomatik güncellenir.
              </p>
            </div>
          </div>
          {db.exams.length === 0 ? (
            <div className="text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg px-4 py-3">
              Henüz yüklenmiş deneme yok. PDF analiz edip kaydettiğinizde denemeler burada listelenir ve buradan silebilirsiniz.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
            {[...db.exams]
              .sort((a, b) => b.examDate.localeCompare(a.examDate))
              .map((ex) => (
                <div
                  key={ex.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 bg-white hover:bg-slate-50 text-sm"
                >
                  <div>
                    <div className="font-semibold text-slate-900">{ex.title}</div>
                    <div className="text-xs text-slate-500">
                      {ex.examDate} • {db.curriculum[ex.curriculumType]?.label || ex.curriculumType} • {ex.participantCount} katılımcı
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={deletingExamId === ex.id}
                    onClick={async () => {
                      if (
                        !confirm(
                          `"${ex.title}" (${ex.examDate}) denemesini ve bu denemeye ait tüm öğrenci sonuçlarını silmek istediğinize emin misiniz?`
                        )
                      ) {
                        return;
                      }
                      setDeletingExamId(ex.id);
                      try {
                        const res = await fetch(`/api/exams/${ex.id}`, {
                          method: "DELETE",
                        });
                        if (res.ok) {
                          await refresh();
                        }
                      } finally {
                        setDeletingExamId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-50 text-xs font-semibold cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {deletingExamId === ex.id ? "Siliniyor..." : "Denemeyi Sil"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
