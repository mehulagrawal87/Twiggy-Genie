import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import {
  createMcpTokenForUser,
  requireAuthenticatedUser,
} from "@/services/authService";

export async function POST(req: Request) {
  try {
    const user = await requireAuthenticatedUser(req);
    const token = await createMcpTokenForUser(user.id);
    return NextResponse.json({ token });
  } catch (error) {
    return handleApiError(error);
  }
}
