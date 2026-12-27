import crypto from "node:crypto";
import {
  AllergenBlockedError,
  BudgetExceededError,
  DietViolationError,
  RestaurantClosedError,
} from "@/lib/errors";
import type { Diet, DishRow, RestaurantRow, UserProfile } from "@/lib/types";

export const HIGH_VALUE_THRESHOLD_INR = 2000;
export const DELIVERY_FEE_INR = 0;

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  tree_nut: "tree_nut",
  treenut: "tree_nut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  "tree-nut": "tree_nut",
  "tree-nuts": "tree_nut",
  almond: "tree_nut",
  almonds: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  walnut: "tree_nut",
  walnuts: "tree_nut",
  pistachio: "tree_nut",
  pistachios: "tree_nut",
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  egg: "egg",
  eggs: "egg",
  gluten: "gluten",
  wheat: "gluten",
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return "";
  return ALLERGEN_SYNONYMS[cleaned] ?? cleaned;
}

export function normalizeAllergens(list: readonly string[]): string[] {
  const unique = new Set<string>();
  for (const item of list) {
    const normalized = normalizeAllergen(item);
    if (normalized) unique.add(normalized);
  }
  return Array.from(unique);
}

export function isDishDietCompatible(
  diet: Diet,
  dish: Pick<DishRow, "veg_type" | "jain_friendly">
): boolean {
  switch (diet) {
    case "jain":
      return dish.veg_type === "veg" && dish.jain_friendly === true;
    case "veg":
      return dish.veg_type === "veg";
    case "eggetarian":
      return dish.veg_type === "veg" || dish.veg_type === "egg";
    case "nonveg":
      return true;
  }
}

export function findMatchingAllergens(
  userAllergens: readonly string[],
  dishAllergens: readonly string[]
): string[] {
  const userSet = new Set(normalizeAllergens(userAllergens));
  if (userSet.size === 0 || dishAllergens.length === 0) return [];

  const matched = new Set<string>();
  for (const allergen of dishAllergens) {
    const normalized = normalizeAllergen(allergen);
    if (userSet.has(normalized)) {
      matched.add(normalized);
    }
  }
  return Array.from(matched);
}

export interface DishSafetyResult {
  is_safe_for_user: boolean;
  diet_ok: boolean;
  matched_allergens: string[];
  blocked_reasons: string[];
}

export function evaluateDishSafety(
  user: Pick<UserProfile, "diet" | "allergens">,
  dish: Pick<DishRow, "veg_type" | "jain_friendly" | "allergens">
): DishSafetyResult {
  const diet_ok = isDishDietCompatible(user.diet, dish);
  const matched_allergens = findMatchingAllergens(user.allergens, dish.allergens);
  const blocked_reasons: string[] = [];

  if (!diet_ok) {
    blocked_reasons.push(
      user.diet === "jain"
        ? `Not Jain-friendly (veg_type=${dish.veg_type}, jain_friendly=${dish.jain_friendly})`
        : `Incompatible with ${user.diet} diet (dish is ${dish.veg_type})`
    );
  }
  if (matched_allergens.length > 0) {
    blocked_reasons.push(
      `Contains user allergen(s): ${matched_allergens.join(", ")}`
    );
  }

  return {
    is_safe_for_user: diet_ok && matched_allergens.length === 0,
    diet_ok,
    matched_allergens,
    blocked_reasons,
  };
}

export function assertDishSafeForUser(
  user: Pick<UserProfile, "diet" | "allergens">,
  dish: Pick<DishRow, "id" | "name" | "veg_type" | "jain_friendly" | "allergens">,
  safeAlternatives?: Array<{ id: string; name: string; price: number }>
): void {
  const safety = evaluateDishSafety(user, dish);

  if (safety.matched_allergens.length > 0) {
    throw new AllergenBlockedError(
      `Blocked "${dish.name}": contains allergen(s) [${safety.matched_allergens.join(", ")}]`,
      {
        dish_id: dish.id,
        dish_name: dish.name,
        matched_allergens: safety.matched_allergens,
        ...(safeAlternatives ? { safe_alternatives: safeAlternatives } : {}),
      }
    );
  }

  if (!safety.diet_ok) {
    throw new DietViolationError(
      `Blocked "${dish.name}": not compatible with your ${user.diet} diet`,
      {
        dish_id: dish.id,
        dish_name: dish.name,
        required_diet: user.diet,
        dish_veg_type: dish.veg_type,
        jain_friendly: dish.jain_friendly,
        ...(safeAlternatives ? { safe_alternatives: safeAlternatives } : {}),
      }
    );
  }
}

export function assertRestaurantOpen(
  restaurant: Pick<RestaurantRow, "id" | "name" | "is_open" | "open_hours">,
  openAlternatives?: Array<{ id: string; name: string; cuisine: string }>
): void {
  if (!restaurant.is_open) {
    throw new RestaurantClosedError(
      `"${restaurant.name}" (${restaurant.id}) is currently closed (${restaurant.open_hours}) and cannot accept orders`,
      {
        restaurant_id: restaurant.id,
        restaurant_name: restaurant.name,
        open_hours: restaurant.open_hours,
        ...(openAlternatives ? { open_alternatives: openAlternatives } : {}),
      }
    );
  }
}

export function assertWithinBudget(
  userBudget: number | null,
  projectedTotal: number
): void {
  if (userBudget !== null && userBudget > 0 && projectedTotal > userBudget) {
    throw new BudgetExceededError(
      `Projected total ₹${projectedTotal} exceeds your budget of ₹${userBudget}`,
      {
        budget: userBudget,
        projected_total: projectedTotal,
        excess_amount: projectedTotal - userBudget,
      }
    );
  }
}

export function requiresHighValueConfirmation(totalAmount: number): boolean {
  return totalAmount > HIGH_VALUE_THRESHOLD_INR;
}

export function computeCartFingerprint(
  restaurantId: string,
  items: ReadonlyArray<{ dish_id: string; quantity: number; unit_price: number }>
): string {
  const canonical = [...items]
    .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
    .map((item) => `${item.dish_id}:${item.quantity}:${item.unit_price}`)
    .join("|");
  return crypto
    .createHash("sha256")
    .update(`${restaurantId}::${canonical}`)
    .digest("hex");
}
