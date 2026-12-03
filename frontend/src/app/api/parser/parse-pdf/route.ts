import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 300;

function getBackendUrl(): string {
  return (
    process.env.PARSER_API_URL ||
    process.env.NEXT_PUBLIC_PARSER_URL ||
    "http://127.0.0.1:8000"
  ).replace(/\/+$/, "");
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const headers: Record<string, string> = {};
    const secret = process.env.BACKEND_API_SECRET;
    if (secret) {
      headers["X-API-Secret"] = secret;
    }

    const upstream = await fetch(`${getBackendUrl()}/api/parse-pdf`, {
      method: "POST",
      headers,
      body: formData,
    });

    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: { "Content-Type": upstream.headers.get("content-type") || "application/json" },
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "PDF analiz servisine bağlanılamadı." },
      { status: 502 }
    );
  }
}
