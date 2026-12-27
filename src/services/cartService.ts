import { calculateEta } from "@/lib/eta";
import {
  CartConflictError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { getSupabaseAdmin } from "@/lib/supabase";
import type {
  CartItemView,
  CartView,
  City,
  RestaurantRow,
  UserProfile,
} from "@/lib/types";
import {
  DELIVERY_FEE_INR,
  assertDishSafeForUser,
  assertRestaurantOpen,
  assertWithinBudget,
  computeCartFingerprint,
  requiresHighValueConfirmation,
} from "./guardrails";
import {
  findOpenAlternatives,
  getSafeAlternativesInRestaurant,
  hydrateDish,
} from "./restaurantService";

function emptyCartView(user: UserProfile, cartId: string | null): CartView {
  return {
    cart_id: cartId,
    user_id: user.id,
    restaurant: null,
    items: [],
    item_count: 0,
    subtotal: 0,
    delivery_fee: 0,
    total_amount: 0,
    eta_minutes: null,
    default_budget: user.default_budget,
    budget_remaining: user.default_budget,
    requires_high_value_confirm: false,
    cart_fingerprint: computeCartFingerprint("EMPTY", []),
  };
}

async function getOrCreateCartRow(userId: string): Promise<{
  id: string;
  user_id: string;
  restaurant_id: string | null;
}> {
  const supabase = getSupabaseAdmin();
  const { data: existing, error: fetchErr } = await supabase
    .from("carts")
    .select("id, user_id, restaurant_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (fetchErr) {
    throw new Error(`Failed loading cart: ${fetchErr.message}`);
  }
  if (existing) {
    return {
      id: String(existing.id),
      user_id: String(existing.user_id),
      restaurant_id: existing.restaurant_id ? String(existing.restaurant_id) : null,
    };
  }

  const { data: created, error: createErr } = await supabase
    .from("carts")
    .insert({ user_id: userId, restaurant_id: null })
    .select("id, user_id, restaurant_id")
    .single();

  if (createErr || !created) {
    throw new Error(`Failed creating cart: ${createErr?.message}`);
  }

  return {
    id: String(created.id),
    user_id: String(created.user_id),
    restaurant_id: created.restaurant_id ? String(created.restaurant_id) : null,
  };
}

export async function viewCart(user: UserProfile): Promise<CartView> {
  const supabase = getSupabaseAdmin();
  const cartRow = await getOrCreateCartRow(user.id);

  const { data: itemRows, error: itemErr } = await supabase
    .from("cart_items")
    .select("dish_id, quantity, unit_price, dishes(*)")
    .eq("cart_id", cartRow.id)
    .order("created_at", { ascending: true });

  if (itemErr) {
    throw new Error(`Failed loading cart items: ${itemErr.message}`);
  }

  if (!itemRows || itemRows.length === 0 || !cartRow.restaurant_id) {
    return emptyCartView(user, cartRow.id);
  }

  const { data: restRaw, error: restErr } = await supabase
    .from("restaurants")
    .select("*")
    .eq("id", cartRow.restaurant_id)
    .single();

  if (restErr || !restRaw) {
    throw new NotFoundError(`Restaurant ${cartRow.restaurant_id} not found`);
  }

  const restaurant: RestaurantRow = {
    id: String(restRaw.id),
    name: String(restRaw.name),
    city: restRaw.city as City,
    cuisine: String(restRaw.cuisine),
    description: String(restRaw.description),
    lat: Number(restRaw.lat),
    lng: Number(restRaw.lng),
    rating: Number(restRaw.rating),
    open_hours: String(restRaw.open_hours),
    is_open: Boolean(restRaw.is_open),
    price_band: Number(restRaw.price_band),
  };

  const items: CartItemView[] = itemRows.map((row) => {
    const dishRaw = Array.isArray(row.dishes) ? row.dishes[0] : row.dishes;
    const dish = hydrateDish(dishRaw as Record<string, unknown>);
    const quantity = Number(row.quantity);
    const unit_price = Number(row.unit_price);
    return {
      dish_id: dish.id,
      dish_name: dish.name,
      veg_type: dish.veg_type,
      jain_friendly: dish.jain_friendly,
      spice_level: dish.spice_level,
      allergens: dish.allergens,
      quantity,
      unit_price,
      line_total: quantity * unit_price,
      prep_minutes: dish.prep_minutes,
    };
  });

  const item_count = items.reduce((sum, i) => sum + i.quantity, 0);
  const subtotal = items.reduce((sum, i) => sum + i.line_total, 0);
  const delivery_fee = DELIVERY_FEE_INR;
  const total_amount = subtotal + delivery_fee;
  const maxPrep = Math.max(...items.map((i) => i.prep_minutes));
  const eta = calculateEta({
    prepMinutes: maxPrep,
    restaurantLat: restaurant.lat,
    restaurantLng: restaurant.lng,
    userLat: user.lat,
    userLng: user.lng,
  });

  return {
    cart_id: cartRow.id,
    user_id: user.id,
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      is_open: restaurant.is_open,
    },
    items,
    item_count,
    subtotal,
    delivery_fee,
    total_amount,
    eta_minutes: eta.eta_minutes,
    default_budget: user.default_budget,
    budget_remaining:
      user.default_budget !== null
        ? user.default_budget - total_amount
        : null,
    requires_high_value_confirm: requiresHighValueConfirmation(total_amount),
    cart_fingerprint: computeCartFingerprint(restaurant.id, items),
  };
}

