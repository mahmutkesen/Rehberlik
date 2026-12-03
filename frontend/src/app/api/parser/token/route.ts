import { NextRequest, NextResponse } from "next/server";
import { readDb, writeDb } from "@/lib/serverStore";

export const DAILY_PDF_LIMIT = 5;
export const WEEKLY_PDF_LIMIT = 20;

function getBackendUrl(): string {
  return (
    process.env.PARSER_API_URL ||
    process.env.NEXT_PUBLIC_PARSER_URL ||
    "http://127.0.0.1:8000"
  ).replace(/\/+$/, "");
}

function getIstanbulDateKey(d: Date): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Istanbul",
  }).format(d);
}

async function signUploadToken(secret: string): Promise<string> {
  const expMs = Date.now() + 10 * 60 * 1000; // 10 dakika geçerli
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    enc.encode(`upload.${expMs}`)
  );
  const hex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${expMs}.${hex}`;
}

export async function POST() {
  const db = await readDb();
  const now = new Date();
  const weekAgoMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const todayKey = getIstanbulDateKey(now);

  const recent = (db.pdfUploadTimestamps || []).filter((ts) => {
    const t = Date.parse(ts);
    return Number.isFinite(t) && t >= weekAgoMs;
  });

  const dailyUsed = recent.filter(
    (ts) => getIstanbulDateKey(new Date(ts)) === todayKey
  ).length;
  const weeklyUsed = recent.length;

  if (dailyUsed >= DAILY_PDF_LIMIT) {
    return NextResponse.json(
      {
        error: `Günlük ${DAILY_PDF_LIMIT} PDF yükleme hakkınız doldu. Yarın tekrar yükleyebilirsiniz.`,
      },
      { status: 429 }
    );
  }
  if (weeklyUsed >= WEEKLY_PDF_LIMIT) {
    return NextResponse.json(
      {
        error: `Haftalık ${WEEKLY_PDF_LIMIT} PDF yükleme hakkınız doldu.`,
      },
      { status: 429 }
    );
  }

  const usedTimestamp = now.toISOString();
  db.pdfUploadTimestamps = [...recent, usedTimestamp];
  await writeDb(db);

  const parserUrl = getBackendUrl();
  const secret = (process.env.BACKEND_API_SECRET || "").trim();
  const token = secret ? await signUploadToken(secret) : "";
  return NextResponse.json({
    parserUrl,
    token,
    usedTimestamp,
    dailyRemaining: Math.max(0, DAILY_PDF_LIMIT - (dailyUsed + 1)),
    weeklyRemaining: Math.max(0, WEEKLY_PDF_LIMIT - (weeklyUsed + 1)),
  });
}

export async function DELETE(req: NextRequest) {
  // Analiz ağ/sunucu hatasıyla başarısız olursa hakkı geri iade et
  const body = (await req.json().catch(() => ({}))) as {
    usedTimestamp?: string;
  };
  if (!body.usedTimestamp) {
    return NextResponse.json({ refunded: false });
  }
  const db = await readDb();
  const prev = db.pdfUploadTimestamps || [];
  const next = prev.filter((ts) => ts !== body.usedTimestamp);
  if (next.length !== prev.length) {
    db.pdfUploadTimestamps = next;
    await writeDb(db);
  }
  return NextResponse.json({ refunded: true });
}
