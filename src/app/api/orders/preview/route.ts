import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { requireAuthenticatedUser } from "@/services/authService";
import { previewOrder } from "@/services/orderService";

export async function POST(req: Request) {
  try {
    const user = await requireAuthenticatedUser(req);
    const preview = await previewOrder(user);
    return NextResponse.json({ preview });
  } catch (error) {
    return handleApiError(error);
  }
}
