import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { requireAuthenticatedUser } from "@/services/authService";
import { getUserPreferences } from "@/services/preferenceService";

export async function GET(req: Request) {
  try {
    const user = await requireAuthenticatedUser(req);
    const preferences = await getUserPreferences(user);
    return NextResponse.json({ preferences });
  } catch (error) {
    return handleApiError(error);
  }
}
