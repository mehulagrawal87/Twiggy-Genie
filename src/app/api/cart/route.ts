import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { requireAuthenticatedUser } from "@/services/authService";
import { clearCart, viewCart } from "@/services/cartService";

export async function GET(req: Request) {
  try {
    const user = await requireAuthenticatedUser(req);
    const cart = await viewCart(user);
    return NextResponse.json({ cart });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireAuthenticatedUser(req);
    await clearCart(user.id);
    const cart = await viewCart(user);
    return NextResponse.json({ cart });
  } catch (error) {
    return handleApiError(error);
  }
}
