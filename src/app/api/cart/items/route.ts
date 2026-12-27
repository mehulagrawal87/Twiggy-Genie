import { NextResponse } from "next/server";
import { z } from "zod";
import { ValidationError } from "@/lib/errors";
import { handleApiError, parseJsonBody } from "@/lib/http";
import { requireAuthenticatedUser } from "@/services/authService";
import { addToCart, updateCartItemQuantity } from "@/services/cartService";

const addCartItemSchema = z.object({
  dish_id: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(50).default(1),
  replace_cart: z.boolean().default(false),
});

const patchCartItemSchema = z.object({
  dish_id: z.string().trim().min(1),
  quantity: z.number().int().min(0).max(50),
});

export async function POST(req: Request) {
  try {
    const user = await requireAuthenticatedUser(req);
    const input = await parseJsonBody(req, addCartItemSchema);
    const cart = await addToCart({
      user,
      dishId: input.dish_id,
      quantity: input.quantity,
      replaceCart: input.replace_cart,
    });
    return NextResponse.json({ cart });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireAuthenticatedUser(req);
    const input = await parseJsonBody(req, patchCartItemSchema);
    const cart = await updateCartItemQuantity({
      user,
      dishId: input.dish_id,
      quantity: input.quantity,
    });
    return NextResponse.json({ cart });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireAuthenticatedUser(req);
    const url = new URL(req.url);
    let dishId = url.searchParams.get("dish_id");

    if (!dishId) {
      const body = await req.json().catch(() => null);
      if (body && typeof body.dish_id === "string") {
        dishId = body.dish_id;
      }
    }

    if (!dishId || !dishId.trim()) {
      throw new ValidationError("dish_id is required");
    }

    const cart = await updateCartItemQuantity({
      user,
      dishId: dishId.trim(),
      quantity: 0,
    });
    return NextResponse.json({ cart });
  } catch (error) {
    return handleApiError(error);
  }
}
