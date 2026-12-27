import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, extractRequestToken } from "@/lib/auth";
import { handleApiError } from "@/lib/http";
import { revokeToken } from "@/services/authService";

export async function POST(req: Request) {
  try {
    const token = extractRequestToken(req);
    if (token) {
      await revokeToken(token);
    }
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return res;
  } catch (error) {
    return handleApiError(error);
  }
}
