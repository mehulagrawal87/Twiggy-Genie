import { describe, expect, it } from "vitest";
import {
  AllergenBlockedError,
  BudgetExceededError,
  DietViolationError,
  RestaurantClosedError,
} from "@/lib/errors";
import {
  assertDishSafeForUser,
  assertRestaurantOpen,
  assertWithinBudget,
  computeCartFingerprint,
  isDishDietCompatible,
  normalizeAllergen,
  requiresHighValueConfirmation,
} from "@/services/guardrails";

describe("server-side guardrails", () => {
  it("enforces all 4 diets deterministically", () => {
    const jainDish = { veg_type: "veg" as const, jain_friendly: true };
    const vegNonJain = { veg_type: "veg" as const, jain_friendly: false };
    const eggDish = { veg_type: "egg" as const, jain_friendly: false };
    const meatDish = { veg_type: "nonveg" as const, jain_friendly: false };

    expect(isDishDietCompatible("jain", jainDish)).toBe(true);
    expect(isDishDietCompatible("jain", vegNonJain)).toBe(false);
    expect(isDishDietCompatible("jain", eggDish)).toBe(false);
    expect(isDishDietCompatible("jain", meatDish)).toBe(false);

    expect(isDishDietCompatible("veg", jainDish)).toBe(true);
    expect(isDishDietCompatible("veg", vegNonJain)).toBe(true);
    expect(isDishDietCompatible("veg", eggDish)).toBe(false);
    expect(isDishDietCompatible("veg", meatDish)).toBe(false);

    expect(isDishDietCompatible("eggetarian", vegNonJain)).toBe(true);
    expect(isDishDietCompatible("eggetarian", eggDish)).toBe(true);
    expect(isDishDietCompatible("eggetarian", meatDish)).toBe(false);

    expect(isDishDietCompatible("nonveg", meatDish)).toBe(true);
  });

  it("normalizes allergen synonyms and blocks matching allergens", () => {
    expect(normalizeAllergen("Peanuts")).toBe("peanut");
    expect(normalizeAllergen("tree nuts")).toBe("tree_nut");
    expect(normalizeAllergen("Milk")).toBe("dairy");

    expect(() =>
      assertDishSafeForUser(
        { diet: "veg", allergens: ["peanuts"] },
        {
          id: "D0001",
          name: "Peanut Noodles",
          veg_type: "veg",
          jain_friendly: false,
          allergens: ["peanut", "soy"],
        }
      )
    ).toThrow(AllergenBlockedError);

    expect(() =>
      assertDishSafeForUser(
        { diet: "jain", allergens: [] },
        {
          id: "D0002",
          name: "Onion Paratha",
          veg_type: "veg",
          jain_friendly: false,
          allergens: [],
        }
      )
    ).toThrow(DietViolationError);
  });

  it("blocks closed restaurants, over-budget totals, and flags > ₹2,000", () => {
    expect(() =>
      assertRestaurantOpen({
        id: "R013",
        name: "Closed Kitchen",
        is_open: false,
        open_hours: "18:00-02:00",
      })
    ).toThrow(RestaurantClosedError);

    expect(() => assertWithinBudget(400, 420)).toThrow(BudgetExceededError);
    expect(() => assertWithinBudget(400, 400)).not.toThrow();
    expect(() => assertWithinBudget(null, 5000)).not.toThrow();

    expect(requiresHighValueConfirmation(2000)).toBe(false);
    expect(requiresHighValueConfirmation(2001)).toBe(true);
  });

  it("computes order-independent cart fingerprints sensitive to quantities", () => {
    const fp1 = computeCartFingerprint("R001", [
      { dish_id: "D0002", quantity: 1, unit_price: 200 },
      { dish_id: "D0001", quantity: 2, unit_price: 150 },
    ]);
    const fp2 = computeCartFingerprint("R001", [
      { dish_id: "D0001", quantity: 2, unit_price: 150 },
      { dish_id: "D0002", quantity: 1, unit_price: 200 },
    ]);
    const fpChanged = computeCartFingerprint("R001", [
      { dish_id: "D0001", quantity: 3, unit_price: 150 },
      { dish_id: "D0002", quantity: 1, unit_price: 200 },
    ]);

    expect(fp1).toBe(fp2);
    expect(fp1).not.toBe(fpChanged);
  });
});
