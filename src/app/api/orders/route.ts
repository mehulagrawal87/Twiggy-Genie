import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, parseJsonBody } from "@/lib/http";
import { requireAuthenticatedUser } from "@/services/authService";
import { listOrders, placeOrder } from "@/services/orderService";

const placeOrderSchema = z.object({
  confirmation_id: z.string().trim().min(1),
  confirm_high_value: z.boolean().default(false),
});

export async function GET(req: Request) {
  try {
    const user = await requireAuthenticatedUser(req);
    const orders = await listOrders(user.id);
    return NextResponse.json({ orders });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuthenticatedUser(req);
    const input = await parseJsonBody(req, placeOrderSchema);
    const order = await placeOrder({
      user,
      confirmationId: input.confirmation_id,
      confirmHighValue: input.confirm_high_value,
    });
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
