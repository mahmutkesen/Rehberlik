"use client";

import React from "react";
import { useAppData } from "@/context/AppDataContext";
import {
  ExamResultDoc,
  StudentDoc,
  WeeklyTaskDoc,
} from "@/types/domain";

interface A4ReportCardProps {
  student: StudentDoc;
  results: ExamResultDoc[];
  tasks: WeeklyTaskDoc[];
  counselorNote: string;
  parentMessage?: string;
}

function MiniTrendSvg({
  points,
  maxVal,
  targetVal,
  strokeColor = "#4f46e5",
}: {
  points: { label: string; value: number | null }[];
  maxVal: number;
  targetVal?: number;
  strokeColor?: string;
}) {
  const svgW = 340;
  const svgH = 108;
  const padL = 26;
  const padR = 16;
  const padT = 16;
  const padB = 22;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const getX = (idx: number, count: number) =>
    count <= 1 ? padL + plotW / 2 : padL + (idx / (count - 1)) * plotW;
  const getY = (val: number) =>
    padT + plotH - Math.min(1, Math.max(0, val / maxVal)) * plotH;

  const validPoints = points
    .map((p, i) => ({
      x: getX(i, points.length),
      y: p.value !== null ? getY(p.value) : null,
      val: p.value,
      label: p.label,
    }))
    .filter((p): p is { x: number; y: number; val: number; label: string } => p.y !== null);

  const polylineStr = validPoints.map((p) => `${p.x},${p.y}`).join(" ");
  const targetY = targetVal !== undefined ? getY(targetVal) : null;

  return (
    <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-28">
      {[0, 0.5, 1].map((ratio, idx) => {
        const y = padT + plotH * (1 - ratio);
        const labelVal = Math.round(maxVal * ratio);
        return (
          <g key={idx}>
            <line
              x1={padL}
              y1={y}
              x2={svgW - padR}
              y2={y}
              stroke="#e2e8f0"
              strokeWidth="1"
            />
            <text
              x={padL - 4}
              y={y + 3}
              textAnchor="end"
              fontSize="8"
              fill="#64748b"
            >
              {labelVal}
            </text>
          </g>
        );
      })}

      {targetY !== null && (
        <line
          x1={padL}
          y1={targetY}
          x2={svgW - padR}
          y2={targetY}
          stroke="#e11d48"
          strokeWidth="1.2"
          strokeDasharray="4 3"
        />
      )}

      {validPoints.length >= 2 && (
        <polyline
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.2"
          strokeDasharray="4 2"
          points={polylineStr}
        />
      )}

      {points.map((p, i) => {
        const cx = getX(i, points.length);
        const shortLabel =
          p.label.length > 10 ? `${p.label.slice(0, 9)}..` : p.label;

        if (p.value === null) {
          return (
            <g key={i}>
              <text
                x={cx}
                y={padT + plotH / 2}
                textAnchor="middle"
                fontSize="7"
                fill="#d97706"
              >
                Girmedi
              </text>
              <text
                x={cx}
                y={svgH - 6}
                textAnchor="middle"
                fontSize="7.5"
                fill="#475569"
              >
                {shortLabel}
              </text>
            </g>
          );
        }

        const cy = getY(p.value);
        return (
          <g key={i}>
            <circle cx={cx} cy={cy} r="3.5" fill={strokeColor} />
            <text
              x={cx}
              y={cy - 6}
              textAnchor="middle"
              fontSize="8"
              fontWeight="bold"
              fill="#0f172a"
            >
              {p.value}
            </text>
            <text
              x={cx}
              y={svgH - 6}
              textAnchor="middle"
              fontSize="7.5"
              fill="#475569"
            >
              {shortLabel}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function A4ReportCard({
  student,
  results,
  tasks,
  counselorNote,
  parentMessage,
}: A4ReportCardProps) {
  const { db } = useAppData();
  const sortedResults = [...results].sort((a, b) =>
    a.examDate.localeCompare(b.examDate)
  );
  const attendedResults = sortedResults.filter((r) => r.attended);

  const topics = Object.values(student.topicSummary);

  const completedTasks = tasks.filter((t) => t.isCompleted).length;
  const hwRate =
    tasks.length > 0 ? Math.round((completedTasks / tasks.length) * 100) : 0;

  const chartExams = sortedResults.slice(-6);
  const maxTotalNet = Math.max(
    ...attendedResults.map((r) => r.totalNet + 5),
    90
  );

  const curriculumSubjects =
    db?.curriculum[student.curriculumType]?.subjects || [];

  // Ders listesi: müfredat dersleri + sınavlarda geçen ekstra ders adları
  const subjectNames = Array.from(
    new Set([
      ...curriculumSubjects.map((s) => s.name),
      ...attendedResults.flatMap((r) => Object.keys(r.subjectScores)),
    ])
  );

  return (
    <div className="print-only-a4 bg-white text-slate-900 p-6 border border-slate-300 rounded-xl space-y-5 text-xs leading-snug">
      {/* Header */}
      <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
            Veli / Öğrenci Akademik Gelişim Karnesi
          </div>
          <h2 className="text-xl font-bold text-slate-900 mt-0.5">
            {student.fullName}
          </h2>
          <div className="text-slate-600 mt-0.5">
            Sınıf: <strong>{student.className}</strong> • Öğrenci No:{" "}
            <strong>{student.studentNo}</strong>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] text-slate-500">Düzenleme Tarihi</div>
          <div className="font-semibold">
            {new Date().toLocaleDateString("tr-TR")}
          </div>
          <div className="mt-1 inline-block px-2 py-0.5 rounded bg-slate-100 font-semibold">
            Ödev Tamamlama: %{hwRate} ({completedTasks}/{tasks.length})
          </div>
        </div>
      </div>

      {/* 1. Genel Deneme Net Gelişimi */}
      <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 break-inside-avoid">
        <div className="flex items-center justify-between mb-1">
          <h3 className="font-bold text-slate-900 uppercase text-[11px]">
            Genel Deneme Sınavı Net Gelişimi
          </h3>
        </div>
        {chartExams.length === 0 ? (
          <div className="py-6 text-center text-slate-400">
            Henüz deneme verisi yok.
          </div>
        ) : (
          <MiniTrendSvg
            points={chartExams.map((r) => ({
              label: r.examTitle,
              value: r.attended ? r.totalNet : null,
            }))}
            maxVal={maxTotalNet}
            strokeColor="#0f766e"
          />
        )}
      </div>

      {/* 2. Ders Bazlı Gelişim Grafikleri + Yanında Konu Analizi */}
      <div className="space-y-3">
        <h3 className="font-bold text-slate-900 uppercase text-[11px]">
          Ders Bazlı Deneme Net Değişimi ve Konu Durumu
        </h3>

        {subjectNames.map((subjName) => {
          const currSubj = curriculumSubjects.find((s) => s.name === subjName);
          const maxSubjQ = currSubj?.questionCount || 20;

          const subjPoints = chartExams.map((r) => {
            if (!r.attended) {
              return { label: r.examTitle, value: null };
            }
            const score = r.subjectScores[subjName];
            return {
              label: r.examTitle,
              value: score ? score.net : null,
            };
          });

          const subjTopics = topics.filter(
            (t) => t.subjectName.toLowerCase() === subjName.toLowerCase()
          );
          const improved = subjTopics.filter(
            (t) => t.status === "GAINED" || t.status === "MASTERED"
          );
          const worsened = subjTopics.filter((t) => t.status === "REGRESSED");
          const chronicOrPast = subjTopics.filter(
            (t) =>
              t.status === "CHRONIC" ||
              (t.status !== "REGRESSED" && t.totalWrong + t.totalEmpty > 0)
          );

          return (
            <div
              key={subjName}
              className="p-3 rounded-lg border border-slate-200 bg-white grid grid-cols-1 md:grid-cols-12 print:grid-cols-12 gap-3 break-inside-avoid"
            >
              {/* Sol: Dersin Deneme Net Değişim Grafiği */}
              <div className="md:col-span-5 print:col-span-5 bg-slate-50/70 rounded border border-slate-100 p-2">
                <div className="font-bold text-slate-800 text-[11px] mb-1">
                  {subjName} Net Değişimi (Max {maxSubjQ})
                </div>
                {chartExams.length === 0 ? (
                  <div className="py-6 text-center text-slate-400">
                    Veri yok
                  </div>
                ) : (
                  <MiniTrendSvg
                    points={subjPoints}
                    maxVal={maxSubjQ}
                    strokeColor="#0284c7"
                  />
                )}
              </div>

              {/* Sağ: Geliştirdiği / Kötüleştiği / Eskiden Hata Yaptığı Konular */}
              <div className="md:col-span-7 print:col-span-7 grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-2">
                <div className="p-2 rounded bg-emerald-50/50 border border-emerald-200">
                  <div className="font-bold text-emerald-900 text-[10px] mb-1">
                    Geliştirdiği / Hakim Olduğu
                  </div>
                  {improved.length === 0 ? (
                    <div className="text-[10px] text-slate-400 italic">
                      Kayıt yok
                    </div>
                  ) : (
                    <ul className="space-y-0.5 text-[10px] list-disc list-inside text-slate-700">
                      {improved.map((t) => (
                        <li key={t.topicId}>{t.standardName}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-2 rounded bg-rose-50/50 border border-rose-200">
                  <div className="font-bold text-rose-900 text-[10px] mb-1">
                    Kötüleştiği (Gerileyen)
                  </div>
                  {worsened.length === 0 ? (
                    <div className="text-[10px] text-slate-400 italic">
                      Kayıt yok
                    </div>
                  ) : (
                    <ul className="space-y-0.5 text-[10px] list-disc list-inside text-slate-700">
                      {worsened.map((t) => (
                        <li key={t.topicId}>
                          {t.standardName}{" "}
                          <span className="text-rose-700 font-semibold">
                            ({t.totalWrong}Y/{t.totalEmpty}B)
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-2 rounded bg-amber-50/50 border border-amber-200">
                  <div className="font-bold text-amber-900 text-[10px] mb-1">
                    Eskiden / Sürekli Hatalı
                  </div>
                  {chronicOrPast.length === 0 ? (
                    <div className="text-[10px] text-slate-400 italic">
                      Kayıt yok
                    </div>
                  ) : (
                    <ul className="space-y-0.5 text-[10px] list-disc list-inside text-slate-700">
                      {chronicOrPast.map((t) => (
                        <li key={t.topicId}>
                          {t.standardName}{" "}
                          <span className="text-amber-800 font-semibold">
                            ({t.totalWrong}Y/{t.totalEmpty}B)
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Assigned Books & Weekly Tasks */}
      <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-3 break-inside-avoid">
        <div className="p-3 rounded border border-slate-200">
          <h3 className="font-bold text-slate-800 text-[11px] mb-1">
            Tanımlı Soru Bankaları
          </h3>
          {student.assignedBooks.length === 0 ? (
            <p className="text-slate-500">Tanımlı kitap yok.</p>
          ) : (
            <ul className="space-y-0.5 list-disc list-inside">
              {student.assignedBooks.map((b) => (
                <li key={b.bookId}>
                  {b.title} ({b.subjectName})
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="p-3 rounded border border-slate-200">
          <h3 className="font-bold text-slate-800 text-[11px] mb-1">
            Haftalık Ödev Özeti
          </h3>
          {tasks.length === 0 ? (
            <p className="text-slate-500">Planlanmış görev yok.</p>
          ) : (
            <ul className="space-y-0.5">
              {tasks.map((t) => (
                <li key={t.id} className="flex justify-between gap-2">
                  <span className="truncate">
                    {t.isCompleted ? "☑" : "☐"} {t.subjectName}:{" "}
                    {t.standardTopicName}
                  </span>
                  <span className="shrink-0 font-medium">
                    {t.targetQuestions} soru
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Counselor Note */}
      <div className="p-3 rounded border border-slate-300 bg-slate-50 break-inside-avoid">
        <h3 className="font-bold text-slate-800 text-[11px] mb-1">
          Rehber Öğretmen Değerlendirme Notu
        </h3>
        <p className="text-slate-700 whitespace-pre-line">
          {counselorNote?.trim() ||
            "Öğrencimizin akademik gelişimi düzenli olarak takip edilmektedir."}
        </p>
      </div>

      {/* AI / Counselor Parent Message */}
      {(parentMessage?.trim() || student.parentMessage?.trim()) && (
        <div className="p-3 rounded border border-teal-300 bg-teal-50/40 break-inside-avoid">
          <h3 className="font-bold text-teal-900 text-[11px] mb-1">
            Veli Bilgilendirme Mesajı
          </h3>
          <p className="text-slate-800 whitespace-pre-line">
            {(parentMessage ?? student.parentMessage ?? "").trim()}
          </p>
        </div>
      )}
    </div>
  );
}
