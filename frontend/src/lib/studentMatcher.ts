import { foldTr } from "@/lib/topicMatcher";
import { StudentDoc } from "@/types/domain";

function cleanNameForMatch(name: string): string {
  return foldTr(name)
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n];
}

function permuteTokens(tokens: string[]): string[][] {
  if (tokens.length <= 1) return [tokens];
  if (tokens.length > 4) return [tokens, [...tokens].reverse()];
  const result: string[][] = [];
  for (let i = 0; i < tokens.length; i++) {
    const rest = [...tokens.slice(0, i), ...tokens.slice(i + 1)];
    for (const p of permuteTokens(rest)) {
      result.push([tokens[i], ...p]);
    }
  }
  return result;
}

export function normalizeStudentNo(no: string): string {
  const trimmed = (no || "").trim();
  if (!trimmed || /^0+$/.test(trimmed)) return "";
  return trimmed.replace(/^0+/, "");
}

export function nameSimilarity(a: string, b: string): number {
  const ca = cleanNameForMatch(a);
  const cb = cleanNameForMatch(b);
  if (!ca || !cb) return 0;
  if (ca === cb) return 1;

  // 1. Sıralı karakter benzerliği (boşluklu ve boşluksuz)
  const maxLen = Math.max(ca.length, cb.length);
  const charSim = 1 - levenshtein(ca, cb) / maxLen;

  const noSpaceA = ca.replace(/\s+/g, "");
  const noSpaceB = cb.replace(/\s+/g, "");
  if (noSpaceA === noSpaceB) return 1;
  const noSpaceSim =
    1 - levenshtein(noSpaceA, noSpaceB) / Math.max(noSpaceA.length, noSpaceB.length);

  // 2. Kelime sırası ters/karışık olsa bile (örn: "KAFALI ALİ ARAS" vs "ALI ARAS KAFALI")
  const rawTokensA = ca.split(" ").filter(Boolean);
  const rawTokensB = cb.split(" ").filter(Boolean);
  const ta = [...rawTokensA].sort();
  const tb = [...rawTokensB].sort();
  const sortedA = ta.join(" ");
  const sortedB = tb.join(" ");
  if (sortedA === sortedB) return 1;

  const sortedSim =
    1 - levenshtein(sortedA, sortedB) / Math.max(sortedA.length, sortedB.length);

  // 3. Ters + boşluksuz + hatalı harf birleşimi (örn: "ADİLSA?ET PEKTUZLU" vs "PEKTUZLU ADİL SAMET",
  //    "ÖNİZZALİ KEREM" vs "ALİ KEREM ÖNİZ")
  let bestPermSim = 0;
  const [shorterTokens, longerNoSpace] =
    rawTokensA.length >= rawTokensB.length
      ? [rawTokensA, noSpaceB]
      : [rawTokensB, noSpaceA];
  for (const perm of permuteTokens(shorterTokens)) {
    const joined = perm.join("");
    const sim =
      1 - levenshtein(joined, longerNoSpace) / Math.max(joined.length, longerNoSpace.length);
    if (sim > bestPermSim) bestPermSim = sim;
  }

  // 4. Ortak kelime oranı (fuzzy kelime eşleşmesi dahil)
  let matchedTokens = 0;
  for (const wa of ta) {
    if (
      tb.some(
        (wb) =>
          wa === wb ||
          (wa.length >= 4 &&
            wb.length >= 4 &&
            1 - levenshtein(wa, wb) / Math.max(wa.length, wb.length) >= 0.78)
      )
    ) {
      matchedTokens++;
    }
  }
  const tokenOverlap = matchedTokens / Math.max(ta.length, tb.length);

  // Kısa ad (>=2 kelime) uzun adın tamamen alt kümesiyse (örn: "YUSUF ÇINGIL" vs "ÇINGIL YUSUF EYMEN")
  const minTokens = Math.min(ta.length, tb.length);
  const subsetBonus =
    minTokens >= 2 && matchedTokens === minTokens ? 0.86 : 0;

  const rawMax = Math.max(
    charSim,
    noSpaceSim,
    sortedSim,
    bestPermSim,
    tokenOverlap * 0.96,
    subsetBonus
  );

  // Kardeş / aynı uzun soyad koruması:
  // Her iki ad da >= 2 kelimeliyse ve ortak bir kelime (soyad) dışında kalan kısım tamamen farklıysa
  // (örn: "YUSUF TÜRKMENOĞLU" vs "ELİF TÜRKMENOĞLU"), uzun soyadı yüzünden yüksek skor vermeyi engelle.
  if (rawTokensA.length >= 2 && rawTokensB.length >= 2 && rawMax >= 0.72) {
    const bSet = new Set(rawTokensB);
    const remA = rawTokensA.filter((t) => !bSet.has(t));
    const aSet = new Set(rawTokensA);
    const remB = rawTokensB.filter((t) => !aSet.has(t));
    if (remA.length > 0 && remB.length > 0) {
      const remJoinA = remA.join("");
      const remJoinB = remB.join("");
      const remSim =
        1 -
        levenshtein(remJoinA, remJoinB) /
          Math.max(remJoinA.length, remJoinB.length);
      if (remSim < 0.55) {
        return Math.min(rawMax, 0.6);
      }
    }
  }

  return rawMax;
}

