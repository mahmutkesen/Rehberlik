import { NextResponse } from "next/server";

function getBackendUrl(): string {
  return (
    process.env.PARSER_API_URL ||
    process.env.NEXT_PUBLIC_PARSER_URL ||
    "http://127.0.0.1:8000"
  ).replace(/\/+$/, "");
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

export async function GET() {
  const parserUrl = getBackendUrl();
  const secret = (process.env.BACKEND_API_SECRET || "").trim();
  const token = secret ? await signUploadToken(secret) : "";
  return NextResponse.json({ parserUrl, token });
}
