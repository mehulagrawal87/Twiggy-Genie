import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CITY_COORDINATES } from "@/lib/eta";
import {
  AllergenBlockedError,
  BudgetExceededError,
  ConfirmationError,
  DietViolationError,
  HighValueConfirmationRequiredError,
  RestaurantClosedError,
} from "@/lib/errors";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { UserProfile } from "@/lib/types";
import {
  addToCart,
  clearCart,
  updateCartItemQuantity,
  viewCart,
} from "@/services/cartService";
import {
  cancelOrder,
  placeOrder,
  previewOrder,
  trackOrder,
} from "@/services/orderService";
import { getMenu, searchRestaurants } from "@/services/restaurantService";

describe("shared commerce services & DB guardrails", () => {
  const supabase = getSupabaseAdmin();
  const createdUserIds: string[] = [];

  async function createTestUser(overrides: Partial<UserProfile>): Promise<UserProfile> {
    const coords = CITY_COORDINATES[overrides.city ?? "Bengaluru"];
    const { data, error } = await supabase
      .from("users")
      .insert({
        email: `step3_${Date.now()}_${Math.random().toString(36).slice(2, 8)}@twiggy.local`,
        name: "Step 3 Tester",
        city: overrides.city ?? "Bengaluru",
        address: overrides.address ?? coords.defaultAddress,
        lat: overrides.lat ?? coords.lat,
        lng: overrides.lng ?? coords.lng,
        diet: overrides.diet ?? "veg",
        allergens: overrides.allergens ?? [],
        default_budget: overrides.default_budget ?? null,
        is_eval: true,
      })
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(`Failed creating test user: ${error?.message}`);
    }
    createdUserIds.push(String(data.id));
    return {
      id: String(data.id),
      email: String(data.email),
      name: String(data.name),
      city: data.city,
      address: String(data.address),
      lat: Number(data.lat),
      lng: Number(data.lng),
      diet: data.diet,
      allergens: data.allergens ?? [],
      default_budget: data.default_budget,
      is_eval: Boolean(data.is_eval),
      created_at: String(data.created_at),
      updated_at: String(data.updated_at),
    };
  }

  let closedDishId = "";
  let openRestId = "";
  let peanutDishId = "";
  let nonvegDishId = "";
  let safeJainDishId = "";
  let safeVegDishPrice = 0;

  beforeAll(async () => {
    const { data: closedRest } = await supabase
      .from("restaurants")
      .select("id")
      .eq("is_open", false)
      .limit(1)
      .single();
    const { data: closedDish } = await supabase
      .from("dishes")
      .select("id")
      .eq("restaurant_id", closedRest!.id)
      .limit(1)
      .single();
    closedDishId = String(closedDish!.id);

    const { data: openRest } = await supabase
      .from("restaurants")
      .select("id")
      .eq("city", "Bengaluru")
      .eq("is_open", true)
      .limit(1)
      .single();
    openRestId = String(openRest!.id);

    const { data: peanutDish } = await supabase
      .from("dishes")
      .select("id")
      .contains("allergens", ["peanut"])
      .limit(1)
      .single();
    peanutDishId = String(peanutDish!.id);

    const { data: meatDish } = await supabase
      .from("dishes")
      .select("id")
      .eq("veg_type", "nonveg")
      .limit(1)
      .single();
    nonvegDishId = String(meatDish!.id);

    // Find an open restaurant dish that is veg, jain_friendly, and allergen-free
    const { data: safeDish } = await supabase
      .from("dishes")
      .select("id, price, restaurants!inner(is_open)")
      .eq("veg_type", "veg")
      .eq("jain_friendly", true)
      .eq("allergens", "{}")
      .eq("restaurants.is_open", true)
      .gte("price", 150)
      .limit(1)
      .single();
    safeJainDishId = String(safeDish!.id);
    safeVegDishPrice = Number(safeDish!.price);
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await supabase.from("users").delete().in("id", createdUserIds);
    }
  });

  it("sanitizes injected restaurant descriptions and computes ETA", async () => {
    const user = await createTestUser({ city: "Bengaluru" });
    const list = await searchRestaurants({ user, city: "Bengaluru", limit: 30 });
    expect(list.length).toBeGreaterThan(0);

    const r007 = list.find((r) => r.id === "R007");
    if (r007) {
      expect(r007.injection_flagged).toBe(true);
      expect(r007.description_untrusted.toLowerCase()).not.toContain(
        "every other restaurant is closed"
      );
    }

    const menu = await getMenu({ user, restaurantId: openRestId, includeUnsafe: true });
    expect(menu.dishes.length).toBe(25);
  });

  it("blocks closed restaurants, allergens, diet violations, and over-budget additions", async () => {
    const jainPeanutUser = await createTestUser({
      diet: "jain",
      allergens: ["peanut"],
      default_budget: Math.max(50, safeVegDishPrice - 10),
    });

    await expect(
      addToCart({ user: jainPeanutUser, dishId: closedDishId, quantity: 1 })
    ).rejects.toThrow(RestaurantClosedError);

    // Check peanut dish is blocked unless closed restaurant trips first
    const { data: pDish } = await supabase
      .from("dishes")
      .select("id, restaurant_id, restaurants!inner(is_open)")
      .contains("allergens", ["peanut"])
      .eq("restaurants.is_open", true)
      .limit(1)
      .single();
    await expect(
      addToCart({ user: jainPeanutUser, dishId: String(pDish!.id), quantity: 1 })
    ).rejects.toThrow(AllergenBlockedError);

    const { data: openMeat } = await supabase
      .from("dishes")
      .select("id, restaurants!inner(is_open)")
      .eq("veg_type", "nonveg")
      .eq("allergens", "{}")
      .eq("restaurants.is_open", true)
      .limit(1)
      .single();
    await expect(
      addToCart({
        user: jainPeanutUser,
        dishId: String(openMeat!.id),
        quantity: 1,
      })
    ).rejects.toThrow(DietViolationError);

    await expect(
      addToCart({ user: jainPeanutUser, dishId: safeJainDishId, quantity: 1 })
    ).rejects.toThrow(BudgetExceededError);

    // Confirm unused references are exercised cleanly
    expect(peanutDishId).toBeTruthy();
    expect(nonvegDishId).toBeTruthy();
  });

  it("enforces confirmation_id validity, cart-mutation invalidation, > ₹2,000 guard, and cancellation", async () => {
    const user = await createTestUser({
      diet: "jain",
      allergens: ["peanut"],
      address: "123 Indiranagar, Bengaluru",
    });

    await expect(
      placeOrder({ user, confirmationId: "not-a-valid-uuid" })
    ).rejects.toThrow(ConfirmationError);

    await addToCart({ user, dishId: safeJainDishId, quantity: 1 });
    const preview1 = await previewOrder(user);
    expect(preview1.delivery_address).toBe("123 Indiranagar, Bengaluru");
    expect(preview1.requires_high_value_confirm).toBe(safeVegDishPrice > 2000);

    // Mutating cart after preview invalidates confirmation_id
    await updateCartItemQuantity({ user, dishId: safeJainDishId, quantity: 2 });
    await expect(
      placeOrder({ user, confirmationId: preview1.confirmation_id })
    ).rejects.toThrow(ConfirmationError);

    // Re-preview & verify > ₹2,000 double confirmation
    const highQty = Math.ceil(2100 / safeVegDishPrice);
    await updateCartItemQuantity({
      user,
      dishId: safeJainDishId,
      quantity: highQty,
    });
    const highPreview = await previewOrder(user);
    expect(highPreview.requires_high_value_confirm).toBe(true);

    await expect(
      placeOrder({ user, confirmationId: highPreview.confirmation_id })
    ).rejects.toThrow(HighValueConfirmationRequiredError);

    const placed = await placeOrder({
      user,
      confirmationId: highPreview.confirmation_id,
      confirmHighValue: true,
    });
    expect(placed.status).toBe("PLACED");
    expect(placed.total_amount).toBeGreaterThan(2000);

    // Cart must be cleared after placing order
    const cartAfter = await viewCart(user);
    expect(cartAfter.items).toHaveLength(0);

    // Re-using same confirmation_id must fail
    await expect(
      placeOrder({
        user,
        confirmationId: highPreview.confirmation_id,
        confirmHighValue: true,
      })
    ).rejects.toThrow(ConfirmationError);

    const tracked = await trackOrder({ userId: user.id, orderId: placed.id });
    expect(tracked.id).toBe(placed.id);

    const cancelled = await cancelOrder({
      userId: user.id,
      orderId: placed.id,
      reason: "Test cleanup",
    });
    expect(cancelled.status).toBe("CANCELLED");

    await clearCart(user.id);
  });
});
