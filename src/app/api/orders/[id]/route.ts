import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { requireAuthenticatedUser } from "@/services/authService";
import { trackOrder } from "@/services/orderService";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuthenticatedUser(req);
    const { id } = await context.params;
    const order = await trackOrder({ userId: user.id, orderId: id });
    return NextResponse.json({ order });
  } catch (error) {
    return handleApiError(error);
  }
}
