import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  createSessionToken,
  safeComparePassword,
  verifySessionToken,
} from "@/lib/authSession";

// Basit kaba kuvvet (brute-force) koruması
const failedAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_FAILS = 10;
const WINDOW_MS = 5 * 60 * 1000;

export async function GET(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const authenticated = await verifySessionToken(token);
  return NextResponse.json({ authenticated });
}

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const record = failedAttempts.get(ip);
  if (record && now < record.resetAt && record.count >= MAX_FAILS) {
    return NextResponse.json(
      {
        authenticated: false,
        error: "Çok fazla hatalı deneme. Lütfen 5 dakika sonra tekrar deneyin.",
      },
      { status: 429 }
    );
  }

  const { username, password } = (await req.json()) as {
    username?: string;
    password?: string;
  };

  const expectedUser = process.env.ADMIN_USERNAME || "admin";
  const expectedPass = process.env.ADMIN_PASSWORD || "";

  if (!expectedPass) {
    return NextResponse.json(
      { authenticated: false, error: "Sunucu şifre ayarı (ADMIN_PASSWORD) tanımlı değil." },
      { status: 500 }
    );
  }

  if (
    username &&
    password &&
    safeComparePassword(username.trim(), expectedUser) &&
    safeComparePassword(password, expectedPass)
  ) {
    failedAttempts.delete(ip);
    const token = await createSessionToken(expectedUser);
    const res = NextResponse.json({ authenticated: true });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7, // 7 gün
    });
    return res;
  }

  const nextCount = record && now < record.resetAt ? record.count + 1 : 1;
  failedAttempts.set(ip, {
    count: nextCount,
    resetAt: record && now < record.resetAt ? record.resetAt : now + WINDOW_MS,
  });

  return NextResponse.json(
    { authenticated: false, error: "Kullanıcı adı veya şifre hatalı." },
    { status: 401 }
  );
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.delete(SESSION_COOKIE_NAME);
  return res;
}
