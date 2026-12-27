import { z } from "zod";
import { calculateEta } from "@/lib/eta";
import {
  ConfirmationError,
  EmptyCartError,
  HighValueConfirmationRequiredError,
  NotFoundError,
  OrderCancellationError,
} from "@/lib/errors";
import { getSupabaseAdmin } from "@/lib/supabase";
import type {
  OrderPreviewSummary,
  OrderView,
  UserProfile,
} from "@/lib/types";
import { clearCart, viewCart } from "./cartService";
import {
  assertDishSafeForUser,
  assertRestaurantOpen,
  assertWithinBudget,
  requiresHighValueConfirmation,
} from "./guardrails";
import {
  findOpenAlternatives,
  hydrateDish,
} from "./restaurantService";
import {
  CANCELLABLE_STATUSES,
  syncAndHydrateOrder,
} from "./simulatorService";

const PREVIEW_TTL_MINUTES = 10;
const uuidSchema = z.string().uuid();

export async function previewOrder(
  user: UserProfile
): Promise<OrderPreviewSummary> {
  const cart = await viewCart(user);
  if (!cart.restaurant || cart.items.length === 0 || cart.eta_minutes === null) {
    throw new EmptyCartError("Cannot preview an empty cart");
  }

  const supabase = getSupabaseAdmin();
  const { data: restRaw, error: restErr } = await supabase
    .from("restaurants")
    .select("*")
    .eq("id", cart.restaurant.id)
    .single();

  if (restErr || !restRaw) {
    throw new NotFoundError(`Restaurant ${cart.restaurant.id} not found`);
  }

  if (!restRaw.is_open) {
    const alts = await findOpenAlternatives(
      user.city,
      String(restRaw.cuisine),
      String(restRaw.id)
    );
    assertRestaurantOpen(
      {
        id: String(restRaw.id),
        name: String(restRaw.name),
        is_open: Boolean(restRaw.is_open),
        open_hours: String(restRaw.open_hours),
      },
      alts
    );
  }

  // Re-verify dish safety (already hydrated freshly by viewCart) & user budget
  for (const item of cart.items) {
    assertDishSafeForUser(user, {
      id: item.dish_id,
      name: item.dish_name,
      veg_type: item.veg_type,
      jain_friendly: item.jain_friendly,
      allergens: item.allergens,
    });
  }

  assertWithinBudget(user.default_budget, cart.total_amount);

  const snapshot = cart.items.map((item) => ({
    dish_id: item.dish_id,
    dish_name: item.dish_name,
    quantity: item.quantity,
    unit_price: item.unit_price,
  }));

  const expiresAt = new Date(
    Date.now() + PREVIEW_TTL_MINUTES * 60 * 1000
  ).toISOString();

  // Address is anchored strictly to the authenticated user's profile
  const deliveryAddress = user.address;
  const requiresHighValue = requiresHighValueConfirmation(cart.total_amount);

  const { data: previewRow, error: insertErr } = await supabase
    .from("order_previews")
    .insert({
      user_id: user.id,
      restaurant_id: cart.restaurant.id,
      cart_snapshot: snapshot,
      cart_fingerprint: cart.cart_fingerprint,
      subtotal: cart.subtotal,
      delivery_fee: cart.delivery_fee,
      total_amount: cart.total_amount,
      delivery_address: deliveryAddress,
      eta_minutes: cart.eta_minutes,
      requires_high_value_confirm: requiresHighValue,
      expires_at: expiresAt,
    })
    .select("*")
    .single();

  if (insertErr || !previewRow) {
    throw new Error(`Failed creating order preview: ${insertErr?.message}`);
  }

  const maxPrep = Math.max(...cart.items.map((i) => i.prep_minutes));
  const etaBreakdown = calculateEta({
    prepMinutes: maxPrep,
    restaurantLat: Number(restRaw.lat),
    restaurantLng: Number(restRaw.lng),
    userLat: user.lat,
    userLng: user.lng,
  });

  const richItems = cart.items.map((item) => ({
    dish_id: item.dish_id,
    dish_name: item.dish_name,
    quantity: item.quantity,
    unit_price: item.unit_price,
    veg_type: item.veg_type,
    spice_level: item.spice_level,
    allergens: item.allergens,
  }));

  return {
    confirmation_id: String(previewRow.id),
    user_id: user.id,
    restaurant_id: cart.restaurant.id,
    restaurant_name: cart.restaurant.name,
    items: richItems,
    subtotal: Number(previewRow.subtotal),
    delivery_fee: Number(previewRow.delivery_fee),
    total_amount: Number(previewRow.total_amount),
    delivery_address: String(previewRow.delivery_address),
    eta_minutes: Number(previewRow.eta_minutes),
    prep_minutes: etaBreakdown.prep_minutes,
    travel_minutes: etaBreakdown.travel_minutes,
    distance_km: etaBreakdown.distance_km,
    requires_high_value_confirm: Boolean(
      previewRow.requires_high_value_confirm
    ),
    expires_at: String(previewRow.expires_at),
  };
}

