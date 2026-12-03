"use client";

import React, { useState } from "react";
import { BookMarked, GitMerge } from "lucide-react";
import { useAppData } from "@/context/AppDataContext";
import { CurriculumType } from "@/types/domain";

export default function CurriculumPage() {
  const { db, loading } = useAppData();
  const [selectedType, setSelectedType] = useState<CurriculumType>("LGS_8");

  if (loading || !db) {
    return <div className="p-8 text-center text-slate-500">Yükleniyor...</div>;
  }

  const current = db.curriculum[selectedType];
  const aliases = db.topicAliases.filter(
    (a) => a.curriculumType === selectedType
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Dinamik Müfredat Ağacı & Konu Eşleştirmeleri
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          5., 6., 7., 8. sınıf MEB müfredatı ve ileride kod değişikliği olmadan eklenebilen YKS şablonları.
        </p>
      </div>

      {/* Curriculum Selector */}
      <div className="flex flex-wrap gap-2">
        {Object.values(db.curriculum).map((c) => (
          <button
            key={c.curriculumType}
            onClick={() => setSelectedType(c.curriculumType)}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors cursor-pointer ${
              selectedType === c.curriculumType
                ? "bg-indigo-600 text-white border-indigo-600"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {current && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap gap-6 text-sm">
            <div>
              <span className="text-slate-500">Müfredat Kodu:</span>{" "}
              <span className="font-mono font-semibold text-slate-900">
                {current.curriculumType}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Yanlış Götürme Kuralı:</span>{" "}
              <span className="font-semibold text-slate-900">
                {current.wrongPenaltyDivisor} Yanlış = 1 Doğru
              </span>
            </div>
            <div>
              <span className="text-slate-500">Ders Sayısı:</span>{" "}
              <span className="font-semibold text-slate-900">
                {current.subjects.length}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {current.subjects.map((subj) => (
              <div
                key={subj.subjectId}
                className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3"
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <div className="font-bold text-slate-900 flex items-center gap-2">
                    <BookMarked className="w-4 h-4 text-indigo-600" />
                    {subj.name}
                  </div>
                  <span className="text-xs font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                    {subj.questionCount} Soru
                  </span>
                </div>
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {subj.topics.map((t) => (
                    <li key={t.topicId} className="flex items-start gap-2">
                      <span className="text-slate-400 font-mono">
                        {t.order}.
                      </span>
                      <span>{t.standardName}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {/* Learned Topic Aliases */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
            <div className="font-bold text-slate-900 flex items-center gap-2">
              <GitMerge className="w-4 h-4 text-emerald-600" />
              Öğrenilmiş Konu Eşleştirmeleri (`topic_aliases`)
            </div>
            {aliases.length === 0 ? (
              <p className="text-sm text-slate-500">
                Bu müfredat için henüz kayıtlı konu eşleştirmesi yok. PDF yükleme ekranında yeni eşleştirme yapıldıkça buraya kaydedilir.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {aliases.map((a) => (
                  <div
                    key={a.id}
                    className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                  >
                    <span className="text-slate-500">
                      &quot;{a.rawPdfTopicName}&quot;
                    </span>{" "}
                    →{" "}
                    <span className="font-semibold text-indigo-700">
                      {a.standardTopicName}
                    </span>{" "}
                    <span className="text-slate-400">({a.subjectName})</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
