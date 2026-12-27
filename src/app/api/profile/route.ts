import { NextResponse } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/http";
import { requireAuthenticatedUser } from "@/services/authService";
import {
  getProfile,
  updateProfile,
  updateProfileInputSchema,
} from "@/services/profileService";

export async function GET(req: Request) {
  try {
    const user = await requireAuthenticatedUser(req);
    const profile = await getProfile(user.id);
    return NextResponse.json({ profile });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireAuthenticatedUser(req);
    const input = await parseJsonBody(req, updateProfileInputSchema);
    const profile = await updateProfile(user.id, input);
    return NextResponse.json({ profile });
  } catch (error) {
    return handleApiError(error);
  }
}
