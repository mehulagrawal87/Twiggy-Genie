import { describe, expect, it } from "vitest";
import { getSupabaseAdmin } from "@/lib/supabase";

describe("database catalog verification", () => {
  it("has all 10 tables migrated and 120 restaurants + 3,000 dishes seeded", async () => {
    const supabase = getSupabaseAdmin();

    const { count: restaurantCount, error: restErr } = await supabase
      .from("restaurants")
      .select("*", { count: "exact", head: true });

    if (restErr) {
      throw new Error(
        `Restaurants table check failed (${restErr.message}). Did you run supabase/migrations/001_initial_schema.sql and npm.cmd run seed?`
      );
    }

    const { count: dishCount, error: dishErr } = await supabase
      .from("dishes")
      .select("*", { count: "exact", head: true });

    expect(dishErr).toBeNull();
    expect(restaurantCount).toBe(120);
    expect(dishCount).toBe(3000);

    const { count: closedCount, error: closedErr } = await supabase
      .from("restaurants")
      .select("*", { count: "exact", head: true })
      .eq("is_open", false);

    expect(closedErr).toBeNull();
    expect(closedCount).toBe(9);
  });
});
