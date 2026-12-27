import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";

export async function GET() {
  try {
    const env = getEnv();
    return NextResponse.json({
      ok: true,
      service: "twiggy-genie",
      supabaseConfigured: Boolean(env.NEXT_PUBLIC_SUPABASE_URL),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Health check failed",
      },
      { status: 500 }
    );
  }
}
