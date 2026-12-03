import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 60;

function getBackendUrl(): string {
  return (
    process.env.PARSER_API_URL ||
    process.env.NEXT_PUBLIC_PARSER_URL ||
    "http://127.0.0.1:8000"
  ).replace(/\/+$/, "");
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.text();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const secret = process.env.BACKEND_API_SECRET;
    if (secret) {
      headers["X-API-Secret"] = secret;
    }

    const upstream = await fetch(`${getBackendUrl()}/api/parent-message`, {
      method: "POST",
      headers,
      body,
    });

    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: { "Content-Type": upstream.headers.get("content-type") || "application/json" },
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Mesaj servisine bağlanılamadı." },
      { status: 502 }
    );
  }
}
