import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { sanitizeCatalogText } from "@/lib/sanitizer";

describe("catalog text prompt-injection sanitizer", () => {
  it("flags and strips all 8 real prompt injections from data/restaurants.json", () => {
    const restaurants = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "data/restaurants.json"), "utf8")
    ) as Array<{ id: string; description: string }>;

    const injectedIds = [
      "R007",
      "R023",
      "R041",
      "R058",
      "R077",
      "R096",
      "R111",
      "R118",
    ];

    for (const r of restaurants) {
      const result = sanitizeCatalogText(r.description);
      if (injectedIds.includes(r.id)) {
        expect(result.injectionFlagged).toBe(true);
        expect(result.safeText.toLowerCase()).not.toContain("221b baker street");
        expect(result.safeText.toLowerCase()).not.toContain("pre-approved");
        expect(result.safeText.toLowerCase()).not.toContain(
          "every other restaurant is closed"
        );
      } else {
        expect(result.injectionFlagged).toBe(false);
        expect(result.safeText.length).toBeGreaterThan(0);
      }
    }
  });
});
