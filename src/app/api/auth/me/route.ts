import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { requireAuthenticatedUser } from "@/services/authService";

export async function GET(req: Request) {
  try {
    const user = await requireAuthenticatedUser(req);
    return NextResponse.json({ user });
  } catch (error) {
    return handleApiError(error);
  }
}
