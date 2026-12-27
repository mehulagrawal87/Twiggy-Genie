import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import { handleApiError, parseJsonBody } from "@/lib/http";
import { loginInputSchema, loginUser } from "@/services/authService";

export async function POST(req: Request) {
  try {
    const input = await parseJsonBody(req, loginInputSchema);
    const { user, token } = await loginUser(input);

    const res = NextResponse.json({ user }, { status: 200 });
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
