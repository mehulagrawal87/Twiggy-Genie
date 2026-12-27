import { NextResponse } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/http";
import {
  createEvalUserAndToken,
  evalTokenInputSchema,
} from "@/services/authService";

export async function POST(req: Request) {
  try {
    const input = await parseJsonBody(req, evalTokenInputSchema);
    const { token } = await createEvalUserAndToken(input);
    return NextResponse.json({ token }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
