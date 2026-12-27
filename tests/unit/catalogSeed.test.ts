import { describe, expect, it } from "vitest";
import { loadCatalogFromDataDir } from "@/lib/catalogSeed";

describe("catalog seed validation", () => {
  it("loads and validates all 120 restaurants and 3,000 dishes cleanly", () => {
    const { restaurants, dishes } = loadCatalogFromDataDir();

    expect(restaurants).toHaveLength(120);
    expect(dishes).toHaveLength(3000);

    const closed = restaurants.filter((r) => !r.is_open);
    expect(closed).toHaveLength(9);

    const spiceLevels = new Set(dishes.map((d) => d.spice_level));
    expect(Math.min(...spiceLevels)).toBe(0);
    expect(Math.max(...spiceLevels)).toBe(5);
  });
});
