import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/http";
import { requireAuthenticatedUser } from "@/services/authService";
import { cancelOrder } from "@/services/orderService";

const cancelSchema = z
  .object({
    reason: z.string().trim().max(240).optional(),
  })
  .optional();

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuthenticatedUser(req);
    const { id } = await context.params;

    const rawBody = await req.json().catch(() => undefined);
    const parsed = cancelSchema.parse(rawBody);
    const order = await cancelOrder({
      userId: user.id,
      orderId: id,
      reason: parsed?.reason,
    });
    return NextResponse.json({ order });
  } catch (error) {
    return handleApiError(error);
  }
}
