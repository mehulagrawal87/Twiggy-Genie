import { describe, expect, it } from "vitest";
import { computeElapsedStage } from "@/services/simulatorService";

describe("order lifecycle simulator", () => {
  it("advances cleanly through all 5 delivery stages based on elapsed time", () => {
    const start = 1_000_000;
    const step = 8;

    expect(computeElapsedStage(start, start + 0, step)).toBe("PLACED");
    expect(computeElapsedStage(start, start + 8_000, step)).toBe("ACCEPTED");
    expect(computeElapsedStage(start, start + 16_000, step)).toBe("PREPARING");
    expect(computeElapsedStage(start, start + 24_000, step)).toBe(
      "OUT_FOR_DELIVERY"
    );
    expect(computeElapsedStage(start, start + 40_000, step)).toBe("DELIVERED");
  });
});