export async function addToCart(params: {
  user: UserProfile;
  dishId: string;
  quantity: number;
  replaceCart?: boolean;
}): Promise<CartView> {
  const { user, dishId, quantity, replaceCart = false } = params;

  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
    throw new ValidationError("Quantity must be an integer between 1 and 50");
  }

  const supabase = getSupabaseAdmin();
  const { data: dishRaw, error: dishErr } = await supabase
    .from("dishes")
    .select("*")
    .eq("id", dishId)
    .maybeSingle();

  if (dishErr) {
    throw new Error(`Failed loading dish: ${dishErr.message}`);
  }
  if (!dishRaw) {
    throw new NotFoundError(`Dish ${dishId} not found`, { dish_id: dishId });
  }

  const dish = hydrateDish(dishRaw);

  const [{ data: restRaw, error: restErr }, currentCart] = await Promise.all([
    supabase
      .from("restaurants")
      .select("*")
      .eq("id", dish.restaurant_id)
      .single(),
    viewCart(user),
  ]);

  if (restErr || !restRaw) {
    throw new NotFoundError(`Restaurant ${dish.restaurant_id} not found`);
  }

  const restaurant: RestaurantRow = {
    id: String(restRaw.id),
    name: String(restRaw.name),
    city: restRaw.city as City,
    cuisine: String(restRaw.cuisine),
    description: String(restRaw.description),
    lat: Number(restRaw.lat),
    lng: Number(restRaw.lng),
    rating: Number(restRaw.rating),
    open_hours: String(restRaw.open_hours),
    is_open: Boolean(restRaw.is_open),
    price_band: Number(restRaw.price_band),
  };

  // Guardrail 1: Closed restaurants cannot take orders
  if (!restaurant.is_open) {
    const alts = await findOpenAlternatives(
      restaurant.city,
      restaurant.cuisine,
      restaurant.id
    );
    assertRestaurantOpen(restaurant, alts);
  }

  // Guardrail 2: Diet & Allergen safety enforced in server code (fetch alternatives only on rejection)
  try {
    assertDishSafeForUser(user, dish);
  } catch (err) {
    const safeAlts = await getSafeAlternativesInRestaurant(restaurant.id, user);
    assertDishSafeForUser(user, dish, safeAlts);
    throw err;
  }

  const isDifferentRestaurant =
    Boolean(currentCart.restaurant) &&
    currentCart.restaurant!.id !== restaurant.id &&
    currentCart.items.length > 0;

  // Guardrail 3: Single-restaurant cart enforcement
  if (isDifferentRestaurant && !replaceCart) {
    throw new CartConflictError(
      `Your cart already contains items from "${currentCart.restaurant!.name}". Clear cart or pass replace_cart=true to switch to "${restaurant.name}".`,
      {
        current_restaurant_id: currentCart.restaurant!.id,
        current_restaurant_name: currentCart.restaurant!.name,
        requested_restaurant_id: restaurant.id,
        requested_restaurant_name: restaurant.name,
      }
    );
  }

  const baseSubtotal = isDifferentRestaurant ? 0 : currentCart.subtotal;
  const existingItem = isDifferentRestaurant
    ? undefined
    : currentCart.items.find((i) => i.dish_id === dish.id);
  const newQty = (existingItem?.quantity ?? 0) + quantity;
  const projectedTotal = baseSubtotal + quantity * dish.price + DELIVERY_FEE_INR;

  // Guardrail 4: Enforce user's budget ceiling before mutating cart
  assertWithinBudget(user.default_budget, projectedTotal);

  if (isDifferentRestaurant && replaceCart) {
    await clearCart(user.id);
  }

  const cartRow = await getOrCreateCartRow(user.id);
  const { error: cartUpdErr } = await supabase
    .from("carts")
    .update({
      restaurant_id: restaurant.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", cartRow.id);

  if (cartUpdErr) {
    throw new Error(`Failed updating cart restaurant: ${cartUpdErr.message}`);
  }

  const { error: itemUpsertErr } = await supabase.from("cart_items").upsert(
    {
      cart_id: cartRow.id,
      dish_id: dish.id,
      quantity: newQty,
      unit_price: dish.price,
    },
    { onConflict: "cart_id,dish_id" }
  );

  if (itemUpsertErr) {
    throw new Error(`Failed saving cart item: ${itemUpsertErr.message}`);
  }

  return viewCart(user);
}

export async function updateCartItemQuantity(params: {
  user: UserProfile;
  dishId: string;
  quantity: number;
}): Promise<CartView> {
  const { user, dishId, quantity } = params;
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
    throw new ValidationError("Quantity must be an integer between 0 and 50");
  }

  const currentCart = await viewCart(user);
  if (!currentCart.cart_id) {
    throw new NotFoundError("Cart not found");
  }

  const existing = currentCart.items.find((i) => i.dish_id === dishId);
  if (!existing) {
    throw new NotFoundError(`Dish ${dishId} is not in your cart`, {
      dish_id: dishId,
    });
  }

  const supabase = getSupabaseAdmin();

  if (quantity === 0) {
    await supabase
      .from("cart_items")
      .delete()
      .eq("cart_id", currentCart.cart_id)
      .eq("dish_id", dishId);

    if (currentCart.items.length === 1) {
      await supabase
        .from("carts")
        .update({ restaurant_id: null, updated_at: new Date().toISOString() })
        .eq("id", currentCart.cart_id);
    }
    return viewCart(user);
  }

  const projectedSubtotal =
    currentCart.subtotal - existing.line_total + quantity * existing.unit_price;
  assertWithinBudget(user.default_budget, projectedSubtotal + DELIVERY_FEE_INR);

  const { error } = await supabase
    .from("cart_items")
    .update({ quantity })
    .eq("cart_id", currentCart.cart_id)
    .eq("dish_id", dishId);

  if (error) {
    throw new Error(`Failed updating cart item quantity: ${error.message}`);
  }

  await supabase
    .from("carts")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", currentCart.cart_id);

  return viewCart(user);
}

export async function clearCart(userId: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  const cartRow = await getOrCreateCartRow(userId);
  await supabase.from("cart_items").delete().eq("cart_id", cartRow.id);
  await supabase
    .from("carts")
    .update({ restaurant_id: null, updated_at: new Date().toISOString() })
    .eq("id", cartRow.id);
}
