import {
  AssignedBook,
  ExamResultDoc,
  SettingsDoc,
  TopicHistoryEntry,
  TopicStatus,
  TopicSummaryEntry,
  WeeklyTaskDoc,
} from "@/types/domain";

export function calculateNet(
  correct: number,
  wrong: number,
  divisor: number = 3
): number {
  if (divisor <= 0) return Number(correct.toFixed(2));
  return Number((correct - wrong / divisor).toFixed(2));
}

/**
 * Öğrencinin tüm katıldığı denemelerdeki konu performansını analiz ederek
 * 4'lü Konu Gelişim Matrisini (GAINED, REGRESSED, CHRONIC, MASTERED)
 * ve Yanlış vs. Boş ayrımını üretir.
 */
export function buildTopicSummary(
  results: ExamResultDoc[]
): Record<string, TopicSummaryEntry> {
  const attendedResults = [...results]
    .filter((r) => r.attended)
    .sort((a, b) => a.examDate.localeCompare(b.examDate));

  const topicMap: Record<
    string,
    {
      topicId: string;
      standardName: string;
      subjectName: string;
      history: TopicHistoryEntry[];
    }
  > = {};

  for (const res of attendedResults) {
    for (const td of res.topicDetails) {
      if (!topicMap[td.topicId]) {
        topicMap[td.topicId] = {
          topicId: td.topicId,
          standardName: td.standardName,
          subjectName: td.subjectName,
          history: [],
        };
      }
      topicMap[td.topicId].history.push({
        examId: res.id,
        examTitle: res.examTitle,
        examDate: res.examDate,
        correct: td.correct,
        wrong: td.wrong,
        empty: td.empty,
      });
    }
  }

  const summary: Record<string, TopicSummaryEntry> = {};

  for (const [topicId, item] of Object.entries(topicMap)) {
    const h = item.history;
    let totalCorrect = 0;
    let totalWrong = 0;
    let totalEmpty = 0;

    for (const entry of h) {
      totalCorrect += entry.correct;
      totalWrong += entry.wrong;
      totalEmpty += entry.empty;
    }

    let status: TopicStatus = "NEUTRAL";
    const last = h[h.length - 1];
    const prev = h.length >= 2 ? h[h.length - 2] : null;
    const lastHasError = last ? last.wrong + last.empty > 0 : false;
    const prevHasError = prev ? prev.wrong + prev.empty > 0 : false;

    if (totalWrong === 0 && totalEmpty === 0 && totalCorrect > 0) {
      status = "MASTERED";
    } else if (prev && prevHasError && last && !lastHasError && last.correct > 0) {
      status = "GAINED";
    } else if (prev && !prevHasError && prev.correct > 0 && last && lastHasError) {
      status = "REGRESSED";
    } else {
      // Son 2 veya daha fazla denemede üst üste hata varsa KRONİK
      let consecutiveErrors = 0;
      for (let i = h.length - 1; i >= 0; i--) {
        if (h[i].wrong + h[i].empty > 0) {
          consecutiveErrors++;
        } else {
          break;
        }
      }
      if (consecutiveErrors >= 2) {
        status = "CHRONIC";
      } else if (lastHasError && !prev) {
        status = "REGRESSED";
      }
    }

    summary[topicId] = {
      topicId,
      standardName: item.standardName,
      subjectName: item.subjectName,
      status,
      totalWrong,
      totalEmpty,
      totalCorrect,
      history: h,
    };
  }

  return summary;
}

/**
 * Acil Görüşülmesi Gerekenler kural motoru:
 * 1. Son iki katıldığı deneme arasında eşik değer (>= netDropThreshold) kadar net düşüşü
 * 2. Haftalık ödev tamamlama oranının %50 altında kalması
 * 3. Gerileyen (Doğru -> Yanlış/Boş) konu sayısının bulunması
 */
