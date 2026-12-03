import { NextResponse } from "next/server";

function getBackendUrl(): string {
  return (
    process.env.PARSER_API_URL ||
    process.env.NEXT_PUBLIC_PARSER_URL ||
    "http://127.0.0.1:8000"
  ).replace(/\/+$/, "");
}

export async function GET() {
  try {
    const upstream = await fetch(`${getBackendUrl()}/health`, {
      cache: "no-store",
    });
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "application/json",
      },
    });
  } catch {
    return NextResponse.json(
      { status: "unreachable", geminiConfigured: false, geminiModel: "" },
      { status: 502 }
    );
  }
}
