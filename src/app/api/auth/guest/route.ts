import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import { handleApiError } from "@/lib/http";
import { createGuestUserAndSession } from "@/services/authService";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { city?: string };
    const { user, token } = await createGuestUserAndSession(
      body.city || "Bengaluru"
    );

    const res = NextResponse.json({ user }, { status: 201 });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
      maxAge: 7 * 24 * 60 * 60,
    });
    return res;
  } catch (error) {
    return handleApiError(error);
  }
}
