import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createGroupInviteToken,
  verifyGroupInviteToken,
} from "@/lib/groupInvite";
import { handleApiError, parseJsonBody } from "@/lib/http";
import { requireAuthenticatedUser } from "@/services/authService";
import { addToCart, viewCart } from "@/services/cartService";
import { getProfile } from "@/services/profileService";
import { getMenu, searchRestaurants } from "@/services/restaurantService";

// Host creates a shareable group invite link for their active cart
export async function POST(req: Request) {
  try {
    const host = await requireAuthenticatedUser(req);
    const cart = await viewCart(host);
    const token = createGroupInviteToken({
      userId: host.id,
      restaurantId: cart.restaurant?.id ?? null,
    });
    return NextResponse.json({ invite_token: token });
  } catch (error) {
    return handleApiError(error);
  }
}

// Friend reads the shared group cart + safe menu under host guardrails
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const invite = url.searchParams.get("invite");
    if (!invite) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "invite token required" } },
        { status: 400 }
      );
    }

    const payload = verifyGroupInviteToken(invite);
    const host = await getProfile(payload.userId);
    const cart = await viewCart(host);

    const targetRestaurantId =
      cart.restaurant?.id ?? payload.restaurantId ?? null;
    const menu = targetRestaurantId
      ? await getMenu({ user: host, restaurantId: targetRestaurantId })
      : null;

    const restaurants = menu
      ? []
      : await searchRestaurants({ user: host, openOnly: true, limit: 15 });

    return NextResponse.json({
      host: {
        name: host.name,
        city: host.city,
        diet: host.diet,
        allergens: host.allergens,
        default_budget: host.default_budget,
      },
      cart,
      menu,
      restaurants,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const groupAddSchema = z.object({
  invite: z.string().min(1),
  dish_id: z.string().min(1),
  quantity: z.number().int().min(1).max(20).default(1),
});

// Friend adds a safe dish into the host's cart (all host diet/allergen/budget guardrails enforced!)
export async function PUT(req: Request) {
  try {
    const body = await parseJsonBody(req, groupAddSchema);
    const payload = verifyGroupInviteToken(body.invite);
    const host = await getProfile(payload.userId);
    const cart = await addToCart({
      user: host,
      dishId: body.dish_id,
      quantity: body.quantity,
      replaceCart: false,
    });
    return NextResponse.json({ cart });
  } catch (error) {
    return handleApiError(error);
  }
}
