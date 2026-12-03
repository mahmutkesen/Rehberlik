export type CurriculumType =
  | "ORTAOKUL_5"
  | "ORTAOKUL_6"
  | "LGS_7"
  | "LGS_8";

export interface TopicDefinition {
  topicId: string;
  standardName: string;
  order: number;
}

export interface SubjectDefinition {
  subjectId: string;
  name: string;
  questionCount: number;
  topics: TopicDefinition[];
}

export interface CurriculumDoc {
  curriculumType: CurriculumType;
  label: string;
  gradeLevel: number;
  wrongPenaltyDivisor: number; // 3 for Ortaokul/LGS, 4 for YKS
  subjects: SubjectDefinition[];
}

export interface ClassDoc {
  id: string;
  name: string; // e.g., "5-A", "6-B", "7-A", "8-A"
  gradeLevel: 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
  curriculumType: CurriculumType;
}

export interface BookDoc {
  id: string;
  title: string;
  subjectName: string;
  curriculumType: CurriculumType;
}

export interface TopicAliasDoc {
  id: string;
  rawPdfTopicName: string; // lowercased & trimmed
  curriculumType: CurriculumType;
  standardTopicId: string;
  standardTopicName: string;
  subjectName: string;
}

export interface AssignedBook {
  bookId: string;
  title: string;
  subjectName: string;
  assignedVia: "CLASS_BULK" | "INDIVIDUAL";
}

export type TopicStatus =
  | "GAINED"
  | "REGRESSED"
  | "CHRONIC"
  | "MASTERED"
  | "NEUTRAL";

export interface TopicHistoryEntry {
  examId: string;
  examTitle: string;
  examDate: string;
  correct: number;
  wrong: number;
  empty: number;
}

export interface TopicSummaryEntry {
  topicId: string;
  standardName: string;
  subjectName: string;
  status: TopicStatus;
  totalWrong: number;
  totalEmpty: number;
  totalCorrect: number;
  history: TopicHistoryEntry[];
}

export interface UrgentStatus {
  isUrgent: boolean;
  reasons: string[];
  lastResolvedAt: string | null;
  lastCounselorNote: string;
}

export interface PrescriptionItem {
  id: string;
  subjectName: string;
  standardName: string;
  priority: string;
  reason: string;
  recommendedBook: string;
  recommendedQuestions: number;
}

export interface StudentDoc {
  id: string;
  studentNo: string;
  fullName: string;
  classId: string;
  className: string;
  curriculumType: CurriculumType;
  targetNet?: number;
  assignedBooks: AssignedBook[];
  urgentStatus: UrgentStatus;
  topicSummary: Record<string, TopicSummaryEntry>;
  prescriptionItems?: PrescriptionItem[];
  parentMessage?: string;
}

export interface ExamDoc {
  id: string;
  title: string;
  examDate: string; // ISO date string
  curriculumType: CurriculumType;
  participantCount: number;
}

export interface SubjectScore {
  correct: number;
  wrong: number;
  empty: number;
  net: number;
}

export interface TopicDetailResult {
  topicId: string;
  standardName: string;
  subjectName: string;
  correct: number;
  wrong: number;
  empty: number;
}

export interface ExamResultDoc {
  id: string; // examId
  studentId: string;
  examTitle: string;
  examDate: string;
  attended: boolean;
  totalNet: number;
  subjectScores: Record<string, SubjectScore>;
  topicDetails: TopicDetailResult[];
}

export interface WeeklyTaskDoc {
  id: string;
  studentId: string;
  weekStartDate: string; // YYYY-MM-DD (Monday)
  dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  subjectName: string;
  standardTopicName: string;
  bookTitle: string;
  targetQuestions: number;
  isCompleted: boolean;
  isCarriedOver: boolean;
}

export interface CounselingLogDoc {
  id: string;
  studentId: string;
  studentName: string;
  className: string;
  triggerReasons: string[];
  resolvedAt: string;
  counselorNote: string;
}

export interface SettingsDoc {
  netDropThreshold: number; // default 4 (e.g. -4 net drop triggers urgent)
  homeworkCompletionThreshold: number; // default 50 (%)
}

export interface DatabaseState {
  settings: SettingsDoc;
  curriculum: Record<string, CurriculumDoc>;
  classes: ClassDoc[];
  books: BookDoc[];
  topicAliases: TopicAliasDoc[];
  students: StudentDoc[];
  exams: ExamDoc[];
  examResults: ExamResultDoc[];
  weeklyTasks: WeeklyTaskDoc[];
  counselingLogs: CounselingLogDoc[];
  pdfUploadTimestamps?: string[];
}

// PDF Preview & Mapping Types
export interface ParsedSubjectInput {
  subjectName: string;
  correct: number;
  wrong: number;
  empty: number;
  net: number;
  expectedQuestionCount?: number;
}

export interface ParsedTopicInput {
  rawTopicName: string;
  subjectName: string;
  correct: number;
  wrong: number;
  empty: number;
  mappedTopicId?: string;
  mappedTopicName?: string;
}

export interface ParsedStudentPreviewRow {
  rowIndex: number;
  studentNo: string;
  rawFullName: string;
  rawClassName: string;
  matchedStudentId: string | null;
  attended: boolean;
  totalNet: number;
  subjectScores: ParsedSubjectInput[];
  topicDetails: ParsedTopicInput[];
  mathWarnings: string[];
  hasMathError: boolean;
}