export interface StudentMatchResult {
  studentId: string | null;
  matchReason: "EXACT_NAME" | "STUDENT_NO" | "FUZZY_NAME" | "UNMATCHED";
  confidence: number; // 0..100
}

/**
 * Optik/PDF'ten gelen öğrenci adını ve numarasını sistemdeki öğrencilerle akıllı eşleştirir:
 * 1. Türkçe karakter duyarsız tam ad eşleşmesi
 * 2. Geçerli ve tekil öğrenci numarası eşleşmesi ("0" gibi sahte numaralar hariç)
 * 3. Yazım hatası / eksik harf toleranslı benzerlik eşleşmesi (örn: "MAMUT KESEN" -> "MAHMUT KESEN")
 */
export function matchStudentSmart(
  rawName: string,
  studentNo: string,
  rawClassName: string,
  students: StudentDoc[]
): StudentMatchResult {
  if (students.length === 0) {
    return { studentId: null, matchReason: "UNMATCHED", confidence: 0 };
  }

  const cleanRaw = cleanNameForMatch(rawName);
  const noSpaceRaw = cleanRaw.replace(/\s+/g, "");
  const cleanNo = normalizeStudentNo(studentNo);

  // 1. Türkçe karakter ve boşluk duyarsız tam isim eşleşmesi
  const exactName = students.find((s) => {
    const cleanStu = cleanNameForMatch(s.fullName);
    return cleanStu === cleanRaw || (noSpaceRaw && cleanStu.replace(/\s+/g, "") === noSpaceRaw);
  });
  if (exactName) {
    return {
      studentId: exactName.id,
      matchReason: "EXACT_NAME",
      confidence: 100,
    };
  }

  // 2. Geçerli & tekil öğrenci numarası eşleşmesi (başındaki sıfırlar temizlenmiş)
  if (cleanNo) {
    const byNo = students.filter((s) => normalizeStudentNo(s.studentNo) === cleanNo);
    if (byNo.length === 1) {
      return {
        studentId: byNo[0].id,
        matchReason: "STUDENT_NO",
        confidence: 95,
      };
    }
  }

  // 3. Yazım hatası / eksik harf toleranslı benzerlik (Levenshtein)
  let bestStudent: StudentDoc | null = null;
  let bestScore = 0;
  const normClass = rawClassName.trim().toUpperCase();

  for (const s of students) {
    let sim = nameSimilarity(rawName, s.fullName);
    // Aynı sınıftaysa küçük bir öncelik bonusu
    if (normClass && s.className.toUpperCase() === normClass) {
      sim += 0.03;
    }
    if (sim > bestScore) {
      bestScore = sim;
      bestStudent = s;
    }
  }

  if (bestStudent && bestScore >= 0.78) {
    return {
      studentId: bestStudent.id,
      matchReason: "FUZZY_NAME",
      confidence: Math.min(99, Math.round(bestScore * 100)),
    };
  }

  return { studentId: null, matchReason: "UNMATCHED", confidence: 0 };
}
