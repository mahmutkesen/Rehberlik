import { CURRICULUM_SEED } from "@/data/curriculumSeed";
import { ClassDoc, DatabaseState, SettingsDoc } from "@/types/domain";

export function createInitialSeed(): DatabaseState {
  const settings: SettingsDoc = {
    netDropThreshold: 4,
    homeworkCompletionThreshold: 50,
  };

  const classes: ClassDoc[] = [
    { id: "cls_5a", name: "5-A", gradeLevel: 5, curriculumType: "ORTAOKUL_5" },
    { id: "cls_6a", name: "6-A", gradeLevel: 6, curriculumType: "ORTAOKUL_6" },
    { id: "cls_7a", name: "7-A", gradeLevel: 7, curriculumType: "LGS_7" },
    { id: "cls_8a", name: "8-A", gradeLevel: 8, curriculumType: "LGS_8" },
  ];

  return {
    settings,
    curriculum: CURRICULUM_SEED,
    classes,
    books: [],
    topicAliases: [],
    students: [],
    exams: [],
    examResults: [],
    weeklyTasks: [],
    counselingLogs: [],
    pdfUploadTimestamps: [],
  };
}