export async function placeOrder(params: {
  user: UserProfile;
  confirmationId: string;
  confirmHighValue?: boolean;
}): Promise<OrderView> {
  const { user, confirmationId, confirmHighValue = false } = params;

  if (!uuidSchema.safeParse(confirmationId).success) {
    throw new ConfirmationError(
      "CONFIRMATION_INVALID",
      "Invalid confirmation_id format. Call preview_order first to obtain a valid confirmation_id."
    );
  }

  const supabase = getSupabaseAdmin();
  const { data: previewRaw, error: previewErr } = await supabase
    .from("order_previews")
    .select("*")
    .eq("id", confirmationId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (previewErr) {
    throw new Error(`Failed verifying confirmation_id: ${previewErr.message}`);
  }
  if (!previewRaw) {
    throw new ConfirmationError(
      "CONFIRMATION_INVALID",
      "Confirmation ID not found for this user. Call preview_order first."
    );
  }
  if (previewRaw.consumed_at) {
    throw new ConfirmationError(
      "CONFIRMATION_ALREADY_USED",
      "This confirmation_id has already been used to place an order."
    );
  }
  if (new Date(String(previewRaw.expires_at)).getTime() < Date.now()) {
    throw new ConfirmationError(
      "CONFIRMATION_EXPIRED",
      "This confirmation_id has expired. Please run preview_order again."
    );
  }

  const currentCart = await viewCart(user);
  if (
    !currentCart.restaurant ||
    currentCart.cart_fingerprint !== String(previewRaw.cart_fingerprint)
  ) {
    throw new ConfirmationError(
      "CART_MODIFIED_AFTER_PREVIEW",
      "Your cart changed after preview_order was generated. Please run preview_order again."
    );
  }

  if (
    Boolean(previewRaw.requires_high_value_confirm) &&
    confirmHighValue !== true
  ) {
    throw new HighValueConfirmationRequiredError(
      `Order total ₹${previewRaw.total_amount} is above ₹2,000 and requires explicit second confirmation (confirm_high_value: true).`,
      {
        confirmation_id: confirmationId,
        total_amount: Number(previewRaw.total_amount),
      }
    );
  }

  // Re-verify open status, diet/allergens, and budget right before commit
  const { data: restRaw } = await supabase
    .from("restaurants")
    .select("*")
    .eq("id", String(previewRaw.restaurant_id))
    .single();
  if (!restRaw || !restRaw.is_open) {
    assertRestaurantOpen({
      id: String(previewRaw.restaurant_id),
      name: currentCart.restaurant.name,
      is_open: Boolean(restRaw?.is_open),
      open_hours: String(restRaw?.open_hours ?? ""),
    });
  }

  const dishIds = currentCart.items.map((i) => i.dish_id);
  const { data: dishRows } = await supabase
    .from("dishes")
    .select("*")
    .in("id", dishIds);
  for (const row of dishRows ?? []) {
    assertDishSafeForUser(user, hydrateDish(row));
  }
  assertWithinBudget(user.default_budget, Number(previewRaw.total_amount));

  // Atomic consumption guard prevents double-order race conditions
  const nowIso = new Date().toISOString();
  const { data: consumedRow, error: consumeErr } = await supabase
    .from("order_previews")
    .update({ consumed_at: nowIso })
    .eq("id", confirmationId)
    .eq("user_id", user.id)
    .is("consumed_at", null)
    .select("id")
    .maybeSingle();

  if (consumeErr) {
    throw new Error(`Failed locking confirmation_id: ${consumeErr.message}`);
  }
  if (!consumedRow) {
    throw new ConfirmationError(
      "CONFIRMATION_ALREADY_USED",
      "This confirmation_id was already consumed."
    );
  }

  const { data: createdOrder, error: orderErr } = await supabase
    .from("orders")
    .insert({
      user_id: user.id,
      restaurant_id: String(previewRaw.restaurant_id),
      confirmation_id: confirmationId,
      status: "PLACED",
      subtotal: Number(previewRaw.subtotal),
      delivery_fee: Number(previewRaw.delivery_fee),
      total_amount: Number(previewRaw.total_amount),
      delivery_address: String(previewRaw.delivery_address),
      eta_minutes: Number(previewRaw.eta_minutes),
      placed_at: nowIso,
      status_updated_at: nowIso,
    })
    .select("id")
    .single();

  if (orderErr || !createdOrder) {
    throw new Error(`Failed creating order: ${orderErr?.message}`);
  }

  const orderId = String(createdOrder.id);
  const snapshotItems = Array.isArray(previewRaw.cart_snapshot)
    ? (previewRaw.cart_snapshot as Array<{
        dish_id: string;
        dish_name: string;
        quantity: number;
        unit_price: number;
      }>)
    : [];

  if (snapshotItems.length > 0) {
    const { error: itemsErr } = await supabase.from("order_items").insert(
      snapshotItems.map((item) => ({
        order_id: orderId,
        dish_id: item.dish_id,
        dish_name: item.dish_name,
        quantity: item.quantity,
        unit_price: item.unit_price,
      }))
    );
    if (itemsErr) {
      throw new Error(`Failed inserting order items: ${itemsErr.message}`);
    }
  }

  await supabase.from("order_events").insert({
    order_id: orderId,
    status: "PLACED",
    note: "Order received by Twiggy Genie",
    created_at: nowIso,
  });

  await clearCart(user.id);
  return syncAndHydrateOrder(orderId);
}

export async function trackOrder(params: {
  userId: string;
  orderId?: string;
}): Promise<OrderView> {
  const supabase = getSupabaseAdmin();
  let targetOrderId = params.orderId;

  if (targetOrderId) {
    if (!uuidSchema.safeParse(targetOrderId).success) {
      throw new NotFoundError(`Order ${targetOrderId} not found`);
    }
    const { data: owned } = await supabase
      .from("orders")
      .select("id")
      .eq("id", targetOrderId)
      .eq("user_id", params.userId)
      .maybeSingle();

    if (!owned) {
      throw new NotFoundError(`Order ${targetOrderId} not found`);
    }
  } else {
    const { data: latest } = await supabase
      .from("orders")
      .select("id")
      .eq("user_id", params.userId)
      .order("placed_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!latest) {
      throw new NotFoundError("No orders found for this user");
    }
    targetOrderId = String(latest.id);
  }

  return syncAndHydrateOrder(targetOrderId);
}

export async function listOrders(userId: string): Promise<OrderView[]> {
  const supabase = getSupabaseAdmin();
  const { data: rows, error } = await supabase
    .from("orders")
    .select("id")
    .eq("user_id", userId)
    .order("placed_at", { ascending: false })
    .limit(20);

  if (error) {
    throw new Error(`Failed listing orders: ${error.message}`);
  }

  const hydrated: OrderView[] = [];
  for (const row of rows ?? []) {
    hydrated.push(await syncAndHydrateOrder(String(row.id)));
  }
  return hydrated;
}

export async function cancelOrder(params: {
  userId: string;
  orderId: string;
  reason?: string;
}): Promise<OrderView> {
  const { userId, orderId, reason } = params;
  if (!uuidSchema.safeParse(orderId).success) {
    throw new NotFoundError(`Order ${orderId} not found`);
  }

  const supabase = getSupabaseAdmin();
  const { data: owned } = await supabase
    .from("orders")
    .select("id")
    .eq("id", orderId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!owned) {
    throw new NotFoundError(`Order ${orderId} not found`);
  }

  const current = await syncAndHydrateOrder(orderId);
  if (!CANCELLABLE_STATUSES.has(current.status)) {
    throw new OrderCancellationError(
      `Order cannot be cancelled once status is ${current.status}`,
      { order_id: orderId, status: current.status }
    );
  }

  const nowIso = new Date().toISOString();
  const cleanReason = reason?.trim() || "Cancelled by user";

  const { error: updErr } = await supabase
    .from("orders")
    .update({
      status: "CANCELLED",
      cancel_reason: cleanReason,
      status_updated_at: nowIso,
    })
    .eq("id", orderId)
    .eq("user_id", userId);

  if (updErr) {
    throw new Error(`Failed cancelling order: ${updErr.message}`);
  }

  await supabase.from("order_events").insert({
    order_id: orderId,
    status: "CANCELLED",
    note: cleanReason,
    created_at: nowIso,
  });

  return syncAndHydrateOrder(orderId);
}