export function evaluateUrgentStatus(
  results: ExamResultDoc[],
  tasks: WeeklyTaskDoc[],
  topicSummary: Record<string, TopicSummaryEntry>,
  settings: SettingsDoc,
  existingResolvedAt: string | null = null,
  existingNote: string = ""
): { isUrgent: boolean; reasons: string[] } {
  const reasons: string[] = [];

  const attended = [...results]
    .filter((r) => r.attended)
    .sort((a, b) => a.examDate.localeCompare(b.examDate));

  if (attended.length >= 2) {
    const prev = attended[attended.length - 2];
    const last = attended[attended.length - 1];
    const diff = Number((last.totalNet - prev.totalNet).toFixed(2));
    if (diff <= -Math.abs(settings.netDropThreshold)) {
      reasons.push(
        `Son denemede ${Math.abs(diff)} net düşüş (${prev.totalNet} → ${last.totalNet})`
      );
    }

    // Ders bazlı belirgin düşüş kontrolü (>= 2.5 net)
    for (const [subj, score] of Object.entries(last.subjectScores)) {
      const prevSubj = prev.subjectScores[subj];
      if (prevSubj && score.net - prevSubj.net <= -2.5) {
        reasons.push(
          `${subj}'te ${Math.abs(Number((score.net - prevSubj.net).toFixed(2)))} net düşüş`
        );
      }
    }
  }

  if (tasks.length > 0) {
    const completed = tasks.filter((t) => t.isCompleted).length;
    const rate = Math.round((completed / tasks.length) * 100);
    if (rate < settings.homeworkCompletionThreshold) {
      reasons.push(`Haftalık ödev tamamlama %${rate} (${completed}/${tasks.length})`);
    }
  }

  const regressedTopics = Object.values(topicSummary).filter(
    (t) => t.status === "REGRESSED"
  );
  if (regressedTopics.length > 0) {
    reasons.push(
      `${regressedTopics.length} konuda gerileme (Doğru → Yanlış/Boş)`
    );
  }

  // Eğer daha önce çözüldüyse ve yeni bir sebep yoksa acil değildir
  const isUrgent = reasons.length > 0 && !existingResolvedAt;

  void existingNote;
  return { isUrgent, reasons };
}

export interface HomeworkPrescriptionItem {
  topicId: string;
  subjectName: string;
  standardName: string;
  priority: "YÜKSEK (Gerileyen)" | "ORTA (Kronik / Boş Ağırlıklı)";
  reason: string;
  recommendedBook: string;
  recommendedQuestions: number;
}

/**
 * Öğrencinin gerileyen ve boş bıraktığı konulara göre tanımlı kitaplarından
 * somut haftalık ödev reçetesi üretir.
 */
export function generateHomeworkPrescription(
  topicSummary: Record<string, TopicSummaryEntry>,
  assignedBooks: AssignedBook[]
): HomeworkPrescriptionItem[] {
  const items: HomeworkPrescriptionItem[] = [];

  const candidates = Object.values(topicSummary).filter(
    (t) => t.status === "REGRESSED" || t.status === "CHRONIC" || t.totalEmpty > 0
  );

  candidates.sort((a, b) => {
    if (a.status === "REGRESSED" && b.status !== "REGRESSED") return -1;
    if (b.status === "REGRESSED" && a.status !== "REGRESSED") return 1;
    return b.totalEmpty + b.totalWrong - (a.totalEmpty + a.totalWrong);
  });

  for (const topic of candidates.slice(0, 6)) {
    const matchingBook = assignedBooks.find(
      (b) => b.subjectName.toLowerCase() === topic.subjectName.toLowerCase()
    );
    const isRegressed = topic.status === "REGRESSED";

    const reasonParts: string[] = [];
    if (topic.totalEmpty > 0) reasonParts.push(`${topic.totalEmpty} Boş (konu eksiği)`);
    if (topic.totalWrong > 0) reasonParts.push(`${topic.totalWrong} Yanlış`);

    items.push({
      topicId: topic.topicId,
      subjectName: topic.subjectName,
      standardName: topic.standardName,
      priority: isRegressed
        ? "YÜKSEK (Gerileyen)"
        : "ORTA (Kronik / Boş Ağırlıklı)",
      reason: reasonParts.join(", "),
      recommendedBook: matchingBook
        ? matchingBook.title
        : `${topic.subjectName} Soru Bankası (Atanmamış)`,
      recommendedQuestions: isRegressed ? 40 : 30,
    });
  }

  return items;
}
