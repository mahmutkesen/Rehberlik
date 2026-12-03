import fs from "fs";
import path from "path";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { Firestore, getFirestore } from "firebase-admin/firestore";
import { createInitialSeed } from "@/data/initialSeed";
import { buildTopicSummary, evaluateUrgentStatus } from "@/lib/analytics";
import { DatabaseState } from "@/types/domain";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "db.json");
const FIRESTORE_COLLECTION = "dershane_state";
const STATE_KEYS: (keyof DatabaseState)[] = [
  "curriculum",
  "classes",
  "students",
  "exams",
  "examResults",
  "weeklyTasks",
  "counselingLogs",
  "books",
  "topicAliases",
  "settings",
  "pdfUploadTimestamps",
];

let cachedFirestore: Firestore | null = null;

function getFirestoreClient(): Firestore | null {
  if (cachedFirestore) return cachedFirestore;

  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();

  if (!rawJson && !(projectId && clientEmail && privateKey)) {
    return null;
  }

  if (getApps().length === 0) {
    if (rawJson) {
      const parsed = JSON.parse(rawJson);
      initializeApp({ credential: cert(parsed) });
    } else {
      initializeApp({
        credential: cert({
          projectId: projectId!,
          clientEmail: clientEmail!,
          privateKey: privateKey!,
        }),
      });
    }
  }

  cachedFirestore = getFirestore();
  return cachedFirestore;
}

function readLocalDb(): DatabaseState {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    const seed = createInitialSeed();
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), "utf-8");
    return seed;
  }
  const raw = fs.readFileSync(DB_PATH, "utf-8");
  return JSON.parse(raw) as DatabaseState;
}

function writeLocalDb(state: DatabaseState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_PATH, JSON.stringify(state, null, 2), "utf-8");
}

export async function readDb(): Promise<DatabaseState> {
  const firestore = getFirestoreClient();
  if (!firestore) {
    return readLocalDb();
  }

  const col = firestore.collection(FIRESTORE_COLLECTION);
  const snaps = await Promise.all(STATE_KEYS.map((k) => col.doc(k).get()));
  const anyExists = snaps.some((s) => s.exists);

  if (!anyExists) {
    const seed = createInitialSeed();
    await writeDb(seed);
    return seed;
  }

  const fallback = createInitialSeed();
  const state = { ...fallback } as Record<string, unknown>;
  for (let i = 0; i < STATE_KEYS.length; i++) {
    const key = STATE_KEYS[i];
    const snap = snaps[i];
    if (snap.exists) {
      const data = snap.data();
      if (data && "value" in data) {
        state[key] = data.value;
      }
    }
  }
  if (state.curriculum && typeof state.curriculum === "object") {
    const curr = state.curriculum as Record<string, unknown>;
    delete curr.YKS_TYT;
    delete curr.YKS_AYT;
  }
  return state as unknown as DatabaseState;
}

export async function writeDb(state: DatabaseState): Promise<void> {
  const firestore = getFirestoreClient();
  if (!firestore) {
    writeLocalDb(state);
    return;
  }

  const col = firestore.collection(FIRESTORE_COLLECTION);
  const batch = firestore.batch();
  for (const key of STATE_KEYS) {
    batch.set(col.doc(key), { value: state[key] });
  }
  await batch.commit();
}

export function recalculateStudent(
  db: DatabaseState,
  studentId: string,
  clearResolved: boolean = false
): void {
  const idx = db.students.findIndex((s) => s.id === studentId);
  if (idx === -1) return;

  const stu = db.students[idx];
  const stuResults = db.examResults.filter((r) => r.studentId === studentId);
  const stuTasks = db.weeklyTasks.filter((t) => t.studentId === studentId);

  const topicSummary = buildTopicSummary(stuResults);
  const resolvedAt = clearResolved ? null : stu.urgentStatus.lastResolvedAt;
  const urgent = evaluateUrgentStatus(
    stuResults,
    stuTasks,
    topicSummary,
    db.settings,
    resolvedAt,
    stu.urgentStatus.lastCounselorNote
  );

  db.students[idx] = {
    ...stu,
    topicSummary,
    urgentStatus: {
      ...stu.urgentStatus,
      isUrgent: urgent.isUrgent,
      reasons: urgent.reasons,
      lastResolvedAt: resolvedAt,
    },
  };
}
